import type {
  MedicationSchedule,
  MedicationStatus,
  MedicationStopReason,
  PassTiming,
} from "@caretook/data/schema";

import {
  careGroupService,
  getDb,
  medicationPassService,
  medicationService,
  SYSTEM_USER,
  timelineEntryModel,
  timelineEntryService,
} from "@caretook/data";
import { doseSlotIdFor } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { dueFeedWorld } from "../../../data/test/dueFeedWorld";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler } from "./testing";

// The connector's due feed against the full record, in UTC: todays_doses reads
// an interval Med time's next round as past_doses does (the same round
// give_pass then gives), a medication stopped or moved out of the Med time
// still anchors its chain (however old the stop, with no stop date), and a sheet's dose through log_past_doses never
// moves the round todays_doses shows. All data is fictional.

const UTC = "UTC";
/** The moment the moved medication's worlds are read: three days after it left. */
const MOVED_NOW = "2026-03-14T12:00:00.000Z";
/** Every row is added well before the doses. */
const ADDED = "2026-02-01T00:00:00.000Z";

type Slot = {
  medicationId: string;
  time: string;
  at: string;
  state: string;
  dose: { entryId: string } | null;
};
type Round = { passId: string | null; time: string; at: string; state: string; slots: Slot[] };
type Today = { passes: Round[] };
type Past = { days: { day: string; rounds: Round[] }[] };

const iso = (at: string) => new Date(at).toISOString();

type WorldMedication = { id?: string; name: string; schedule: MedicationSchedule } & Partial<{
  status: MedicationStatus;
  stoppedOn: string | null;
  stopReason: MedicationStopReason | null;
}>;
type WorldDose = { id?: string; medicationId: string; occurredAt: string; scheduledFor: string | null };

/** A group in UTC with one Med time on an interval, its medications and their doses, seeded through the services. */
const world = async ({
  now,
  pass,
  medications,
}: {
  now: string;
  pass: { id?: string; name: string; time: string; timing: PassTiming };
  medications: (passId: string) => WorldMedication[];
}) => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group, recipient } = await createGroup(owner);
  const groupId = group.id;
  await getDb().$client.query(`UPDATE care_recipient SET time_zone = $1 WHERE id = $2`, [UTC, recipient.id]);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: groupId } },
      data: { connectorsEnabled: true },
    }),
  );
  const created = ok(await medicationPassService.create(owner.ctx, { groupId, ...pass }))!;
  const ids: string[] = [];
  for (const m of medications(created.id)) {
    const row = ok(await medicationService.create(owner.ctx, { groupId, ...m }, { changedAt: ADDED }))!;
    // The row's own times too: the due-dose core gives no slots before the day it was added.
    await getDb().$client.query(`UPDATE medication SET created_at = $1, updated_at = $1 WHERE id = $2`, [
      ADDED,
      row.id,
    ]);
    ids.push(row.id);
  }
  const addDoses = async (doses: readonly WorldDose[]) => {
    for (const d of doses)
      ok(
        await timelineEntryService.create(owner.ctx, {
          ...(d.id && { id: d.id }),
          groupId,
          recipientId: recipient.id,
          kind: "dose",
          occurredAt: d.occurredAt,
          timeZone: UTC,
          details: {
            medicationId: d.medicationId,
            status: "given",
            ...(d.scheduledFor && { passId: created.id, scheduledFor: d.scheduledFor }),
          },
        } as never),
      );
  };
  const token = (await connectAssistant({ email: owner.user.email, groupId, scope: "readWrite" })).tokens
    .access_token;
  const handler = mcpHandler({ now: () => new Date(now) });
  const call = async <T>(name: string, args: Record<string, unknown> = {}) => {
    const result = await callTool(handler, token, name, args);
    expect(result.isError).toBeUndefined();
    return result.structuredContent as unknown as T;
  };
  const doses = async () =>
    ok(
      await timelineEntryModel.list({
        authUser: SYSTEM_USER,
        filter: { groupId: { type: "eq", value: groupId }, kind: { type: "eq", value: "dose" } },
        paginate: { page: 1, limit: 500 },
      }),
    ).data;
  return { owner, groupId, pass: created, ids, addDoses, call, doses };
};

