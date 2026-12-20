import type { AppointmentSeriesCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import pg from "pg";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { appointmentSeriesSchema, getDb, noteDocumentSchema, timelineEntryProviderSchema } from "../db";
import { entryProviderId } from "../db/schema";
import { isError } from "../errors";
import { appointmentSeriesModel, timelineEntryModel } from "../models";
import {
  appointmentSeriesService,
  entryEventService,
  entryProviderService,
  noteDocumentService,
  providerService,
  seriesEditService,
  timelineEntryService,
} from ".";
import { seriesVisitFallbackId, seriesVisitId } from "../domain/appointments/repeatRule";

// Each describe builds one world before its tests (none changes its members);
// each test makes its own series. The clock is the appointments area's:
// Wed 2026-11-18 10:00 in Los Angeles.

const NOW = new Date("2026-11-18T18:00:00.000Z");
const WRITERS = ["owner", "admin", "caretaker"] as const;

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

/** The Postgres constraint that refused a write, found down an error's causes. */
const constraintOf = (res: unknown) => {
  for (let at = res; at && typeof at === "object"; at = (at as { cause?: unknown }).cause)
    if ("constraint" in at && at.constraint) return at.constraint;
  return undefined;
};

// Every group this file makes. After each test their live series are
// soft-deleted: the top-up reads every series in the worker's database, so
// earlier tests' series would otherwise be topped up again by a later run
// (a moved clock tops up all of them), and a group's list holds only the
// running test's series.
const groups = new Set<string>();
afterEach(async () => {
  if (!groups.size) return;
  await getDb()
    .update(appointmentSeriesSchema)
    .set({ deletedAt: new Date().toISOString() })
    .where(
      and(inArray(appointmentSeriesSchema.groupId, [...groups]), isNull(appointmentSeriesSchema.deletedAt)),
    );
});

/**
 * Another group, owned by `owner` too. A fresh account starts it and `owner`
 * joins as an owner, so a shared world's owner never reaches the free plan's
 * cap on starting groups.
 */
const otherGroup = async (owner: { user: { id: string } }) => {
  const other = await createGroup(await createUser("other-owner"), [{ user: owner.user, role: "owner" }]);
  groups.add(other.group.id);
  return other;
};

const withInput = <W extends { group: { id: string } }>(world: W) => {
  const { group } = world;
  groups.add(group.id);
  const input = (overrides: Partial<AppointmentSeriesCreateInput> = {}): AppointmentSeriesCreateInput => ({
    groupId: group.id,
    kind: "event",
    rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR",
    startsOn: "2026-11-18",
    startTime: "06:00",
    timeZone: "America/Los_Angeles",
    title: "Dialysis",
    durationMinutes: 240,
    // The device holds the visits: none are written here unless a test asks.
    toppedUpThrough: "2027-02-16",
    ...overrides,
  });
  return { ...world, input };
};

/** A world built once for the describe it's called in, read by its tests. */
const shared = <T>(make: () => Promise<T>) => {
  let value: T | undefined;
  beforeAll(async () => {
    value = await make();
  });
  return () => {
    if (!value) throw new Error("Fixture failed: the describe's world isn't built");
    return value;
  };
};
const plainWorld = async () => withInput(await createWorld());

const visitsOf = async (seriesId: string) => {
  const page = ok(
    await timelineEntryModel.listPage({
      ...system,
      includeDeleted: true,
      filter: { seriesId: { type: "eq", value: seriesId } },
      limit: 500,
    }),
  );
  return [...page.data].sort((a, b) => (a.seriesDay ?? "").localeCompare(b.seriesDay ?? ""));
};

describe("appointmentSeriesService: roles", () => {
  const world = shared(async () => withInput(await createWorld({ extras: ["outsider", "staff"] })));

  it("lets writers create, edit and soft-delete; viewers read only; outsiders and staff see nothing", async () => {
    const { u, group, recipient, input } = world();

    for (const role of WRITERS) {
      const created = ok(await appointmentSeriesService.create(u[role].ctx, input({ title: `By ${role}` })));
      expect(created).toMatchObject({
        groupId: group.id,
        recipientId: recipient.id,
        kind: "event",
        startsOn: "2026-11-18",
        providerIds: [],
        createdBy: u[role].user.id,
      });
      const updated = ok(
        await appointmentSeriesService.update(u[role].ctx, created.id, { title: "Dialysis" }),
      );
      expect(updated).toMatchObject({ title: "Dialysis", updatedBy: u[role].user.id });
      expect(ok(await appointmentSeriesService.getById(u.viewer.ctx, created.id))).toMatchObject({
        title: "Dialysis",
      });
      ok(await appointmentSeriesService.remove(u[role].ctx, created.id));
      expect(await appointmentSeriesService.getById(u.owner.ctx, created.id)).toBeNull();
      expect(
        ok(await appointmentSeriesService.getById(u.owner.ctx, created.id, { includeDeleted: true }))!
          .deletedAt,
      ).not.toBeNull();
    }

    const series = ok(await appointmentSeriesService.create(u.owner.ctx, input()));
    expect(codeOf(await appointmentSeriesService.create(u.viewer.ctx, input()))).toBe(
      "permissions:unauthorized",
    );
    expect(codeOf(await appointmentSeriesService.update(u.viewer.ctx, series.id, { title: "x" }))).toBe(
      "permissions:unauthorized",
    );
    expect(codeOf(await appointmentSeriesService.remove(u.viewer.ctx, series.id))).toBe(
      "appointmentSeriesService:notFound",
    );
    for (const who of ["outsider", "staff"] as const) {
      expect(await appointmentSeriesService.getById(u[who].ctx, series.id)).toBeNull();
      expect(ok(await appointmentSeriesService.list(u[who].ctx, { groupId: group.id })).data).toEqual([]);
      expect(codeOf(await appointmentSeriesService.create(u[who].ctx, input()))).toBe(
        "permissions:unauthorized",
      );
      expect(codeOf(await appointmentSeriesService.update(u[who].ctx, series.id, { title: "x" }))).toBe(
        "appointmentSeriesService:notFound",
      );
    }
    expect(
      ok(await appointmentSeriesService.list(u.viewer.ctx, { groupId: group.id })).data.map((s) => s.id),
    ).toEqual([series.id]);
  });

  it("validates the merged series on update", async () => {
    const { u, input } = world();
    const series = ok(await appointmentSeriesService.create(u.owner.ctx, input()));
    const res = await appointmentSeriesService.update(u.owner.ctx, series.id, {
      rule: "FREQ=WEEKLY;INTERVAL=1",
    });
    expect(codeOf(res)).toBe("appointmentSeriesService:invalid");
    expect(codeOf(await appointmentSeriesService.update(u.owner.ctx, series.id, { allDay: true }))).toBe(
      "appointmentSeriesService:invalid",
    );
    expect(
      ok(
        await appointmentSeriesService.update(u.owner.ctx, series.id, {
          rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU;COUNT=3",
        }),
      ),
    ).toMatchObject({ rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU;COUNT=3" });
  });
});

// Several visits and top-up tests write 37-39 visits through the services
// (entries, documents and links, with their checks). One by one that took
// 1.2-1.7 s at load ~15 and up to 6-7 s at load 65-100 (B-500); written in
// batches (B-755) it is ~0.1 s. 15 s instead of the default 5 s still
// covers a loaded machine.
const VISITS_TIMEOUT = 15_000;

describe("appointmentSeriesService: visits", { timeout: VISITS_TIMEOUT }, () => {
  const world = shared(plainWorld);

  it("writes visits through today + 90 for a series without them: links, documents, ids", async () => {
    const { u, group, input } = world();
    const clinic = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "practice",
        name: "Mercy dialysis",
      }),
    )!;
    const series = ok(
      await appointmentSeriesService.create(
        u.caretaker.ctx,
        input({ toppedUpThrough: null, providerIds: [clinic.id], place: "2nd floor" }),
        { now: NOW },
      ),
    );
    expect(series.toppedUpThrough).toBe("2027-02-16");

    const visits = await visitsOf(series.id);
    expect(visits[0]).toMatchObject({
      id: seriesVisitId(series.id, "2026-11-18"),
      kind: "event",
      title: "Dialysis",
      place: "2nd floor",
      seriesDay: "2026-11-18",
      seriesDetached: false,
      createdBy: u.caretaker.user.id,
    });
    expect(new Date(visits[0]!.occurredAt).toISOString()).toBe("2026-11-18T14:00:00.000Z");
    expect(new Date(visits[0]!.endsAt!).toISOString()).toBe("2026-11-18T18:00:00.000Z");
    expect(visits.map((v) => v.seriesDay).slice(0, 4)).toEqual([
      "2026-11-18",
      "2026-11-20",
      "2026-11-23",
      "2026-11-25",
    ]);
    expect(visits.at(-1)!.seriesDay).toBe("2027-02-15");
    expect(visits).toHaveLength(39);

    const links = ok(await entryProviderService.listForEntry(u.viewer.ctx, visits[0]!.id));
    expect(links.data.map((l) => l.id)).toEqual([entryProviderId(visits[0]!.id, clinic.id)]);
    expect(ok(await noteDocumentService.getById(u.viewer.ctx, visits[5]!.id))).toMatchObject({
      subject: "entry",
    });

    // A replay of the same series adds nothing.
    ok(
      await appointmentSeriesService.upsert(
        u.caretaker.ctx,
        { ...input({ toppedUpThrough: null, providerIds: [clinic.id], place: "2nd floor" }), id: series.id },
        { now: NOW },
      ),
    );
    expect(await visitsOf(series.id)).toHaveLength(39);
  });

  it("writes every visit's entry, document and links in a bounded number of statements (B-755)", async () => {
    const { u, group, recipient, input } = world();
    const providerIds = await Promise.all(
      ["Mercy dialysis", "Dr. Example"].map(
        async (name) =>
          ok(await providerService.create(u.owner.ctx, { groupId: group.id, type: "practice", name }))!.id,
      ),
    );
    // Statements sent to Postgres while the series is created (transaction control included).
    const create = async (rule: string) => {
      const spy = vi.spyOn(pg.Client.prototype, "query");
      try {
        const series = ok(
          await appointmentSeriesService.create(
            u.caretaker.ctx,
            input({ rule, toppedUpThrough: null, providerIds, place: "2nd floor" }),
            { now: NOW },
          ),
        );
        return { series, statements: spy.mock.calls.length };
      } finally {
        spy.mockRestore();
      }
    };
    const few = await create("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;COUNT=3");
    const many = await create("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR");
    expect(await visitsOf(few.series.id)).toHaveLength(3);

    // Not one round per visit: 39 visits cost what 3 do.
    expect(many.statements).toBe(few.statements);
    expect(many.statements).toBeLessThan(60);

    const { series } = many;
    const visits = await visitsOf(series.id);
    expect(visits).toHaveLength(39);
    for (const visit of visits) {
      const day = visit.seriesDay!;
      expect(visit).toMatchObject({
        id: seriesVisitId(series.id, day),
        groupId: group.id,
        recipientId: recipient.id,
        kind: "event",
        title: "Dialysis",
        place: "2nd floor",
        timeZone: "America/Los_Angeles",
        allDay: false,
        details: null,
        body: null,
        seriesId: series.id,
        seriesDetached: false,
        cancelledAt: null,
        rescheduledTo: null,
        deletedAt: null,
        via: null,
        createdBy: u.caretaker.user.id,
        updatedBy: u.caretaker.user.id,
      });
      expect(new Date(visit.occurredAt).toISOString()).toBe(`${day}T14:00:00.000Z`);
      expect(new Date(visit.endsAt!).toISOString()).toBe(`${day}T18:00:00.000Z`);
    }

    const ids = visits.map((v) => v.id);
    const documents = await getDb()
      .select()
      .from(noteDocumentSchema)
      .where(inArray(noteDocumentSchema.id, ids));
    expect(documents.map((d) => d.id).sort()).toEqual([...ids].sort());
    for (const document of documents)
      expect(document).toMatchObject({
        groupId: group.id,
        subject: "entry",
        entryId: document.id,
        providerId: null,
        createdBy: u.caretaker.user.id,
      });

    const links = await getDb()
      .select()
      .from(timelineEntryProviderSchema)
      .where(inArray(timelineEntryProviderSchema.entryId, ids));
    const pairs = ids.flatMap((entryId) => providerIds.map((providerId) => ({ entryId, providerId })));
    expect(links).toHaveLength(pairs.length);
    expect(links.map((l) => l.id).sort()).toEqual(
      pairs.map(({ entryId, providerId }) => entryProviderId(entryId, providerId)).sort(),
    );
    for (const link of links)
      expect(link).toMatchObject({
        id: entryProviderId(link.entryId, link.providerId),
        groupId: group.id,
        createdBy: u.caretaker.user.id,
      });
  });

  it("keeps the single writes' refusals in the batch writes (B-755)", async () => {
    const { u, group, recipient, input } = world();
    const series = ok(await appointmentSeriesService.create(u.owner.ctx, input()));
    const visit = (day: string) => ({
      id: seriesVisitId(series.id, day),
      groupId: group.id,
      recipientId: recipient.id,
      kind: "event" as const,
      title: "Dialysis",
      occurredAt: `${day}T14:00:00.000Z`,
      timeZone: "America/Los_Angeles",
      seriesId: series.id,
      seriesDay: day,
    });

    // A viewer is refused as create refuses them; nothing is written.
    expect(
      codeOf(await timelineEntryService.createMany(u.viewer.ctx, [visit("2026-11-18"), visit("2026-11-20")])),
    ).toBe(codeOf(await timelineEntryService.create(u.viewer.ctx, visit("2026-11-18"))));
    expect(await visitsOf(series.id)).toEqual([]);

    // Two visits on one day, in the batch or against a stored one.
    expect(
      codeOf(
        await timelineEntryService.createMany(u.owner.ctx, [
          visit("2026-11-18"),
          { ...visit("2026-11-18"), id: randomUUID() },
        ]),
      ),
    ).toBe("timelineEntryService:seriesDayTaken");
    const [monday] = ok(await timelineEntryService.createMany(u.owner.ctx, [visit("2026-11-23")]));
    expect(
      codeOf(
        await timelineEntryService.createMany(u.owner.ctx, [{ ...visit("2026-11-23"), id: randomUUID() }]),
      ),
    ).toBe("timelineEntryService:seriesDayTaken");

    // Documents: a viewer may not add them; a second call returns the same one.
    expect(
      codeOf(
        await noteDocumentService.createForEntries(u.viewer.ctx, { groupId: group.id, ids: [monday!.id] }),
      ),
    ).toBe(codeOf(await noteDocumentService.create(u.viewer.ctx, { id: monday!.id, groupId: group.id })));
    const [document] = ok(
      await noteDocumentService.createForEntries(u.owner.ctx, { groupId: group.id, ids: [monday!.id] }),
    );
    expect(
      ok(await noteDocumentService.createForEntries(u.owner.ctx, { groupId: group.id, ids: [monday!.id] })),
    ).toEqual([document]);

    // Links: another group's provider is refused, a replay keeps the link.
    const other = await otherGroup(u.owner);
    const elsewhere = ok(
      await providerService.create(u.owner.ctx, {
        groupId: other.group.id,
        type: "practice",
        name: "Elsewhere",
      }),
    )!;
    const link = { groupId: group.id, entryIds: [monday!.id], providerIds: [elsewhere.id] };
    expect(codeOf(await entryProviderService.linkMany(u.owner.ctx, link))).toBe(
      codeOf(
        await entryProviderService.link(u.owner.ctx, {
          groupId: group.id,
          entryId: monday!.id,
          providerId: elsewhere.id,
        }),
      ),
    );
    const clinic = ok(
      await providerService.create(u.owner.ctx, { groupId: group.id, type: "practice", name: "Clinic" }),
    )!;
    const mine = { ...link, providerIds: [clinic.id] };
    const [linked] = ok(await entryProviderService.linkMany(u.owner.ctx, mine));
    expect(linked).toMatchObject({ id: entryProviderId(monday!.id, clinic.id) });
    expect(ok(await entryProviderService.linkMany(u.owner.ctx, mine))).toEqual([linked]);
  });

  it("writes no visits for a device's series, and accepts the device's own visits, replayed without duplicates", async () => {
    const { u, group, recipient, input } = world();
    const id = randomUUID();
    ok(await appointmentSeriesService.upsert(u.caretaker.ctx, { ...input(), id }, { now: NOW }));
    ok(await appointmentSeriesService.upsert(u.caretaker.ctx, { ...input(), id }, { now: NOW }));
    expect(ok(await appointmentSeriesService.list(u.owner.ctx, { groupId: group.id })).data).toHaveLength(1);
    expect(await visitsOf(id)).toEqual([]);

    const visit = (day: string, at: string, visitId = seriesVisitId(id, day)) => ({
      id: visitId,
      groupId: group.id,
      recipientId: recipient.id,
      kind: "event" as const,
      title: "Dialysis",
      occurredAt: at,
      timeZone: "America/Los_Angeles",
      details: null,
      seriesId: id,
      seriesDay: day,
    });
    // The first visit keeps the draft's own id: any id is accepted.
    const draftId = randomUUID();
    for (let round = 0; round < 2; round++) {
      ok(
        await timelineEntryService.upsert(
          u.caretaker.ctx,
          visit("2026-11-18", "2026-11-18T14:00:00.000Z", draftId),
        ),
      );
      ok(await timelineEntryService.upsert(u.caretaker.ctx, visit("2026-11-20", "2026-11-20T14:00:00.000Z")));
    }
    expect((await visitsOf(id)).map((v) => [v.id, v.seriesDay])).toEqual([
      [draftId, "2026-11-18"],
      [seriesVisitId(id, "2026-11-20"), "2026-11-20"],
    ]);

    // Another row on a day the series has already: refused, not a duplicate.
    const twin = await timelineEntryService.upsert(
      u.caretaker.ctx,
      visit("2026-11-20", "2026-11-20T15:00:00.000Z", randomUUID()),
    );
    expect(codeOf(twin)).toBe("timelineEntryService:seriesDayTaken");
  });

  it("keeps a later visit an entry is linked to when the series is cancelled from here on", async () => {
    const { u, group, input } = world();
    const { id } = ok(
      await appointmentSeriesService.create(u.caretaker.ctx, input({ toppedUpThrough: null }), { now: NOW }),
    );
    const [first, linked, other] = await visitsOf(id);
    const note = ok(
      await timelineEntryService.create(u.caretaker.ctx, {
        groupId: group.id,
        kind: "note",
        title: "Bring the port card",
        occurredAt: "2026-11-17T18:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!;
    const pair = { groupId: group.id, entryId: note.id, eventId: linked!.id };
    ok(await entryEventService.link(u.caretaker.ctx, pair));
    ok(
      await seriesEditService.applySeriesEdit(
        u.caretaker.ctx,
        { visitId: first!.id, scope: "later", change: { action: "cancel", reason: null } },
        { now: new Date("2026-11-18T09:00:00.000Z") },
      ),
    );
    const after = new Map((await visitsOf(id)).map((v) => [v.id, v]));
    expect(after.get(linked!.id)).toMatchObject({ deletedAt: null, seriesDetached: true });
    expect(after.get(other!.id)!.deletedAt).not.toBeNull();
  });

  it("refuses a provider or recipient from another group, and a visit of another group's series", async () => {
    const { u, group, input } = world();
    const other = await otherGroup(u.owner);
    const elsewhere = ok(
      await providerService.create(u.owner.ctx, {
        groupId: other.group.id,
        type: "practice",
        name: "Elsewhere",
      }),
    )!;
    expect(
      codeOf(await appointmentSeriesService.create(u.owner.ctx, input({ providerIds: [elsewhere.id] }))),
    ).toBe("appointmentSeriesService:providerNotInGroup");
    expect(
      codeOf(await appointmentSeriesService.create(u.owner.ctx, input({ recipientId: other.recipient.id }))),
    ).toBe("appointmentSeriesService:recipientNotInGroup");

    const theirs = ok(await appointmentSeriesService.create(u.owner.ctx, input({ groupId: other.group.id })));
    const res = await timelineEntryService.create(u.owner.ctx, {
      groupId: group.id,
      kind: "event",
      title: "Dialysis",
      occurredAt: "2026-11-18T14:00:00.000Z",
      timeZone: "America/Los_Angeles",
      seriesId: theirs.id,
      seriesDay: "2026-11-18",
    });
    expect(codeOf(res)).toBe("timelineEntryService:seriesNotInGroup");

    // A note can't be a visit of an appointment series.
    const mine = ok(await appointmentSeriesService.create(u.owner.ctx, input()));
    const note = await timelineEntryService.create(u.owner.ctx, {
      groupId: group.id,
      kind: "note",
      occurredAt: "2026-11-18T14:00:00.000Z",
      timeZone: "America/Los_Angeles",
      seriesId: mine.id,
      seriesDay: "2026-11-18",
    });
    expect(codeOf(note)).toBe("timelineEntryService:seriesNotInGroup");
  });

  it("keeps a series' group, recipient and kind, and a deleted series deleted", async () => {
    const { u, input } = world();
    const other = await otherGroup(u.owner);
    const id = randomUUID();
    ok(await appointmentSeriesService.upsert(u.owner.ctx, { ...input(), id }));
    expect(
      codeOf(
        await appointmentSeriesService.upsert(u.owner.ctx, { ...input({ groupId: other.group.id }), id }),
      ),
    ).toBe("appointmentSeriesService:immutable");
    ok(await appointmentSeriesService.remove(u.owner.ctx, id));
    const { row: replay } = ok(
      await appointmentSeriesService.upsert(u.owner.ctx, { ...input({ title: "Late edit" }), id }),
    );
    // Scrubbed by the delete (`SCRUB_SPECS`), and the late edit isn't written.
    expect(replay).toMatchObject({ title: null, kind: "event" });
    expect(replay.deletedAt).not.toBeNull();
  });
});

describe("appointmentSeriesService: events only", () => {
  const world = shared(plainWorld);

  const noteSeries = (input: AppointmentSeriesCreateInput) =>
    ({
      ...input,
      kind: "note",
      title: "Order refills",
      allDay: true,
      startTime: null,
      durationMinutes: null,
    }) as unknown as AppointmentSeriesCreateInput;

  it("refuses a new series of kind note, through create and upsert", async () => {
    const { u, input } = world();
    expect(codeOf(await appointmentSeriesService.create(u.owner.ctx, noteSeries(input())))).toBe(
      "appointmentSeriesService:invalid",
    );
    expect(
      codeOf(
        await appointmentSeriesService.upsert(u.owner.ctx, { ...noteSeries(input()), id: randomUUID() }),
      ),
    ).toBe("appointmentSeriesService:invalid");
  });

  it("refuses a note series written as the system, past the Zod schema, by the kind check", async () => {
    const { group, recipient, input } = world();
    const stored = await appointmentSeriesModel.create({
      ...system,
      data: {
        ...noteSeries(input()),
        groupId: group.id,
        recipientId: recipient.id,
        providerIds: [],
        toppedUpThrough: "2027-02-16",
      },
    });
    expect(isError(stored)).toBe(true);
    expect(constraintOf(stored)).toBe("appointment_series_kind_check");
  });
});

describe("appointmentSeriesService.topUp", { timeout: VISITS_TIMEOUT }, () => {
  const world = shared(plainWorld);
  // The top-up reads every series in the worker's database, and the files
  // this worker ran before leave theirs live: one behind NOW's edge (topped up
  // through its own clock's today + 7, say) was counted in this describe's
  // totals, and one that fails would be in its `failed`. Those files are done
  // (a worker runs one file at a time), so their series are soft-deleted.
  beforeAll(async () => {
    await getDb()
      .update(appointmentSeriesSchema)
      .set({ deletedAt: NOW.toISOString() })
      .where(isNull(appointmentSeriesSchema.deletedAt));
  });

  // The series' own zone (Los Angeles) is at 2026-11-18 on NOW, so the
  // target is 2027-02-16. Each run loops until nothing is left to do.
  const TARGET = "2027-02-16";
  // For tests that need only a few visits, not all 39 of Mon, Wed and Fri.
  const MONDAYS = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
  const WEDNESDAYS = "FREQ=WEEKLY;INTERVAL=1;BYDAY=WE";
  const topUpAll = async (now = NOW) => {
    const total = { checked: 0, toppedUp: 0, visits: 0, failed: 0 };
    for (let i = 0; i < 20; i++) {
      const res = ok(await appointmentSeriesService.topUp(now, { limit: 100 }));
      total.checked += res.checked;
      total.toppedUp += res.toppedUp;
      total.visits += res.visits;
      total.failed += res.failed;
      if (!res.checked) break;
    }
    return total;
  };

  const days = async (seriesId: string) =>
    (await visitsOf(seriesId)).filter((v) => !v.deletedAt).map((v) => v.seriesDay);

  /** A visit as a device (or an earlier run) made it. */
  const visit = (
    s: { id: string; groupId: string; recipientId: string },
    day: string,
    visitId = seriesVisitId(s.id, day),
  ) => ({
    id: visitId,
    groupId: s.groupId,
    recipientId: s.recipientId,
    kind: "event" as const,
    title: "Dialysis",
    occurredAt: `${day}T14:00:00.000Z`,
    timeZone: "America/Los_Angeles",
    details: null,
    seriesId: s.id,
    seriesDay: day,
  });

  it("adds the missing days after topped_up_through, with documents and provider links, and a second run writes nothing", async () => {
    const { u, group, input } = world();
    const provider = ok(
      await providerService.create(u.owner.ctx, { groupId: group.id, type: "practice", name: "Clinic" }),
    )!;
    const series = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ startsOn: "2026-11-16", toppedUpThrough: "2026-11-20", providerIds: [provider.id] }),
      ),
    );

    const first = await topUpAll();
    expect(first).toMatchObject({ toppedUp: 1, failed: 0 });
    const got = await days(series.id);
    // Mon, Wed, Fri from 2026-11-23 through 2027-02-15; nothing at or before the old edge.
    expect(got[0]).toBe("2026-11-23");
    expect(got.at(-1)).toBe("2027-02-15");
    expect(got).toHaveLength(37);
    expect(got.every((d) => d! > "2026-11-20" && d! <= TARGET)).toBe(true);

    const rows = await visitsOf(series.id);
    expect(rows[0]).toMatchObject({
      id: seriesVisitId(series.id, "2026-11-23"),
      kind: "event",
      title: "Dialysis",
    });
    expect(new Date(rows[0]!.occurredAt).toISOString()).toBe("2026-11-23T14:00:00.000Z");
    expect(new Date(rows[0]!.endsAt!).toISOString()).toBe("2026-11-23T18:00:00.000Z");
    expect(
      ok(await entryProviderService.listForEntry(u.owner.ctx, rows[0]!.id)).data.map((l) => l.providerId),
    ).toEqual([provider.id]);
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))).toMatchObject({
      toppedUpThrough: TARGET,
    });
    expect(ok(await noteDocumentService.getById(u.owner.ctx, rows[0]!.id))).toBeTruthy();

    const second = await topUpAll();
    expect(second).toMatchObject({ toppedUp: 0, visits: 0, failed: 0 });
    expect(await days(series.id)).toEqual(got);
  });

  it("writes a day whose visit id another group's row holds under a second id, once (B-289)", async () => {
    const { u, input } = world();
    const series = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ rule: MONDAYS, startsOn: "2026-11-16", toppedUpThrough: "2026-11-20" }),
      ),
    );
    // Someone in another group takes the id Monday's visit would have.
    const taken = seriesVisitId(series.id, "2026-11-23");
    const theirs = await otherGroup(u.owner);
    ok(
      await timelineEntryService.create(u.owner.ctx, {
        id: taken,
        groupId: theirs.group.id,
        kind: "note",
        title: "Not a visit",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );

    expect(await topUpAll()).toMatchObject({ failed: 0 });
    const monday = (await visitsOf(series.id)).filter((v) => v.seriesDay === "2026-11-23");
    expect(monday.map((v) => v.id)).toEqual([seriesVisitFallbackId(series.id, "2026-11-23")]);
    expect(ok(await timelineEntryModel.getById(taken, system))).toMatchObject({
      groupId: theirs.group.id,
      title: "Not a visit",
      seriesId: null,
    });

    // Bring the series back to before Monday: a second top-up finds the day written.
    ok(
      await appointmentSeriesModel.update({
        ...system,
        filter: { id: { type: "eq", value: series.id } },
        data: { toppedUpThrough: "2026-11-20" },
      }),
    );
    expect(await topUpAll()).toMatchObject({ failed: 0 });
    expect((await visitsOf(series.id)).filter((v) => v.seriesDay === "2026-11-23")).toHaveLength(1);
  });

  it("keeps topping up after one of the series' providers is deleted, linking only the live ones (B-310)", async () => {
    const { u, group, input } = world();
    const clinic = ok(
      await providerService.create(u.owner.ctx, { groupId: group.id, type: "practice", name: "Clinic" }),
    )!;
    const nephrologist = ok(
      await providerService.create(u.owner.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Example",
      }),
    )!;
    const series = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({
          rule: WEDNESDAYS,
          toppedUpThrough: "2026-11-20",
          providerIds: [clinic.id, nephrologist.id],
        }),
      ),
    );
    ok(await providerService.remove(u.owner.ctx, nephrologist.id));

    const res = await topUpAll();
    expect(res).toMatchObject({ toppedUp: 1, failed: 0 });
    const rows = (await visitsOf(series.id)).filter((v) => v.seriesDay! > "2026-11-20");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of [rows[0]!, rows.at(-1)!]) {
      expect(
        ok(await entryProviderService.listForEntry(u.owner.ctx, row.id)).data.map((l) => l.providerId),
      ).toEqual([clinic.id]);
    }
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))).toMatchObject({
      toppedUpThrough: TARGET,
    });
  });

  it("skips days that already have a live or deleted visit, and converges with a device's ids", async () => {
    const { u, group, recipient, input } = world();
    const series = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ startsOn: "2026-11-16", toppedUpThrough: "2026-11-20" }),
      ),
    );
    const s = { id: series.id, groupId: group.id, recipientId: recipient.id };
    // A draft-id visit (the first visit's pattern), a device-made v5 visit, and a deleted one.
    const draftId = randomUUID();
    ok(await timelineEntryService.create(u.owner.ctx, visit(s, "2026-11-23", draftId)));
    ok(await timelineEntryService.create(u.owner.ctx, visit(s, "2026-11-25")));
    ok(await timelineEntryService.create(u.owner.ctx, visit(s, "2026-11-27")));
    ok(await timelineEntryService.remove(u.owner.ctx, seriesVisitId(series.id, "2026-11-27")));

    await topUpAll();
    const rows = await visitsOf(series.id);
    const on = (day: string) => rows.filter((r) => r.seriesDay === day);
    expect(on("2026-11-23").map((r) => r.id)).toEqual([draftId]);
    expect(on("2026-11-25").map((r) => r.id)).toEqual([seriesVisitId(series.id, "2026-11-25")]);
    expect(on("2026-11-27")).toHaveLength(1);
    expect(on("2026-11-27")[0]!.deletedAt).not.toBeNull();
    // Every other day has exactly one live visit.
    expect(new Set(rows.map((r) => r.seriesDay)).size).toBe(rows.length);
    expect(rows).toHaveLength(37);
  });

  it("stops at COUNT and UNTIL, and ignores deleted series", async () => {
    const { u, input } = world();
    const counted = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({
          rule: "FREQ=DAILY;INTERVAL=1;COUNT=3",
          startsOn: "2026-11-18",
          toppedUpThrough: "2026-11-17",
        }),
      ),
    );
    const until = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({
          rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;UNTIL=20261207",
          startsOn: "2026-11-16",
          toppedUpThrough: "2026-11-17",
        }),
      ),
    );
    const gone = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2026-11-17" })),
    );
    ok(await appointmentSeriesService.remove(u.owner.ctx, gone.id));

    await topUpAll();
    expect(await days(counted.id)).toEqual(["2026-11-18", "2026-11-19", "2026-11-20"]);
    expect(await days(until.id)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
    expect(await visitsOf(gone.id)).toEqual([]);
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, until.id))).toMatchObject({
      toppedUpThrough: TARGET,
    });
    expect(
      ok(await appointmentSeriesService.getById(u.owner.ctx, gone.id, { includeDeleted: true })),
    ).toMatchObject({ toppedUpThrough: "2026-11-17" });
  });

  it("leaves a series that is already 90 days ahead alone, and follows the clock", async () => {
    const { u, input } = world();
    const series = ok(await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: TARGET })));
    await topUpAll();
    expect(await visitsOf(series.id)).toEqual([]);

    // Three days later the edge moves and the new days arrive.
    const later = new Date("2026-11-21T18:00:00.000Z");
    await topUpAll(later);
    expect(await days(series.id)).toEqual(["2027-02-17", "2027-02-19"]);
    expect(ok(await appointmentSeriesService.getById(u.owner.ctx, series.id))).toMatchObject({
      toppedUpThrough: "2027-02-19",
    });
  });

  it("reads and writes no series already 90 days ahead or ended, and still tops up one behind (B-311)", async () => {
    const { u, input } = world();
    const ahead = ok(await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: TARGET })));
    const until = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ rule: `${MONDAYS};UNTIL=20261207`, startsOn: "2026-11-16", toppedUpThrough: "2026-12-07" }),
      ),
    );
    const counted = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({
          rule: "FREQ=DAILY;INTERVAL=1;COUNT=3",
          startsOn: "2026-11-18",
          toppedUpThrough: "2026-11-20",
        }),
      ),
    );
    const behind = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ rule: WEDNESDAYS, toppedUpThrough: "2026-11-17" }),
      ),
    );
    const rowOf = async (id: string) => ok(await appointmentSeriesModel.getById(id, system))!;
    const before = await Promise.all([ahead, until, counted].map((s) => rowOf(s.id)));

    // Only the series behind is looked at: the others aren't read for writing.
    expect(ok(await appointmentSeriesService.topUp(NOW, { limit: 100 }))).toMatchObject({
      checked: 1,
      toppedUp: 1,
      failed: 0,
    });
    expect(await rowOf(behind.id)).toMatchObject({ toppedUpThrough: TARGET });
    expect((await days(behind.id)).length).toBeGreaterThan(0);
    expect(await Promise.all([ahead, until, counted].map((s) => rowOf(s.id)))).toEqual(before);

    // Days later the ended series still aren't rewritten (they'd re-sync to every device).
    await topUpAll(new Date("2026-11-21T18:00:00.000Z"));
    const after = await Promise.all([ahead, until, counted].map((s) => rowOf(s.id)));
    expect(after[0]).toMatchObject({ toppedUpThrough: "2027-02-19" });
    for (const i of [1, 2]) {
      expect(after[i]).toMatchObject({
        toppedUpThrough: before[i]!.toppedUpThrough,
        updatedAt: before[i]!.updatedAt,
      });
    }
    expect(await visitsOf(until.id)).toEqual([]);
    expect(await visitsOf(counted.id)).toEqual([]);
  });

  it("starts no earlier than today after a gap, so no past visits are invented", async () => {
    const { u, input } = world();
    const series = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ rule: WEDNESDAYS, startsOn: "2026-10-01", toppedUpThrough: "2026-10-20" }),
      ),
    );
    await topUpAll();
    const got = await days(series.id);
    expect(got[0]).toBe("2026-11-18");
    expect(got.every((d) => d! >= "2026-11-18")).toBe(true);
  });

  it("goes past failing series instead of stalling on them", async () => {
    const { u, input } = world();
    const bad = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2000-01-01" })),
    );
    const good = ok(
      await appointmentSeriesService.create(
        u.owner.ctx,
        input({ rule: WEDNESDAYS, toppedUpThrough: "2026-11-17" }),
      ),
    );
    // An unreadable provider list makes the bad series' visits fail to write.
    await getDb()
      .update(appointmentSeriesSchema)
      .set({ rule: "FREQ=DAILY;INTERVAL=1", providerIds: [randomUUID()] })
      .where(eq(appointmentSeriesSchema.id, bad.id));
    const res = ok(await appointmentSeriesService.topUp(NOW, { limit: 1 }));
    expect(res).toMatchObject({ failed: 1, toppedUp: 1 });
    expect((await days(good.id)).length).toBeGreaterThan(0);
  });
  it("moves today's all-day visit onto a new series, but not a timed visit that started earlier today", async () => {
    const { u, group, recipient, input } = world();
    const old = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2026-11-17" })),
    );
    const next = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2026-11-17" })),
    );
    const other = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2026-11-17" })),
    );
    const third = ok(
      await appointmentSeriesService.create(u.owner.ctx, input({ toppedUpThrough: "2026-11-17" })),
    );
    const visit = (seriesId: string, day: string, extra: { occurredAt: string; allDay?: boolean }) => ({
      groupId: group.id,
      recipientId: recipient.id,
      kind: "event" as const,
      title: "Dialysis",
      timeZone: "America/Los_Angeles",
      details: null,
      seriesId,
      seriesDay: day,
      ...extra,
    });
    // NOW is 10:00 on Wed 2026-11-18 in Los Angeles.
    const allDay = ok(
      await timelineEntryService.create(
        u.owner.ctx,
        visit(old.id, "2026-11-18", { occurredAt: "2026-11-18T08:00:00.000Z", allDay: true }),
      ),
    )!;
    const timed = ok(
      await timelineEntryService.create(
        u.owner.ctx,
        visit(other.id, "2026-11-18", { occurredAt: "2026-11-18T16:00:00.000Z" }),
      ),
    )!;

    const moved = await timelineEntryService.update(
      u.owner.ctx,
      allDay.id,
      { seriesId: next.id },
      { now: NOW },
    );
    expect(codeOf(moved)).toBe("ok");
    expect(ok(await timelineEntryService.getById(u.owner.ctx, allDay.id))).toMatchObject({
      seriesId: next.id,
    });

    const refused = await timelineEntryService.update(
      u.owner.ctx,
      timed.id,
      { seriesId: third.id },
      { now: NOW },
    );
    expect(codeOf(refused)).toBe("timelineEntryService:pastVisit");
    expect(ok(await timelineEntryService.getById(u.owner.ctx, timed.id))).toMatchObject({
      seriesId: other.id,
    });
  });
});
