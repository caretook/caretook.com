import {
  careGroupService,
  getDb,
  medicationPassService,
  medicationService,
  timelineEntryService,
} from "@caretook/data";
import { addDays, dayInZone, timeInZone, zonedInstant } from "@caretook/data/domain";
import { doseWarningText } from "@caretook/data/schema";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// log_dose answers with the Dose sheet's warnings (doseWarnings in
// doseWarningText's words) on a given dose: its slot already given, an
// as-needed one at its maximum over 24 hours, a least gap not yet passed. A notice, not a refusal: the dose is logged.
// On an interval (an interval Med time's too) the dose names the instance it
// answers (`intervalSlotFor`), and is checked as that instance.
// Times are from the file's now, read once and the tools' now too (a dose
// can't be ahead), slots from them in the group's zone, so they pass at any
// hour and on a day the clocks change (`slotMoments`): a medication is added a week ago (`added`),
// so a slot just before midnight is on yesterday's schedule. give_pass on an as-needed Med time warns as its round does (over the
// maximum, too soon). All data is fictional.

const LA = "America/Los_Angeles";
const REAL = Date.now();
/**
 * The file's now, read once: the tools' clock and every time below. Never a
 * day's first minute in Los Angeles, which has no earlier minute that day for
 * a first dose.
 */
const NOW = timeInZone(new Date(REAL), LA) === "00:00" ? REAL - 60_000 : REAL;
const handler = mcpHandler({ now: () => new Date(NOW) });
/** A whole minute this many minutes before now, as ISO. */
const minutesAgo = (minutes: number) => {
  const ms = NOW - minutes * 60_000;
  return new Date(ms - (ms % 60_000)).toISOString();
};
const msOf = (iso: string) => new Date(iso).getTime();
/** The "HH:MM" in Los Angeles of an ISO time, a slot's time. */
const clockOf = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: LA,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
/** Whether a slot at this moment's clock, on its day in Los Angeles, is at this moment. */
const isSlotMoment = (iso: string) =>
  zonedInstant(dayInZone(new Date(iso), LA), clockOf(iso), LA).toISOString() === iso;
/**
 * Moments this many minutes before now (negative: ahead), all moved back by
 * the same whole hours until a slot at each one's clock is at it: a time the
 * clocks show twice (01:00-01:59 on a fall-back day) is a slot at its first.
 * A clock change moves an hour at most, so a few hours back always find
 * them; past that it throws rather than looping on.
 */
const MAX_HOURS_BACK = 4;
const slotMoments = <T extends number[]>(...minutes: T) => {
  for (let hours = 0; hours <= MAX_HOURS_BACK; hours++) {
    const at = minutes.map((m) => minutesAgo(m + hours * 60));
    if (at.every(isSlotMoment)) return at as { [K in keyof T]: string };
  }
  throw new Error(
    `slotMoments: no slot moments for minutes [${minutes.join(", ")}] moved back 0 to ${MAX_HOURS_BACK} hours`,
  );
};

type Answer = Awaited<ReturnType<typeof callTool>>;
const warningsOf = (answer: Answer) => (answer.structuredContent as { warnings?: string[] }).warnings ?? [];
const entryIdsOf = (answer: Answer) => (answer.structuredContent as { entryIds: string[] }).entryIds;

let token = "";
let owner: Awaited<ReturnType<typeof createUser>>;
let groupId = "";

/**
 * Added a week ago, so its slots are on yesterday's schedule too: a day before
 * the one it was added has none, and `changedAt` dates only its change entry.
 */
const added = async (ctx: typeof owner.ctx, input: Record<string, unknown>) => {
  const weekAgo = minutesAgo(7 * 24 * 60);
  const med = ok(await medicationService.create(ctx, input as never, { changedAt: weekAgo }))!;
  await getDb().$client.query("UPDATE medication SET created_at = $1 WHERE id = $2", [weekAgo, med.id]);
  return med;
};
const medication = (name: string, schedule: Record<string, unknown>) =>
  added(owner.ctx, { groupId, name, schedule });
const logDose = (args: Record<string, unknown>) => callTool(handler, token, "log_dose", args);

