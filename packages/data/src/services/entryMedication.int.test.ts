import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import {
  entryMedicationId,
  medicationSchema,
  timelineEntryMedicationSchema,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import { timelineEntryMedicationModel } from "../models";
import { entryMedicationService, medicationService, timelineEntryService } from ".";

// Paper ↔ medication links: entryMedicationService's roles, refusals and the
// one kind it takes, one row per pair, and what a soft and a hard delete of
// either end do to them. Every test builds its own group and users. All data
// is fictional.

const LA = "America/Los_Angeles";
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
// A fixed afternoon in the past: the tests never read the clock.
const AT = "2026-03-14T20:00:00.000Z";

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const { u, group } = world;
  const medication = async (name: string, ctx = u.owner.ctx, groupId = group.id) =>
    ok(await medicationService.create(ctx, { groupId, name, schedule: { type: "asNeeded" } }))!;
  const entry = async (
    kind: "paperwork" | "note" | "labResults",
    ctx = u.caretaker.ctx,
    groupId = group.id,
  ) =>
    ok(
      await timelineEntryService.create(ctx, {
        groupId,
        kind,
        title: "Discharge papers",
        occurredAt: AT,
        timeZone: LA,
      }),
    )!;
  const rowsOf = (entryId: string) =>
    getDb()
      .select()
      .from(timelineEntryMedicationSchema)
      .where(eq(timelineEntryMedicationSchema.entryId, entryId));
  return { ...world, medication, entry, rowsOf };
};

