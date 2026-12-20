import type { TimelineEntryCreateInput } from "../db";

import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { entryEventId, timelineEntryEventSchema } from "../db/schema";
import { isError } from "../errors";
import { entryEventService, medicationService, timelineEntryService } from ".";

// Entry ↔ event links: entryEventService's roles, refusals and kinds, one row
// per pair, what a soft delete of either end and a dose logged again do to
// them. Every test builds its own group and users. All data is fictional.

const LA = "America/Los_Angeles";
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
// A fixed afternoon in the past: the tests never read the clock.
const NOON = Date.parse("2026-03-14T20:00:00Z");
const hoursAgo = (hours: number) => new Date(NOON - hours * 3_600_000).toISOString();

const CONTENT = {
  vital: { details: { readings: [{ type: "heartRate", value: 72 }] } },
  symptom: { details: { name: "Dizzy spell", severity: 4 } },
  note: { title: "What the triage nurse said" },
  labResults: { title: "Blood test" },
  nutrition: { title: "Toast", details: { item: "food", portion: "half" } },
  event: { title: "ER visit" },
} as const;

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const { u, group } = world;
  const medication = ok(
    await medicationService.create(u.owner.ctx, {
      groupId: group.id,
      name: "Lisinopril",
      schedule: { type: "asNeeded" },
    }),
  )!;
  const entry = async (kind: keyof typeof CONTENT | "dose", occurredAt = hoursAgo(1)) =>
    ok(
      await timelineEntryService.create(u.caretaker.ctx, {
        groupId: group.id,
        kind,
        occurredAt,
        timeZone: LA,
        ...(kind === "dose" ? { details: { medicationId: medication.id, status: "given" } } : CONTENT[kind]),
      } as TimelineEntryCreateInput),
    )!;
  const rowsOf = (entryId: string) =>
    getDb().select().from(timelineEntryEventSchema).where(eq(timelineEntryEventSchema.entryId, entryId));
  const eventsOf = async (entryId: string) =>
    ok(await entryEventService.eventsOf(u.owner.ctx, [entryId])).get(entryId) ?? [];
  return { ...world, medication, entry, rowsOf, eventsOf };
};

