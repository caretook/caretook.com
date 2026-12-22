import type { MedicationSchedule, PassTiming } from "../db/schema";
import type { DueDoses } from "../db/schema";
import type { WorldUser } from "../../test/fixtures";

import { describe, expect, it } from "vitest";
import { getDb } from "../db";
import { createGroup, createUser, ok, system } from "../../test/fixtures";
import * as dueDosesService from "./dueDosesService";
import * as medicationPassService from "./medicationPassService";
import * as medicationService from "./medicationService";
import * as timelineEntryService from "./timelineEntryService";

// The one server load of a group's due doses: the system (the dose pings)
// reads the same slots a member does (the assistants' tools). In UTC; all
// data is fictional.

const NOW = new Date("2026-03-12T12:00:00.000Z");
const ADDED = "2026-02-01T00:00:00.000Z";

const world = async () => {
  const owner = await createUser("owner");
  const { group, recipient } = await createGroup(owner);
  const groupId = group.id;
  await getDb().$client.query(`UPDATE care_recipient SET time_zone = 'UTC' WHERE id = $1`, [recipient.id]);
  const pass = async (name: string, time: string, timing?: PassTiming) =>
    ok(await medicationPassService.create(owner.ctx, { groupId, name, time, ...(timing && { timing }) }))!.id;
  const medication = async (name: string, schedule: MedicationSchedule) => {
    const row = ok(
      await medicationService.create(owner.ctx, { groupId, name, schedule }, { changedAt: ADDED }),
    )!;
    // The core gives no slots before the day a medication was added.
    await getDb().$client.query(`UPDATE medication SET created_at = $1 WHERE id = $2`, [ADDED, row.id]);
    return row.id;
  };
  const dose = async (medicationId: string, occurredAt: string) =>
    ok(
      await timelineEntryService.create(owner.ctx, {
        groupId,
        recipientId: recipient.id,
        kind: "dose",
        occurredAt,
        timeZone: "UTC",
        details: { medicationId, status: "given" },
      } as never),
    );
  return { owner, groupId, pass, medication, dose };
};

const read = async (ctx: WorldUser["ctx"] | typeof system, groupId: string) => {
  const loaded = ok(await dueDosesService.loadDueDoses(ctx, { groupId, timeZone: "UTC", now: NOW }));
  return loaded.due;
};

const slotsOf = (due: DueDoses) =>
  due.matched.map((s) => ({
    medicationId: s.medication.id,
    at: s.at,
    passId: s.passId,
    state: s.state,
    dose: s.dose?.id ?? null,
  }));

describe("dueDosesService.loadDueDoses", () => {
  it("gives the system the slots a member gets: a med time, a time of its own, an interval and a stopped one", async () => {
    const w = await world();
    const morning = await w.pass("Breakfast", "08:00");
    const comfort = await w.pass("Comfort", "06:00", {
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: "2026-03-01T06:00:00.000Z",
    });
    const inMorning = await w.medication("Lisinopril", { type: "scheduled", slots: [{ passId: morning }] });
    const own = await w.medication("Metformin", { type: "scheduled", slots: [{ time: "11:30" }] });
    const interval = await w.medication("Acetaminophen", {
      type: "scheduled",
      slots: [{ passId: comfort }],
    });
    const stopped = await w.medication("Ibuprofen", { type: "scheduled", slots: [{ time: "09:00" }] });
    ok(
      await medicationService.update(w.owner.ctx, stopped, {
        status: "discontinued",
        stoppedOn: "2026-03-10",
        stopReason: "prescriberStopped",
      }),
    );
    await w.dose(inMorning, "2026-03-12T08:05:00.000Z");
    // Before yesterday began: only the last answers carry the chain on.
    await w.dose(interval, "2026-03-10T07:30:00.000Z");

    const asSystem = await read(system, w.groupId);
    expect(slotsOf(asSystem)).toEqual(slotsOf(await read(w.owner.ctx, w.groupId)));
    const today = asSystem.slots.map((s) => [s.medication.id, s.at, s.state]);
    expect(today).toEqual([
      [interval, "2026-03-10T11:30:00.000Z", "overdue"],
      [inMorning, "2026-03-12T08:00:00.000Z", "given"],
      [own, "2026-03-12T11:30:00.000Z", "due"],
    ]);
  });

  it("reads nothing of a group its actor isn't in", async () => {
    const w = await world();
    await w.medication("Metformin", { type: "scheduled", slots: [{ time: "11:30" }] });
    const outsider = await createUser("outsider");
    expect((await read(outsider.ctx, w.groupId)).matched).toEqual([]);
  });
});