describe("entryMedicationService", () => {
  it("lets each writer link a paper to two medications; a repeat is one row; unlinking takes one off", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const [waterPill, statin] = [await medication("Furosemide"), await medication("Atorvastatin")];
    for (const who of ["owner", "admin", "caretaker"] as const) {
      const paper = await entry("paperwork");
      for (const med of [waterPill, statin]) {
        const pair = { groupId: group.id, entryId: paper.id, medicationId: med.id };
        const id = entryMedicationId(paper.id, med.id);
        expect(ok(await entryMedicationService.link(u[who].ctx, pair)), who).toMatchObject({ id });
        // A device's replay, under the id it derived: the first link stands.
        expect(ok(await entryMedicationService.link(u.caretaker.ctx, { ...pair, id }))).toMatchObject({
          id,
          createdBy: u[who].user.id,
        });
      }
      expect(await rowsOf(paper.id)).toHaveLength(2);
      const id = entryMedicationId(paper.id, statin.id);
      ok(await entryMedicationService.unlink(u[who].ctx, id));
      // Unlinking what's gone is a replay.
      expect(ok(await entryMedicationService.unlink(u[who].ctx, id))).toEqual({ ids: [] });
      expect((await rowsOf(paper.id)).map((l) => l.medicationId)).toEqual([waterPill.id]);
    }
  });

  it("refuses an entry that is no paper", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const med = await medication("Furosemide");
    for (const kind of ["note", "labResults"] as const) {
      const x = await entry(kind);
      expect(
        codeOf(
          await entryMedicationService.link(u.caretaker.ctx, {
            groupId: group.id,
            entryId: x.id,
            medicationId: med.id,
          }),
        ),
        kind,
      ).toBe("entryMedicationService:wrongKind");
      expect(await rowsOf(x.id)).toEqual([]);
    }
  });

  it("refuses a viewer, both easy roles and a non-member; members still read the link", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const [paper, med] = [await entry("paperwork"), await medication("Furosemide")];
    const pair = { groupId: group.id, entryId: paper.id, medicationId: med.id };
    const id = entryMedicationId(paper.id, med.id);
    const refused = ["viewer", "easy_helper", "easy_viewer", "outsider"] as const;
    for (const who of refused)
      expect(codeOf(await entryMedicationService.link(u[who].ctx, pair)), who).toBe(
        "permissions:unauthorized",
      );
    expect(await rowsOf(paper.id)).toEqual([]);

    ok(await entryMedicationService.link(u.caretaker.ctx, pair));
    for (const who of refused) {
      expect(codeOf(await entryMedicationService.unlink(u[who].ctx, id)), who).toBe(
        "permissions:unauthorized",
      );
      const seen = ok(
        await timelineEntryMedicationModel.list({ ...u[who].ctx, filter: { id: { type: "eq", value: id } } }),
      );
      expect(
        seen.data.map((l) => l.id),
        who,
      ).toEqual(who === "outsider" ? [] : [id]);
    }
    expect(await rowsOf(paper.id)).toHaveLength(1);
  });

  it("refuses another group's paper or medication, and an id that isn't the pair's", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const [paper, med] = [await entry("paperwork"), await medication("Furosemide")];
    const other = await createWorld({ members: [] });
    const pair = { groupId: group.id, entryId: paper.id, medicationId: med.id };
    for (const wrong of [
      { entryId: (await entry("paperwork", other.u.owner.ctx, other.group.id)).id },
      { medicationId: (await medication("Metoprolol", other.u.owner.ctx, other.group.id)).id },
    ])
      expect(codeOf(await entryMedicationService.link(u.caretaker.ctx, { ...pair, ...wrong }))).toBe(
        "permissions:unauthorized",
      );
    expect(
      codeOf(await entryMedicationService.link(other.u.owner.ctx, { ...pair, groupId: other.group.id })),
    ).toBe("permissions:unauthorized");
    expect(
      codeOf(await entryMedicationService.link(u.caretaker.ctx, { ...pair, groupId: other.group.id })),
    ).toBe("entryMedicationService:immutable");
    expect(codeOf(await entryMedicationService.link(u.caretaker.ctx, { ...pair, id: randomUUID() }))).toBe(
      "entryMedicationService:invalid",
    );
    expect(await rowsOf(paper.id)).toEqual([]);
  });

  it("refuses a deleted end, and keeps a link through a soft delete of either", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const [paper, med, gone] = [
      await entry("paperwork"),
      await medication("Furosemide"),
      await medication("Warfarin"),
    ];
    const pair = { groupId: group.id, entryId: paper.id, medicationId: med.id };
    ok(await medicationService.remove(u.caretaker.ctx, gone.id));
    expect(
      codeOf(await entryMedicationService.link(u.caretaker.ctx, { ...pair, medicationId: gone.id })),
    ).toBe("entryMedicationService:medicationNotFound");
    ok(await entryMedicationService.link(u.caretaker.ctx, pair));

    ok(await medicationService.remove(u.caretaker.ctx, med.id));
    ok(await timelineEntryService.remove(u.caretaker.ctx, paper.id));
    expect(await rowsOf(paper.id)).toHaveLength(1);
    expect(codeOf(await entryMedicationService.link(u.caretaker.ctx, pair))).toBe(
      "entryMedicationService:entryNotFound",
    );
  });

  it("goes with a hard delete of either end (the keys cascade)", async () => {
    const { u, group, medication, entry, rowsOf } = await setup();
    const [paper, other, med] = [
      await entry("paperwork"),
      await entry("paperwork"),
      await medication("Furosemide"),
    ];
    for (const entryId of [paper.id, other.id])
      ok(
        await entryMedicationService.link(u.caretaker.ctx, {
          groupId: group.id,
          entryId,
          medicationId: med.id,
        }),
      );
    await getDb().delete(timelineEntrySchema).where(eq(timelineEntrySchema.id, paper.id));
    expect(await rowsOf(paper.id)).toEqual([]);
    expect(await rowsOf(other.id)).toHaveLength(1);
    // The medication's "started" entry names it in its details, not by a key.
    await getDb().delete(medicationSchema).where(eq(medicationSchema.id, med.id));
    expect(await rowsOf(other.id)).toEqual([]);
  });
});
