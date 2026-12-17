import { and, asc, eq, notInArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { medicationPassSchema, medicationSchema, timelineEntrySchema } from "../db/schema";
import { isError } from "../errors";
import { assistantActionService, medicationPassService, medicationService } from ".";
import { addDays } from "../domain/core/entryTiming";
import { dayInZone, timeInZone, zonedInstant } from "../domain/core/zonedDay";

// One batch logging doses and then giving their med time, on the server's
// runner: it writes the doses the same actions write one call after another.
// Comfort (Morphine, Senna, Zofran) on a fixed day in the past, the clock
// pinned late. All data is fictional.
//
// One world per med-time rule, shared by its tests: a run writes only doses,
// and each test's `sameAsApart` deletes them before it starts.

const LA = "America/Los_Angeles";
const DAY = addDays(dayInZone(new Date(), LA), -5);
const BEFORE = addDays(DAY, -3);
const at = (time: string, day = DAY) => zonedInstant(day, time, LA).toISOString();

type Rule = { hours: number; from: "due" | "given" } | null;
type Mark = { name: string; when: string; status?: string; amount?: string; note?: string };
/** A med time given at a moment, or a dose logged. */
type Step = { give: string } | Mark;

/** Comfort every few hours from 10:00 three days before `DAY`, or at 10:00 by the clock (null). */
const world = async (rule: Rule) => {
  const { u, group } = await createWorld({ members: ["caretaker"] });
  const addPass = async (name: string, time: string) =>
    ok(await medicationPassService.create(u.owner.ctx, { groupId: group.id, name, time }))!;
  const comfort = await addPass("Comfort", "10:00");
  const bedtime = await addPass("Bedtime", "11:30");
  if (rule)
    await getDb()
      .update(medicationPassSchema)
      .set({
        timing: {
          type: "interval",
          everyMinutes: rule.hours * 60,
          from: rule.from,
          startsAt: at("10:00", BEFORE),
        },
      })
      .where(eq(medicationPassSchema.id, comfort.id));
  const added = at("09:00", addDays(DAY, -10));
  const ids = new Map<string, string>();
  const slots = (...passIds: string[]) => ({
    type: "scheduled" as const,
    slots: passIds.map((passId) => ({ passId })),
  });
  // One in an interval med time is in no other.
  for (const [name, schedule] of [
    ["Morphine", slots(comfort.id)],
    ["Senna", slots(comfort.id)],
    ["Zofran", rule ? slots(comfort.id) : slots(comfort.id, bedtime.id)],
    ["Tylenol", { type: "asNeeded" as const, maxPerDay: 4 }],
  ] as const) {
    const medication = ok(
      await medicationService.create(
        u.caretaker.ctx,
        { groupId: group.id, name, schedule },
        { changedAt: added },
      ),
    )!;
    ids.set(name, medication.id);
  }
  // The rows too: a medication's slots start at its row.
  await getDb()
    .update(medicationSchema)
    .set({ createdAt: added })
    .where(eq(medicationSchema.groupId, group.id));
  const run = (...steps: Step[]) =>
    assistantActionService.run(
      u.caretaker.ctx,
      group.id,
      steps.map((step) =>
        "give" in step
          ? { type: "givePass", passId: comfort.id, occurredAt: step.give }
          : {
              type: "logDose",
              medicationId: ids.get(step.name),
              status: step.status ?? "given",
              occurredAt: step.when,
              ...(step.amount && { amount: step.amount }),
              ...(step.note && { note: step.note }),
            },
      ),
      { via: "Test Claude", now: new Date(at("23:00")) },
    );
  const names = new Map([...ids].map(([name, id]) => [id, name]));
  const passNames = new Map([
    [comfort.id, "Comfort"],
    [bedtime.id, "Bedtime"],
  ]);
  const rows = async () =>
    (
      await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, group.id))
    ).filter((e) => e.kind === "dose" && !e.deletedAt);
  /** Each live dose whole, but for what differs by run: its id as slot or random, its round as in one or not. */
  const doses = async () =>
    (await rows())
      .map((e) => {
        const d = e.details as Record<string, string | null | undefined>;
        const when = new Date(e.occurredAt);
        return [
          `${names.get(d.medicationId!)} ${d.status} ${dayInZone(when, LA)} ${timeInZone(when, LA)}`,
          `for ${(d.passId && passNames.get(d.passId)) ?? "-"} ${d.scheduledFor ?? "-"}`,
          `${d.amount ?? "-"} ${d.note ?? "-"}`,
          `${d.passLogId ? "in a round" : "alone"}, ${e.id[14] === "5" ? "slot" : "random"} id`,
        ].join("; ");
      })
      .sort();
  const medicationsGiven = async () =>
    (await rows()).map((e) => names.get((e.details as { medicationId: string }).medicationId)).sort();
  const isDose = and(eq(timelineEntrySchema.groupId, group.id), eq(timelineEntrySchema.kind, "dose"));
  /** Every dose row whole, deleted ones too. */
  const doseRows = () =>
    getDb().select().from(timelineEntrySchema).where(isDose).orderBy(asc(timelineEntrySchema.id));
  /**
   * Runs `steps` in one batch and one call after another, both after `first`
   * one by one, and expects the same doses; a refusal in the second way is the
   * batch's, at its index, with nothing written. Returns the batch's answer.
   */
  const sameAsApart = async (steps: Step[], first: Step[] = []) => {
    await getDb().delete(timelineEntrySchema).where(isDose);
    for (const step of first) ok(await run(step));
    const before = await doseRows();
    const started = await doses();
    let refused: { code: string; index: number } | null = null;
    for (const [index, step] of steps.entries()) {
      const res = await run(step);
      if (!isError(res)) continue;
      refused = { code: res.code, index };
      break;
    }
    const apart = await doses();
    // Back to where the calls started: what they wrote goes, and what `first` wrote stands as it was.
    const added = notInArray(
      timelineEntrySchema.id,
      before.map((e) => e.id),
    );
    await getDb().delete(timelineEntrySchema).where(and(isDose, added));
    expect(await doseRows()).toEqual(before);
    const res = await run(...steps);
    expect(await doses()).toEqual(refused ? started : apart);
    expect(isError(res) ? { code: res.code, index: res.meta.index } : null).toEqual(refused);
    return res;
  };
  return { run, sameAsApart, medicationsGiven };
};

