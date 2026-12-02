import type { KeptSchedule } from "@caretook/data/domain";

import { getDb, medicationPassService, medicationService } from "@caretook/data";
import { keptSchedulesMetadata } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own Med time delete: the PATCH clearing
// `deleted_at` brings the pass back with the name the device kept, and its
// metadata (the schedules the delete rewrote, as they were) puts each back
// only where the medication's schedule is still the delete's rewrite, with
// no change entry.

const query = async (text: string, params: unknown[] = []) => getDb().$client.query(text, params);

type Ctx = Parameters<typeof medicationService.create>[0];
type World = { u: { owner: { ctx: Ctx }; admin: { ctx: Ctx } }; group: { id: string } };
type Schedule = Parameters<typeof medicationService.create>[1]["schedule"];

const passesOf = async (w: World) => {
  const passes = ok(await medicationPassService.list(w.u.owner.ctx, { groupId: w.group.id })).data;
  const morning = passes.find((p) => p.name === "Morning");
  const evening = passes.find((p) => p.name === "Evening");
  if (!morning || !evening) throw new Error("no default passes");
  return { morning, evening };
};

const medicationOf = async (w: World, name: string, schedule: Schedule) =>
  ok(await medicationService.create(w.u.admin.ctx, { groupId: w.group.id, name, schedule }))!;

const scheduleOf = async (w: World, id: string) =>
  ok(await medicationService.getById(w.u.owner.ctx, id))!.schedule;

const passOf = async (w: World, id: string) =>
  ok(await medicationPassService.getById(w.u.owner.ctx, id, { includeDeleted: true }))!;

const changeCount = async (w: World) => {
  const { rows } = await query(
    `SELECT count(*) AS n FROM timeline_entry WHERE kind = 'medicationChange' AND group_id = $1`,
    [w.group.id],
  );
  return Number((rows as { n: string }[])[0]!.n);
};

const deleteOp = (id: string) =>
  patchOp("medication_pass", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() });

const undoOp = (id: string, name: string, metadata: string | null) => ({
  ...patchOp("medication_pass", id, { deleted_at: null, name, updated_at: sqliteTime() }),
  metadata,
});