describe("log_dose: the Dose sheet's warnings", () => {
  beforeAll(async () => {
    owner = await createUser("owner");
    await enablePasswordSignIn(owner.user.id);
    const { group } = await createGroup(owner);
    groupId = group.id;
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: groupId } },
        data: { connectorsEnabled: true },
      }),
    );
    token = (await connectAssistant({ email: owner.user.email, groupId })).tokens.access_token;
  });

  it("a dose for a slot given earlier is logged with the already-given warning", async () => {
    const [givenAt, now] = slotMoments(25, 0);
    const med = await medication("Lisinopril", { type: "scheduled", slots: [{ time: clockOf(givenAt) }] });

    const first = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "1 tablet",
      occurredAt: givenAt,
    });
    expect(first.isError).toBeUndefined();
    expect(warningsOf(first)).toEqual([]);
    expect(textOf(first).split("\n")).toHaveLength(3);

    const second = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: now,
    });
    expect(second.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(givenAt), givenAt }, LA);
    expect(warning).toMatch(/ dose was already given at /);
    expect(warningsOf(second)).toEqual([warning]);
    expect(textOf(second).split("\n").slice(0, 2)).toEqual([expect.stringMatching(/^Logged: /), warning]);
    // Logged all the same: a dose of its own.
    expect(entryIdsOf(second)).toHaveLength(1);
    expect(entryIdsOf(second)).not.toEqual(entryIdsOf(first));
  });

  it("an as-needed dose past its maximum is logged with the over-maximum warning", async () => {
    const med = await medication("Acetaminophen", { type: "asNeeded", maxPerDay: 2 });
    const now = minutesAgo(0);

    const first = await logDose({ medicationId: med.id, status: "given", occurredAt: now });
    const second = await logDose({ medicationId: med.id, status: "given", occurredAt: now });
    expect([warningsOf(first), warningsOf(second)]).toEqual([[], []]);

    const third = await logDose({ medicationId: med.id, status: "given", occurredAt: now });
    expect(third.isError).toBeUndefined();
    const warning = doseWarningText({ type: "overMax", count: 2, max: 2 }, LA);
    expect(warningsOf(third)).toEqual([warning]);
    expect(textOf(third)).toContain(`\n${warning}\n`);
    expect(entryIdsOf(third)).toHaveLength(1);
  });

  it("an as-needed dose from days ago is checked against the 24 hours around it", async () => {
    const med = await medication("Naproxen", { type: "asNeeded", maxPerDay: 1 });
    const daysAgo = (hours: number) => minutesAgo(3 * 24 * 60 + hours * 60);
    const first = await logDose({ medicationId: med.id, status: "given", occurredAt: daysAgo(0) });
    const before = await logDose({ medicationId: med.id, status: "given", occurredAt: daysAgo(20) });
    const apart = await logDose({ medicationId: med.id, status: "given", occurredAt: daysAgo(-30) });
    const warning = doseWarningText({ type: "overMax", count: 1, max: 1, around: true }, LA);
    expect([first, before, apart].map(warningsOf)).toEqual([[], [warning], []]);
  });

  it("a first dose, a repeat and a skipped dose answer as before", async () => {
    const [now] = slotMoments(0);
    const med = await medication("Metoprolol", { type: "scheduled", slots: [{ time: clockOf(now) }] });

    const first = await logDose({ medicationId: med.id, status: "given", occurredAt: now });
    expect(warningsOf(first)).toEqual([]);
    expect(textOf(first).split("\n")).toHaveLength(3);

    const repeat = await logDose({ medicationId: med.id, status: "given", occurredAt: now });
    expect(textOf(repeat)).toMatch(/^Already logged, nothing added: /);
    expect(warningsOf(repeat)).toEqual([]);
    expect(textOf(repeat).split("\n")).toHaveLength(3);

    const skipped = await logDose({
      medicationId: med.id,
      status: "skipped",
      note: "Asleep",
      occurredAt: now,
    });
    expect(warningsOf(skipped)).toEqual([]);
  });

  it("a dose more than 120 minutes from a given slot isn't that slot's: no warning", async () => {
    // All on one day: after midnight a dose is last night's slot's, however far (`lastNightSlotFor`).
    const HALF_DAY = 12 * 60;
    const dayOf = (minutes: number) => dayInZone(new Date(minutesAgo(minutes)), LA);
    const back = dayOf(HALF_DAY) === dayOf(0) ? 0 : HALF_DAY;
    const [slot, givenAt, now] = slotMoments(240 + back, 235 + back, back);
    const med = await medication("Amlodipine", { type: "scheduled", slots: [{ time: clockOf(slot) }] });

    const first = await logDose({ medicationId: med.id, status: "given", occurredAt: givenAt });
    expect(warningsOf(first)).toEqual([]);
    const late = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "1 tablet",
      occurredAt: now,
    });
    expect(late.isError).toBeUndefined();
    expect(warningsOf(late)).toEqual([]);
  });

  it("a dose between two slots warns for the given slot it's recorded against", async () => {
    // Slots two hours apart ("08:00" and "10:00"); the dose at "08:30" is within both windows.
    const [eight, ten, now] = slotMoments(30, -90, 0);
    const med = await medication("Levothyroxine", {
      type: "scheduled",
      slots: [{ time: clockOf(eight) }, { time: clockOf(ten) }],
    });

    const first = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "1 tablet",
      occurredAt: eight,
    });
    expect(warningsOf(first)).toEqual([]);

    const between = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: now,
    });
    expect(between.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(eight), givenAt: eight }, LA);
    expect(warningsOf(between)).toEqual([warning]);
    expect(entryIdsOf(between)).toHaveLength(1);
    expect(entryIdsOf(between)).not.toEqual(entryIdsOf(first));
  });

  it("a dose nearer an open slot than the given one answers it with no warning", async () => {
    // Slots "08:00" and "10:00"; the dose at "09:50" answers "10:00".
    const [eight, ten, now] = slotMoments(110, -10, 0);
    const med = await medication("Furosemide", {
      type: "scheduled",
      slots: [{ time: clockOf(eight) }, { time: clockOf(ten) }],
    });

    await logDose({ medicationId: med.id, status: "given", amount: "1 tablet", occurredAt: eight });
    const late = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: now,
    });
    expect(late.isError).toBeUndefined();
    expect(warningsOf(late)).toEqual([]);
    expect(textOf(late).split("\n")).toHaveLength(3);
  });

  it.each([
    ["unknown", { type: "unknown" }],
    ["as needed", { type: "asNeeded" }],
  ])("a dose for yesterday's given slot, the schedule since %s, has no slot to warn about", async (_, to) => {
    const yesterday = addDays(dayInZone(new Date(NOW), LA), -1);
    const at = (clock: string) => zonedInstant(yesterday, clock, LA).toISOString();
    const med = await medication("Ramipril", { type: "scheduled", slots: [{ time: "08:00" }] });
    await logDose({ medicationId: med.id, status: "given", occurredAt: at("08:00") });
    const changed = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      schedule: to,
    });
    expect(changed.isError).toBeFalsy();

    const later = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: at("08:10"),
    });
    expect(later.isError).toBeUndefined();
    expect(warningsOf(later)).toEqual([]);
  });

  it("a dose for yesterday's given slot, its Med time since made as needed, warns it was given", async () => {
    const yesterday = addDays(dayInZone(new Date(NOW), LA), -1);
    const at = (clock: string) => zonedInstant(yesterday, clock, LA).toISOString();
    const pass = ok(
      await medicationPassService.create(owner.ctx, {
        groupId,
        name: "Sunrise",
        time: "08:00",
        timing: null,
      }),
    )!;
    const med = await medication("Quinapril", { type: "scheduled", slots: [{ passId: pass.id }] });
    await logDose({ medicationId: med.id, status: "given", occurredAt: at("08:00") });
    ok(
      await medicationPassService.update(
        owner.ctx,
        pass.id,
        { timing: { type: "asNeeded" } },
        { changedAt: new Date(NOW).toISOString() },
      ),
    );

    const again = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: at("08:10"),
    });
    expect(again.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: "08:00", givenAt: at("08:00") }, LA);
    expect(warningsOf(again)).toEqual([warning]);
    // Saved against the slot it warns of.
    const saved = ok(await timelineEntryService.getById(owner.ctx, entryIdsOf(again)[0]!))!;
    expect(saved.details).toMatchObject({ passId: pass.id, scheduledFor: "08:00" });
  });

  it("a dose before yesterday isn't checked", async () => {
    const [givenAt] = slotMoments(3 * 24 * 60);
    const med = await medication("Sertraline", { type: "scheduled", slots: [{ time: clockOf(givenAt) }] });

    await logDose({ medicationId: med.id, status: "given", amount: "1 tablet", occurredAt: givenAt });
    const again = await logDose({
      medicationId: med.id,
      status: "given",
      amount: "2 tablets",
      occurredAt: givenAt,
    });
    expect(again.isError).toBeUndefined();
    expect(warningsOf(again)).toEqual([]);
  });
});

