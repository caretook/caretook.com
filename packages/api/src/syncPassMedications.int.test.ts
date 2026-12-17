import { getDb, medicationPassService, medicationService } from "@caretook/data";
import { medicationChangeId } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, sqliteTime } from "./testing";

// sync.upload of a Med time's edit that takes one medication out of it and
// puts another in: the device saves each one's schedule as its own edit, so
// both schedules are rewritten and each gets its own change entry, with the
// id the device gave it.

type Ctx = Parameters<typeof medicationService.create>[0];
type World = Awaited<ReturnType<typeof createWorld>>;
type Schedule = Parameters<typeof medicationService.create>[1]["schedule"];

const medicationOf = async (ctx: Ctx, groupId: string, name: string, schedule: Schedule) =>
  ok(await medicationService.create(ctx, { groupId, name, schedule }))!;

const scheduleOf = async (w: World, id: string) =>
  ok(await medicationService.getById(w.u.owner.ctx, id))!.schedule;

const changesOf = async (medicationId: string) =>
  (
    await getDb().$client.query<{ id: string }>(
      `SELECT id FROM timeline_entry WHERE kind = 'medicationChange' AND details->>'medicationId' = $1
         AND details->>'change' <> 'started'`,
      [medicationId],
    )
  ).rows.map((r) => r.id);

describe("sync.upload: a medication out of a Med time and another in", () => {
  it("rewrites both schedules, with a change entry each", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const passes = ok(await medicationPassService.list(w.u.owner.ctx, { groupId: w.group.id })).data;
    const morning = passes.find((p) => p.name === "Morning")!;
    const evening = passes.find((p) => p.name === "Evening")!;
    const lisinopril = await medicationOf(w.u.admin.ctx, w.group.id, "Lisinopril", {
      type: "scheduled",
      slots: [{ passId: morning.id }, { passId: evening.id }],
    });
    const aspirin = await medicationOf(w.u.admin.ctx, w.group.id, "Aspirin", {
      type: "scheduled",
      slots: [{ passId: evening.id, amount: "1 tablet" }],
    });

    const out = { type: "scheduled", slots: [{ passId: evening.id }] };
    const into = {
      type: "scheduled",
      slots: [{ passId: evening.id, amount: "1 tablet" }, { passId: morning.id }],
    };
    const outAt = sqliteTime();
    const intoAt = sqliteTime(1);
    expect(
      await outcomes(caretaker, [
        patchOp("medication", lisinopril.id, { schedule: JSON.stringify(out), updated_at: outAt }),
        patchOp("medication", aspirin.id, { schedule: JSON.stringify(into), updated_at: intoAt }),
      ]),
    ).toEqual(["applied", "applied"]);

    expect(await scheduleOf(w, lisinopril.id)).toEqual(out);
    const stored = await scheduleOf(w, aspirin.id);
    expect(stored.type === "scheduled" && stored.slots).toEqual(expect.arrayContaining(into.slots));
    expect(await changesOf(lisinopril.id)).toEqual([medicationChangeId(lisinopril.id, outAt)]);
    expect(await changesOf(aspirin.id)).toEqual([medicationChangeId(aspirin.id, intoAt)]);
  });
});
