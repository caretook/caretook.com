import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { medicationPassSchema, medicationSchema, timelineEntrySchema } from "../db/schema";
import { isError } from "../errors";
import { assistantActionService, medicationPassService, medicationService } from ".";
import { addDays } from "../domain/core/entryTiming";
import { dayInZone, timeInZone, zonedInstant } from "../domain/core/zonedDay";

// One batch naming a med time twice on the server's runner (B-1400): a later
// give is planned with the doses the batch has planned, so a round is never
// given twice. Comfort (Morphine, Senna) on a fixed day in the past, the
// clock pinned late. All data is fictional.

const LA = "America/Los_Angeles";
const DAY = addDays(dayInZone(new Date(), LA), -5);
const at = (time: string, day = DAY) => zonedInstant(day, time, LA).toISOString();
const LATER = addDays(DAY, 2);

type Rule = { hours: number; from: "due" | "given" } | null;

/** Comfort every few hours from 10:00 on `DAY`, or at 10:00 by the clock (null). */
const world = async (rule: Rule) => {
  const { u, group } = await createWorld();
  const pass = ok(
    await medicationPassService.create(u.owner.ctx, { groupId: group.id, name: "Comfort", time: "10:00" }),
  )!;
  if (rule)
    await getDb()
      .update(medicationPassSchema)
      .set({
        timing: { type: "interval", everyMinutes: rule.hours * 60, from: rule.from, startsAt: at("10:00") },
      })
      .where(eq(medicationPassSchema.id, pass.id));
  const added = at("09:00", addDays(DAY, -10));
  const names = new Map<string, string>();
  for (const name of ["Morphine", "Senna"]) {
    const medication = ok(
      await medicationService.create(
        u.caretaker.ctx,
        { groupId: group.id, name, schedule: { type: "scheduled", slots: [{ passId: pass.id }] } },
        { changedAt: added },
      ),
    )!;
    names.set(medication.id, name);
  }
  // The rows too: a medication's slots start at its row.
  await getDb()
    .update(medicationSchema)
    .set({ createdAt: added })
    .where(eq(medicationSchema.groupId, group.id));
  /** Gives Comfort at each moment, in one batch. */
  const give = (...moments: string[]) =>
    assistantActionService.run(
      u.caretaker.ctx,
      group.id,
      moments.map((occurredAt) => ({ type: "givePass", passId: pass.id, occurredAt })),
      { via: "Test Claude", now: new Date(at("23:00", LATER)) },
    );
  /** Each live dose as "Medication round at time". */
  const doses = async () =>
    (await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, group.id)))
      .filter((e) => e.kind === "dose" && !e.deletedAt)
      .map((e) => {
        const d = e.details as { medicationId: string; scheduledFor: string };
        return `${names.get(d.medicationId)} ${d.scheduledFor} at ${timeInZone(new Date(e.occurredAt), LA)}`;
      })
      .sort();
  /** Logs Morphine, then gives Comfort, at one moment in one batch. */
  const logThenGive = (occurredAt: string) =>
    assistantActionService.run(
      u.caretaker.ctx,
      group.id,
      [
        { type: "logDose", medicationId: [...names.keys()][0], status: "given", occurredAt },
        { type: "givePass", passId: pass.id, occurredAt },
      ],
      { via: "Test Claude", now: new Date(at("23:00", LATER)) },
    );
  return { give, logThenGive, doses };
};

const RULES: [string, Rule][] = [
  ["at a clock time", null],
  ["every 4 hours from due", { hours: 4, from: "due" }],
  ["every 4 hours from given", { hours: 4, from: "given" }],
];

describe("assistantActionService.run: a med time named twice in one batch", () => {
  it.each(RULES)("%s, at one moment, is refused, naming the second and writing nothing", async (_, rule) => {
    const w = await world(rule);
    const res = await w.give(at("10:05"), at("10:05"));
    expect(await w.doses()).toEqual([]);
    expect(isError(res) && [res.code, res.meta.index]).toEqual(["assistantActionService:nothingLeft", 1]);
    ok(await w.give(at("10:05")));
    expect(await w.doses()).toEqual(["Morphine 10:00 at 10:05", "Senna 10:00 at 10:05"]);
  });

  it.each(RULES)("%s, at two moments on one round, is refused too", async (_, rule) => {
    const w = await world(rule);
    const res = await w.give(at("10:05"), at("10:20"));
    expect(await w.doses()).toEqual([]);
    expect(isError(res) && [res.code, res.meta.index]).toEqual(["assistantActionService:nothingLeft", 1]);
  });

  it("from given, two moments on two rounds give both, the second counted from the first", async () => {
    const w = await world({ hours: 4, from: "given" });
    ok(await w.give(at("10:05"), at("14:10")));
    expect(await w.doses()).toEqual([
      "Morphine 10:00 at 10:05",
      "Morphine 14:05 at 14:10",
      "Senna 10:00 at 10:05",
      "Senna 14:05 at 14:10",
    ]);
  });

  it("from given, a dose planned days before is where the chain goes on from", async () => {
    const w = await world({ hours: 4, from: "given" });
    ok(await w.give(at("10:05"), at("08:00", LATER)));
    expect(await w.doses()).toEqual([
      "Morphine 10:00 at 10:05",
      "Morphine 14:05 at 08:00",
      "Senna 10:00 at 10:05",
      "Senna 14:05 at 08:00",
    ]);
  });

  it("at a clock time, two days' rounds are both given", async () => {
    const w = await world(null);
    const res = ok(await w.give(at("10:05"), at("10:10", LATER)));
    expect(res.byAction.map((ids) => ids.length)).toEqual([2, 2]);
    expect(new Set(res.ids).size).toBe(4);
  });

  // Today's behaviour, not as it should be: a pass isn't planned with a
  // `logDose` of its batch, so Morphine is written twice. What it must hold is
  // the ids: both doses are for one slot id, and only the first may take it.
  it("after a logDose for one of its slots, the ids of the batch never collide", async () => {
    const w = await world(null);
    const res = ok(await w.logThenGive(at("10:05")));
    expect(res.byAction.map((ids) => ids.length)).toEqual([1, 2]);
    expect(new Set(res.ids).size).toBe(3);
    expect(await w.doses()).toEqual([
      "Morphine 10:00 at 10:05",
      "Morphine 10:00 at 10:05",
      "Senna 10:00 at 10:05",
    ]);
  });
});