describe("sync.upload: an Undo of one's own Med time delete", () => {
  it("brings the pass back and its medications' schedules where they still fit, with no history; another member's and a viewer's are applied, unwritten", async () => {
    const w = await createWorld();
    const other = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const admin = clientFor(w.u.admin.ctx.authUser);
    const viewer = clientFor(w.u.viewer.ctx.authUser);
    const { morning, evening } = await passesOf(w);

    const both = {
      type: "scheduled" as const,
      slots: [{ passId: morning.id, amount: "1 tablet" }, { passId: evening.id }],
    };
    const onlyMorning = { type: "scheduled" as const, slots: [{ passId: morning.id }] };
    const lisinopril = await medicationOf(w, "Lisinopril", both);
    const metformin = await medicationOf(w, "Metformin", onlyMorning);
    const aspirin = await medicationOf(w, "Aspirin", onlyMorning);
    const elsewhere = await medicationOf(other, "Lisinopril", {
      type: "scheduled",
      slots: [{ time: "08:00" }],
    });

    // As stored (slots in the schedule's own order).
    const storedBoth = await scheduleOf(w, lisinopril.id);

    expect(await outcomes(caretaker, [deleteOp(morning.id)])).toEqual(["applied"]);
    expect(await passOf(w, morning.id)).toMatchObject({ name: "" });
    const rewrittenAspirin = { type: "scheduled", slots: [{ time: "08:00" }] };
    expect(await scheduleOf(w, lisinopril.id)).toEqual({
      type: "scheduled",
      slots: [{ passId: evening.id }, { time: "08:00", amount: "1 tablet" }],
    });
    expect(await scheduleOf(w, aspirin.id)).toEqual(rewrittenAspirin);
    // Metformin is edited since: it keeps its edit.
    const edited = { type: "scheduled" as const, slots: [{ time: "09:30" }] };
    ok(await medicationService.update(w.u.admin.ctx, metformin.id, { schedule: edited }));
    const changes = await changeCount(w);

    const kept: KeptSchedule[] = [
      { medicationId: lisinopril.id, schedule: both },
      { medicationId: metformin.id, schedule: onlyMorning },
      // Adds a time besides the pass: not what the delete rewrote.
      {
        medicationId: aspirin.id,
        schedule: { type: "scheduled", slots: [{ passId: morning.id }, { time: "13:00" }] },
      },
      // Another group's medication.
      { medicationId: elsewhere.id, schedule: { type: "scheduled", slots: [{ passId: morning.id }] } },
    ];
    const metadata = keptSchedulesMetadata(kept);

    // Another member's Undo, and a viewer's: applied, nothing written.
    expect(await outcomes(admin, [undoOp(morning.id, "Morning", metadata)])).toEqual(["applied"]);
    expect(await outcomes(viewer, [undoOp(morning.id, "Morning", metadata)])).toEqual(["applied"]);
    expect(await passOf(w, morning.id)).toMatchObject({ name: "" });
    expect((await passOf(w, morning.id)).deletedAt).not.toBeNull();
    expect(await scheduleOf(w, aspirin.id)).toEqual(rewrittenAspirin);

    expect(await outcomes(caretaker, [undoOp(morning.id, "Morning", metadata)])).toEqual(["applied"]);
    expect(await passOf(w, morning.id)).toMatchObject({
      deletedAt: null,
      name: "Morning",
      time: morning.time,
      updatedBy: w.u.caretaker.user.id,
    });
    expect(await scheduleOf(w, lisinopril.id)).toEqual(storedBoth);
    expect(await scheduleOf(w, metformin.id)).toEqual(edited);
    expect(await scheduleOf(w, aspirin.id)).toEqual(rewrittenAspirin);
    expect(await scheduleOf(other, elsewhere.id)).toEqual({ type: "scheduled", slots: [{ time: "08:00" }] });
    expect(await changeCount(w)).toBe(changes);

    // A replay, now live: not a delete of theirs to bring back.
    expect(await outcomes(caretaker, [undoOp(morning.id, "Morning", metadata)])).toEqual(["applied"]);
    expect(await scheduleOf(w, lisinopril.id)).toEqual(storedBoth);
  });

  it("refuses the deleter's Undo once they may no longer delete it", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const { morning } = await passesOf(w);
    expect(await outcomes(caretaker, [deleteOp(morning.id)])).toEqual(["applied"]);
    await query("UPDATE care_group_member SET role = 'viewer' WHERE group_id = $1 AND user_id = $2", [
      w.group.id,
      w.u.caretaker.user.id,
    ]);
    expect(await outcomes(caretaker, [undoOp(morning.id, "Morning", null)])).toEqual(["applied"]);
    expect((await passOf(w, morning.id)).deletedAt).not.toBeNull();
  });

  it("still brings the pass back when its metadata is malformed, leaving the schedules as the delete left them", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const { morning } = await passesOf(w);
    const medication = await medicationOf(w, "Metformin", {
      type: "scheduled",
      slots: [{ passId: morning.id }],
    });
    expect(await outcomes(caretaker, [deleteOp(morning.id)])).toEqual(["applied"]);
    expect(await outcomes(caretaker, [undoOp(morning.id, "Morning", "{not json")])).toEqual(["applied"]);
    expect(await passOf(w, morning.id)).toMatchObject({ deletedAt: null, name: "Morning" });
    expect(await scheduleOf(w, medication.id)).toEqual({ type: "scheduled", slots: [{ time: "08:00" }] });
  });

  it("puts an interval Med time back as the medication's only slot, never beside another", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const timing = {
      type: "interval",
      everyMinutes: 240,
      from: "due",
      startsAt: "2026-11-18T15:30:00.000Z",
    } as const;
    const comfort = ok(
      await medicationPassService.create(w.u.admin.ctx, {
        groupId: w.group.id,
        name: "Comfort",
        time: "07:30",
        timing,
      }),
    )!;
    const sole = { type: "scheduled" as const, slots: [{ passId: comfort.id, amount: "5 ml" }] };
    const tylenol = await medicationOf(w, "Tylenol", sole);
    const ibuprofen = await medicationOf(w, "Ibuprofen", sole);
    expect(await outcomes(caretaker, [deleteOp(comfort.id)])).toEqual(["applied"]);
    const own = {
      type: "interval",
      everyMinutes: 240,
      from: "due",
      startsAt: timing.startsAt,
      amount: "5 ml",
    };
    expect(await scheduleOf(w, tylenol.id)).toEqual(own);

    const metadata = keptSchedulesMetadata([
      { medicationId: tylenol.id, schedule: sole },
      // Its rewrite is the same interval, but this adds a time beside the pass.
      {
        medicationId: ibuprofen.id,
        schedule: { type: "scheduled", slots: [{ passId: comfort.id, amount: "5 ml" }, { time: "22:00" }] },
      },
    ]);
    expect(await outcomes(caretaker, [undoOp(comfort.id, "Comfort", metadata)])).toEqual(["applied"]);
    expect(await scheduleOf(w, tylenol.id)).toEqual(sole);
    expect(await scheduleOf(w, ibuprofen.id)).toEqual(own);
  });
});