describe("log_dose on an interval: the instance it names", () => {
  let token = "";
  let owner: Awaited<ReturnType<typeof createUser>>;
  let groupId = "";

  beforeAll(async () => {
    owner = await createUser("owner");
    await enablePasswordSignIn(owner.user.id);
    const { group } = await createGroup(owner);
    groupId = group.id;
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: groupId } },
        data: { connectorsEnabled: true },
      }),
    );
    token = (await connectAssistant({ email: owner.user.email, groupId })).tokens.access_token;
  });

  const log = (args: Record<string, unknown>) => callTool(handler, token, "log_dose", args);
  const detailsOf = async (answer: Answer) =>
    ok(await timelineEntryService.getById(owner.ctx, entryIdsOf(answer)[0]!))!.details as Record<
      string,
      unknown
    >;
  const intervalMed = (name: string, schedule: Record<string, unknown>) =>
    added(owner.ctx, { groupId, name, schedule });

  it("every 4 hours: a second dose names the given instance and warns it was given", async () => {
    // An instance 25 minutes ago: the rule started a whole number of rounds before it.
    const givenAt = minutesAgo(25);
    const med = await intervalMed("Oxycodone", {
      type: "interval",
      everyMinutes: 240,
      from: "due",
      startsAt: new Date(msOf(givenAt) - 7 * 24 * 60 * 60_000).toISOString(),
    });

    const first = await log({
      medicationId: med.id,
      status: "given",
      amount: "1 tablet",
      occurredAt: givenAt,
    });
    expect(warningsOf(first)).toEqual([]);
    expect(await detailsOf(first)).toMatchObject({ passId: null, scheduledFor: clockOf(givenAt) });

    const second = await log({ medicationId: med.id, status: "given", amount: "2 tablets" });
    expect(second.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(givenAt), givenAt }, LA);
    expect(warningsOf(second)).toEqual([warning]);
    expect(await detailsOf(second)).toMatchObject({ passId: null, scheduledFor: clockOf(givenAt) });
  });

  it("in an every-4-hours Med time: a second dose names the Med time and its given instance", async () => {
    const givenAt = minutesAgo(25);
    const pass = ok(
      await medicationPassService.create(owner.ctx, {
        groupId,
        name: "Comfort",
        time: clockOf(givenAt),
        timing: {
          type: "interval",
          everyMinutes: 240,
          from: "due",
          startsAt: new Date(msOf(givenAt) - 7 * 24 * 60 * 60_000).toISOString(),
        },
      }),
    )!;
    const med = await intervalMed("Morphine", { type: "scheduled", slots: [{ passId: pass.id }] });

    const first = await log({ medicationId: med.id, status: "given", amount: "5 mg", occurredAt: givenAt });
    expect(warningsOf(first)).toEqual([]);
    expect(await detailsOf(first)).toMatchObject({ passId: pass.id, scheduledFor: clockOf(givenAt) });

    const second = await log({ medicationId: med.id, status: "given", amount: "10 mg" });
    expect(second.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(givenAt), givenAt }, LA);
    expect(warningsOf(second)).toEqual([warning]);
    expect(await detailsOf(second)).toMatchObject({ passId: pass.id, scheduledFor: clockOf(givenAt) });
  });
});