const RULES: [string, Rule][] = [
  ["at a clock time", null],
  ["every 4 hours from due", { hours: 4, from: "due" }],
  ["every 4 hours from given", { hours: 4, from: "given" }],
];

describe.each(RULES)("assistantActionService.run: a dose, then its med time, %s", (_, rule) => {
  // For an interval med time, yesterday's last round given: what today's go on from.
  const first: Step[] = rule ? [{ give: at("10:00", BEFORE) }, { give: at("06:00") }] : [];
  const give: Step = { give: at("10:05") };
  const morphine: Mark = { name: "Morphine", when: at("10:05") };
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => {
    w = await world(rule);
  });

  it("is written once", async () => {
    const res = ok(await w.sameAsApart([morphine, give], first));
    expect(res.byAction.map((ids) => ids.length)).toEqual([1, 2]);
    expect(new Set(res.ids).size).toBe(3);
  });

  it.each<[string, Step[]]>([
    ["skipped", [{ ...morphine, status: "skipped" }, give]],
    ["refused", [{ ...morphine, status: "refused" }, give]],
    ["with an amount and a note", [{ ...morphine, amount: "2 tablets", note: "With food" }, give]],
    ["as needed", [{ name: "Tylenol", when: at("10:05") }, give]],
    ["off schedule, after", [{ ...morphine, when: at("13:20") }, give]],
    ["off schedule, before", [{ ...morphine, when: at("07:10") }, give]],
    ["late, the med time at the same moment", [{ ...morphine, when: at("11:10") }, { give: at("11:10") }]],
    ["in two med times, nearer this one", [{ name: "Zofran", when: at("10:20") }, give]],
    ["in two med times, nearer the other", [{ name: "Zofran", when: at("11:20") }, give]],
    ["written in another zone's time", [{ ...morphine, when: at("10:05").replace("Z", "+00:00") }, give]],
    ["two of the round", [morphine, { name: "Senna", when: at("10:01") }, give]],
    ["the same one twice", [morphine, { ...morphine, amount: "2 tablets" }, give]],
    ["a day before", [{ ...morphine, when: at("10:05", addDays(DAY, -1)) }, give]],
    ["days before", [{ ...morphine, when: at("14:00", BEFORE) }, give]],
    ["the next round", [morphine, { give: at("14:10") }]],
    ["with something else between", [morphine, { name: "Tylenol", when: at("09:50") }, give]],
  ])("%s, writes what two calls write", async (_name, steps) => {
    await w.sameAsApart(steps, first);
  });

  it("already logged, is left alone and not given again", async () => {
    const res = ok(await w.sameAsApart([morphine, give], [...first, morphine]));
    expect(res.alreadyLogged).toEqual(res.byAction[0]);
    expect(res.byAction.map((ids) => ids.length)).toEqual([1, 2]);
  });

  it("that is the whole round, leaves nothing: refused at the med time, nothing written", async () => {
    const all = ["Morphine", "Senna", "Zofran"].map((name): Step => ({ name, when: at("10:05") }));
    const res = await w.sameAsApart([...all, give]);
    expect(isError(res) && [res.code, res.meta.index]).toEqual(["assistantActionService:nothingLeft", 3]);
    expect(await w.medicationsGiven()).toEqual([]);
  });
});