describe("entryEventService", () => {
  it("lets writers link each kind to two events, soonest first; a repeat is one row; unlinking takes one off", async () => {
    const { u, group, entry, rowsOf, eventsOf } = await setup();
    const [followUp, er] = [await entry("event", hoursAgo(1)), await entry("event", hoursAgo(30))];
    for (const [who, kind] of [
      ["owner", "vital"],
      ["admin", "dose"],
      ["caretaker", "symptom"],
      ["caretaker", "note"],
      ["caretaker", "labResults"],
    ] as const) {
      const x = await entry(kind);
      for (const ev of [followUp, er]) {
        const pair = { groupId: group.id, entryId: x.id, eventId: ev.id };
        const id = entryEventId(x.id, ev.id);
        expect(ok(await entryEventService.link(u[who].ctx, pair)), kind).toMatchObject({ id });
        expect(ok(await entryEventService.link(u.caretaker.ctx, { ...pair, id }))).toMatchObject({
          id,
          createdBy: u[who].user.id,
        });
      }
      expect(await rowsOf(x.id)).toHaveLength(2);
      expect(await eventsOf(x.id)).toEqual([er.id, followUp.id]);
      ok(await entryEventService.unlinkPair(u[who].ctx, x.id, er.id));
      // Unlinking what's gone is a replay.
      expect(ok(await entryEventService.unlinkPair(u[who].ctx, x.id, er.id))).toEqual({ ids: [] });
      expect(await eventsOf(x.id)).toEqual([followUp.id]);
      expect(ok(await timelineEntryService.getById(u.owner.ctx, x.id))).toMatchObject({ deletedAt: null });
    }
  });

  it("refuses a wrong kind at either end", async () => {
    const { u, group, entry, rowsOf } = await setup();
    const [er, other, food, note, vital] = [
      await entry("event"),
      await entry("event"),
      await entry("nutrition"),
      await entry("note"),
      await entry("vital"),
    ];
    for (const [entryId, eventId] of [
      [other.id, er.id],
      [er.id, er.id],
      [food.id, er.id],
      [vital.id, note.id],
      [er.id, vital.id],
    ] as const) {
      expect(
        codeOf(await entryEventService.link(u.caretaker.ctx, { groupId: group.id, entryId, eventId })),
      ).toBe("entryEventService:wrongKind");
      expect(await rowsOf(entryId)).toEqual([]);
    }
  });

  it("refuses a viewer, both easy roles and a non-member; members still read the link", async () => {
    const { u, group, entry, rowsOf } = await setup();
    const [vital, er] = [await entry("vital"), await entry("event")];
    const pair = { groupId: group.id, entryId: vital.id, eventId: er.id };
    const refused = ["viewer", "easy_helper", "easy_viewer", "outsider"] as const;
    for (const who of refused)
      expect(codeOf(await entryEventService.link(u[who].ctx, pair)), who).toBe("permissions:unauthorized");
    expect(await rowsOf(vital.id)).toEqual([]);

    ok(await entryEventService.link(u.caretaker.ctx, pair));
    for (const who of refused) {
      expect(codeOf(await entryEventService.unlinkPair(u[who].ctx, vital.id, er.id)), who).toBe(
        "permissions:unauthorized",
      );
      expect(ok(await entryEventService.eventsOf(u[who].ctx, [vital.id])).get(vital.id), who).toEqual(
        who === "outsider" ? undefined : [er.id],
      );
    }
    expect(await rowsOf(vital.id)).toHaveLength(1);
  });

  it("refuses another group's entry or event, and an id that isn't the pair's", async () => {
    const { u, group, entry } = await setup();
    const [vital, er] = [await entry("vital"), await entry("event")];
    const other = await createWorld({ members: [] });
    const elsewhere = async (kind: "vital" | "event") =>
      ok(
        await timelineEntryService.create(other.u.owner.ctx, {
          groupId: other.group.id,
          kind,
          occurredAt: hoursAgo(1),
          timeZone: LA,
          ...CONTENT[kind],
        } as TimelineEntryCreateInput),
      )!;
    const pair = { groupId: group.id, entryId: vital.id, eventId: er.id };
    for (const wrong of [
      { entryId: (await elsewhere("vital")).id },
      { eventId: (await elsewhere("event")).id },
    ])
      expect(codeOf(await entryEventService.link(u.caretaker.ctx, { ...pair, ...wrong }))).toBe(
        "permissions:unauthorized",
      );
    expect(
      codeOf(await entryEventService.link(other.u.owner.ctx, { ...pair, groupId: other.group.id })),
    ).toBe("permissions:unauthorized");
    expect(codeOf(await entryEventService.link(u.caretaker.ctx, { ...pair, groupId: other.group.id }))).toBe(
      "entryEventService:immutable",
    );
    expect(codeOf(await entryEventService.link(u.caretaker.ctx, { ...pair, id: randomUUID() }))).toBe(
      "entryEventService:invalid",
    );
  });

  it("refuses a deleted end, and keeps a link through a delete of either, hidden until it's undone", async () => {
    const { u, group, entry, rowsOf, eventsOf } = await setup();
    const [vital, er, gone] = [await entry("vital"), await entry("event"), await entry("event")];
    const pair = { groupId: group.id, entryId: vital.id, eventId: er.id };
    ok(await timelineEntryService.remove(u.caretaker.ctx, gone.id));
    expect(codeOf(await entryEventService.link(u.caretaker.ctx, { ...pair, eventId: gone.id }))).toBe(
      "entryEventService:eventNotFound",
    );
    ok(await entryEventService.link(u.caretaker.ctx, pair));

    ok(await timelineEntryService.remove(u.caretaker.ctx, er.id));
    expect(await eventsOf(vital.id)).toEqual([]);
    expect(ok(await timelineEntryService.getById(u.owner.ctx, vital.id))).toMatchObject({ deletedAt: null });
    ok(await timelineEntryService.restoreOwn(u.caretaker.ctx, er.id, { title: "ER visit" }));
    expect(await eventsOf(vital.id)).toEqual([er.id]);

    ok(await timelineEntryService.remove(u.caretaker.ctx, vital.id));
    expect(await rowsOf(vital.id)).toHaveLength(1);
    expect(codeOf(await entryEventService.link(u.caretaker.ctx, pair))).toBe(
      "entryEventService:entryNotFound",
    );
  });

  it("gives a dose deleted and logged again no events", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const er = await entry("event");
    const id = randomUUID();
    const dose = (occurredAt: string) =>
      ({
        id,
        groupId: group.id,
        kind: "dose",
        occurredAt,
        timeZone: LA,
        details: { medicationId: medication.id, status: "given" },
      }) as Parameters<typeof timelineEntryService.upsert>[1];
    ok(await timelineEntryService.upsert(u.caretaker.ctx, dose(hoursAgo(3))));
    ok(await entryEventService.link(u.caretaker.ctx, { groupId: group.id, entryId: id, eventId: er.id }));
    ok(await timelineEntryService.remove(u.caretaker.ctx, id));
    expect(await rowsOf(id)).toHaveLength(1);

    ok(await timelineEntryService.upsert(u.admin.ctx, dose(hoursAgo(1))));
    expect(ok(await timelineEntryService.getById(u.owner.ctx, id))).toMatchObject({ deletedAt: null });
    expect(await rowsOf(id)).toEqual([]);
  });
});