/** The Med time's rounds todays_doses shows, as "medicationId at state". */
const openIn = (rounds: readonly Round[], passId: string) =>
  rounds
    .filter((r) => r.passId === passId)
    .flatMap((r) => r.slots.filter((s) => !s.dose).map((s) => `${s.medicationId} ${iso(s.at)} ${s.state}`));

/** The ids give_pass gives the open slots of a round of an interval Med time, given at `now`. */
const roundIds = (round: Round, passId: string, passTime: string, now: string) =>
  round.slots
    .filter((s) => !s.dose)
    .map((s) =>
      doseSlotIdFor(
        {
          medicationId: s.medicationId,
          status: "given",
          occurredAt: now,
          slotAt: iso(s.at),
          passId,
          scheduledFor: s.time,
        },
        { timeZone: UTC, passTime, byMoment: true },
      )!,
    );

describe("the connector's due feed", { timeout: 120_000 }, () => {
  it("reads the B-1391 repro's next round two days on as the full record does, and give_pass gives it", async () => {
    const W = dueFeedWorld();
    const w = await world({
      now: W.now,
      pass: W.pass,
      medications: () =>
        W.medications.map((m) => ({
          id: m.id,
          name: m.name,
          schedule: m.schedule,
          status: m.status,
          stoppedOn: m.stoppedOn,
          stopReason: m.stopReason,
        })),
    });
    await w.addDoses(W.doses);
    for (const m of W.medications) if (m.deleted) ok(await medicationService.remove(w.owner.ctx, m.id));

    const today = await w.call<Today>("todays_doses");
    const at = W.expected.nextRoundAt;
    const [acetaminophen, lorazepam] = W.medications;
    expect(openIn(today.passes, W.pass.id)).toEqual([
      `${acetaminophen.id} ${at} overdue`,
      `${lorazepam.id} ${at} overdue`,
    ]);
    // The full record, read from a day whose doses it reads itself: the same round.
    const past = await w.call<Past>("past_doses", { from: "2026-03-09", days: 4 });
    const recorded = past.days.flatMap((d) => d.rounds).filter((r) => r.passId === W.pass.id);
    expect(recorded.flatMap((r) => r.slots.filter((s) => !s.dose).map((s) => iso(s.at)))).toEqual([at, at]);

    const round = today.passes.find((r) => r.passId === W.pass.id)!;
    const expected = roundIds(round, W.pass.id, W.pass.time, W.now);
    await w.call("give_pass", { passId: W.pass.id, occurredAt: W.now });
    const written = (await w.doses()).filter((d) => !W.doses.some((s) => s.id === d.id));
    expect(written.map((d) => d.id).sort()).toEqual([...expected].sort());
  });

  /** A Med time from given with Acetaminophen and Haloperidol, Haloperidol moved out of it to 09:00 on 2026-03-11. */
  const movedWorld = async (everyMinutes: number, doses: (a: string, h: string) => WorldDose[]) => {
    const w = await world({
      now: MOVED_NOW,
      pass: {
        name: "Comfort",
        time: "14:00",
        timing: { type: "interval", everyMinutes, from: "given", startsAt: "2026-03-10T14:00:00.000Z" },
      },
      medications: (passId) => [
        { name: "Acetaminophen", schedule: { type: "scheduled", slots: [{ passId }] } },
        { name: "Haloperidol", schedule: { type: "scheduled", slots: [{ passId }] } },
      ],
    });
    const [a, h] = w.ids as [string, string];
    await w.addDoses(doses(a, h));
    ok(
      await medicationService.update(
        w.owner.ctx,
        h,
        { schedule: { type: "scheduled", slots: [{ time: "09:00" }] } },
        { changedAt: "2026-03-11T01:00:00.000Z" },
      ),
    );
    return { ...w, a, h };
  };

  // Every 8 hours from given: both at 14:00; then Haloperidol at 21:30 for the 22:00 round,
  // Acetaminophen at 00:30. The next round is 21:30 + 8 h, though Haloperidol left three days ago.
  it("still anchors the chain on a medication moved out of the Med time three days ago", async () => {
    const w = await movedWorld(480, (a, h) => [
      { medicationId: a, occurredAt: "2026-03-10T14:00:00.000Z", scheduledFor: "14:00" },
      { medicationId: h, occurredAt: "2026-03-10T14:00:00.000Z", scheduledFor: "14:00" },
      { medicationId: h, occurredAt: "2026-03-10T21:30:00.000Z", scheduledFor: "22:00" },
      { medicationId: a, occurredAt: "2026-03-11T00:30:00.000Z", scheduledFor: "22:00" },
    ]);
    const at = "2026-03-11T05:30:00.000Z";
    const today = await w.call<Today>("todays_doses");
    expect(openIn(today.passes, w.pass.id)).toEqual([`${w.a} ${at} overdue`]);
    const past = await w.call<Past>("past_doses", { from: "2026-03-11", days: 1 });
    expect(openIn(past.days[0]!.rounds, w.pass.id)).toEqual([`${w.a} ${at} overdue`]);

    const before = new Set((await w.doses()).map((d) => d.id));
    const round = today.passes.find((r) => r.passId === w.pass.id)!;
    await w.call("give_pass", { passId: w.pass.id, occurredAt: MOVED_NOW });
    const written = (await w.doses()).filter((d) => !before.has(d.id));
    expect(written.map((d) => [d.id, (d.details as { medicationId: string }).medicationId])).toEqual([
      [roundIds(round, w.pass.id, w.pass.time, MOVED_NOW)[0], w.a],
    ]);
  });

  // B-1393's shape, every 6 hours from given: both at 14:00, then Haloperidol alone at 20:00
  // before it left. The sheet's Acetaminophen at 20:00 joins that round, so the next stays 02:00.
  it("keeps the round todays_doses shows when log_past_doses adds a sheet's dose", async () => {
    const w = await movedWorld(360, (a, h) => [
      { medicationId: a, occurredAt: "2026-03-10T14:00:00.000Z", scheduledFor: "14:00" },
      { medicationId: h, occurredAt: "2026-03-10T14:00:00.000Z", scheduledFor: "14:00" },
      { medicationId: h, occurredAt: "2026-03-10T20:00:00.000Z", scheduledFor: "20:00" },
    ]);
    const shown = async () => openIn((await w.call<Today>("todays_doses")).passes, w.pass.id);
    const at = "2026-03-11T02:00:00.000Z";
    expect(await shown()).toEqual([`${w.a} ${at} overdue`]);

    const sheet = await w.call<{ results: { outcome: string }[] }>("log_past_doses", {
      marks: [{ medicationId: w.a, day: "2026-03-10", time: "20:00", status: "given" }],
    });
    expect(sheet.results.map((r) => r.outcome)).toEqual(["add"]);
    expect(await shown()).toEqual([`${w.a} ${at} overdue`]);
  });

  // Every 8 hours from given: both at 08:00, then Haloperidol alone at 15:30 for the 16:00 round.
  // It was stopped the next day, no stop date known, ten days before the read: past the feed's changes.
  it("still anchors the chain on a medication stopped with no date, its stop older than the changes read", async () => {
    const w = await world({
      now: MOVED_NOW,
      pass: {
        name: "Comfort",
        time: "08:00",
        timing: { type: "interval", everyMinutes: 480, from: "given", startsAt: "2026-03-03T08:00:00.000Z" },
      },
      medications: (passId) =>
        ["Acetaminophen", "Haloperidol"].map((name) => ({
          name,
          schedule: { type: "scheduled", slots: [{ passId }] },
        })),
    });
    const [a, h] = w.ids as [string, string];
    await w.addDoses([
      { medicationId: a, occurredAt: "2026-03-03T08:00:00.000Z", scheduledFor: "08:00" },
      { medicationId: h, occurredAt: "2026-03-03T08:00:00.000Z", scheduledFor: "08:00" },
      { medicationId: h, occurredAt: "2026-03-03T15:30:00.000Z", scheduledFor: "16:00" },
    ]);
    ok(
      await medicationService.update(
        w.owner.ctx,
        h,
        { status: "completed", stoppedOn: null },
        { changedAt: "2026-03-04T09:00:00.000Z" },
      ),
    );
    const today = await w.call<Today>("todays_doses");
    expect(openIn(today.passes, w.pass.id)).toEqual([`${a} 2026-03-03T23:30:00.000Z overdue`]);
  });

  it("reads the last stop from before the changes only for a medication stopped with no date", async () => {
    const FROM = "2026-03-06T00:00:00.000Z";
    const names = ["undated", "lateStop", "dated", "resumed", "current", "removed"] as const;
    const w = await world({
      now: MOVED_NOW,
      pass: { name: "Comfort", time: "08:00", timing: null },
      medications: (passId) =>
        names.map((name) => ({ name, schedule: { type: "scheduled", slots: [{ passId }] } })),
    });
    const id = Object.fromEntries(names.map((name, i) => [name, w.ids[i]!])) as Record<
      (typeof names)[number],
      string
    >;
    const change = async (
      name: (typeof names)[number],
      day: string,
      data: Parameters<typeof medicationService.update>[2],
    ) =>
      ok(await medicationService.update(w.owner.ctx, id[name], data, { changedAt: `${day}T09:00:00.000Z` }));
    const stopped = { status: "completed", stoppedOn: null } as const;
    const stoppedAgain = { status: "discontinued", stoppedOn: null, stopReason: "other" } as const;
    await change("undated", "2026-03-02", stopped);
    await change("undated", "2026-03-04", stoppedAgain);
    await change("lateStop", "2026-03-02", stopped);
    await change("lateStop", "2026-03-08", stoppedAgain);
    await change("dated", "2026-03-04", { status: "completed", stoppedOn: "2026-03-04" });
    await change("resumed", "2026-03-02", stopped);
    await change("resumed", "2026-03-04", { status: "current" });
    await change("removed", "2026-03-04", stopped);
    ok(await medicationService.remove(w.owner.ctx, id.removed));
    // Deleting the line doesn't undo the stop.
    await getDb().$client.query(
      `UPDATE timeline_entry SET deleted_at = now() WHERE group_id = $1 AND details->>'medicationId' = $2`,
      [w.groupId, id.undated],
    );

    const read = async (ctx: typeof w.owner.ctx, from: string) =>
      ok(await timelineEntryService.scheduleChanges(ctx, { groupId: w.groupId, from })).map((c) => {
        const details = c.details as { medicationId: string; change: string };
        return `${names.find((name) => id[name] === details.medicationId)} ${details.change} ${c.occurredAt.slice(0, 10)}`;
      });
    expect(await read(w.owner.ctx, FROM)).toEqual([
      "lateStop stopped 2026-03-08",
      "undated stopped 2026-03-04",
    ]);
    // From before it, once, with the rest.
    const all = await read(w.owner.ctx, "2026-03-03T00:00:00.000Z");
    expect(all.filter((c) => c.startsWith("undated"))).toEqual(["undated stopped 2026-03-04"]);
    // Nobody outside the group reads it.
    expect(await read((await createUser("outsider")).ctx, FROM)).toEqual([]);
  });
});