describe("give_pass on an as-needed Med time: its round's warnings", () => {
  let token = "";
  let owner: Awaited<ReturnType<typeof createUser>>;
  let groupId = "";

  beforeAll(async () => {
    owner = await createUser("owner");
    await enablePasswordSignIn(owner.user.id);
    const { group } = await createGroup(owner);
    groupId = group.id;
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: groupId } },
        data: { connectorsEnabled: true },
      }),
    );
    token = (await connectAssistant({ email: owner.user.email, groupId })).tokens.access_token;
  });

  const give = (args: Record<string, unknown>) => callTool(handler, token, "give_pass", args);
  const log = (args: Record<string, unknown>) => callTool(handler, token, "log_dose", args);
  /** A Med time with one medication in it, started days ago. */
  const medTime = async (name: string, timing: Record<string, unknown> | null, time = "08:00") => {
    const pass = ok(await medicationPassService.create(owner.ctx, { groupId, name, time, timing } as never))!;
    const med = await added(owner.ctx, {
      groupId,
      name: `${name} med`,
      schedule: { type: "scheduled", slots: [{ passId: pass.id }] },
    });
    return { pass, med };
  };

  it("a round over the maximum in 24 hours is given with the over-maximum warning", async () => {
    const { pass } = await medTime("Comfort", { type: "asNeeded", maxPerDay: 1 });

    // Midnight between them or not, both are within 24 hours.
    const now = minutesAgo(0);
    const first = await give({ passId: pass.id, occurredAt: minutesAgo(5) });
    expect(first.isError).toBeUndefined();
    expect(warningsOf(first)).toEqual([]);

    const second = await give({ passId: pass.id, occurredAt: now });
    expect(second.isError).toBeUndefined();
    const warning = `Comfort med: ${doseWarningText({ type: "overMax", count: 1, max: 1 }, LA)}`;
    expect(warningsOf(second)).toEqual([warning]);
    expect(textOf(second).split("\n").slice(0, 2)).toEqual([expect.stringMatching(/^Logged: /), warning]);
    // Given all the same: a round of its own.
    expect(entryIdsOf(second)).toHaveLength(1);
    expect(entryIdsOf(second)).not.toEqual(entryIdsOf(first));
  });

  it("a round before the least gap is given with the too-soon warning", async () => {
    const { pass } = await medTime("Pain", { type: "asNeeded", minMinutes: 240 });
    const givenAt = minutesAgo(60);

    const first = await give({ passId: pass.id, occurredAt: givenAt });
    expect(warningsOf(first)).toEqual([]);

    const second = await give({ passId: pass.id });
    expect(second.isError).toBeUndefined();
    const warning = `Pain med: ${doseWarningText({ type: "tooSoon", givenAt, minMinutes: 240 }, LA)}`;
    expect(warningsOf(second)).toEqual([warning]);
    expect(entryIdsOf(second)).toHaveLength(1);
  });

  it("a round within the limits, and a clock Med time, answer with no warning", async () => {
    const { pass } = await medTime("Nausea", { type: "asNeeded", maxPerDay: 3, minMinutes: 60 });
    await give({ passId: pass.id, occurredAt: minutesAgo(120) });
    const within = await give({ passId: pass.id });
    expect(within.isError).toBeUndefined();
    expect(warningsOf(within)).toEqual([]);
    expect(textOf(within).split("\n")).toHaveLength(3);

    const clock = await medTime("Noon", null, clockOf(minutesAgo(0)));
    const given = await give({ passId: clock.pass.id });
    expect(given.isError).toBeUndefined();
    expect(entryIdsOf(given)).toHaveLength(1);
    expect(warningsOf(given)).toEqual([]);
  });

  it("log_dose for a medication in an as-needed Med time warns too soon", async () => {
    const { med } = await medTime("Breakthrough", { type: "asNeeded", minMinutes: 240 });
    const givenAt = minutesAgo(60);

    const first = await log({ medicationId: med.id, status: "given", occurredAt: givenAt });
    expect(warningsOf(first)).toEqual([]);

    const second = await log({ medicationId: med.id, status: "given", amount: "1 tablet" });
    expect(second.isError).toBeUndefined();
    const warning = doseWarningText({ type: "tooSoon", givenAt, minMinutes: 240 }, LA);
    expect(warningsOf(second)).toEqual([warning]);
    expect(entryIdsOf(second)).toHaveLength(1);
    expect(entryIdsOf(second)).not.toEqual(entryIdsOf(first));
  });
});
