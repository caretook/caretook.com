import {
  careGroupService,
  getDb,
  medicationPassService,
  medicationService,
  timelineEntryService,
} from "@caretook/data";
import { dayInZone, startOfDay } from "@caretook/data/domain";
import { doseWarningText } from "@caretook/data/schema";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// log_dose answers with the Dose sheet's warnings (doseWarnings in
// doseWarningText's words) on a given dose: its slot already given, an
// as-needed day at its maximum, a least gap not yet passed. A notice, not a refusal: the dose is logged.
// On an interval (an interval Med time's too) the dose names the instance it
// answers (`intervalSlotFor`), and is checked as that instance.
// Times are from now (a dose can't be ahead), slots from them in the group's
// zone, so they pass at any hour: a medication is added a week ago (`added`),
// so a slot just before midnight is on yesterday's schedule, and a round
// counted toward today's maximum is given since midnight. give_pass on an as-needed Med time warns as its round does (over the
// maximum, too soon). All data is fictional.

const LA = "America/Los_Angeles";
const handler = mcpHandler();
/** A whole minute this many minutes ago, as ISO. */
const minutesAgo = (minutes: number) => {
  const ms = Date.now() - minutes * 60_000;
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
    const givenAt = minutesAgo(25);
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

    const second = await logDose({ medicationId: med.id, status: "given", amount: "2 tablets" });
    expect(second.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(givenAt), givenAt }, LA);
    expect(warning).toMatch(/ dose was already given at /);
    expect(warningsOf(second)).toEqual([warning]);
    expect(textOf(second).split("\n").slice(0, 2)).toEqual([expect.stringMatching(/^Logged: /), warning]);
    // Logged all the same: a dose of its own.
    expect(entryIdsOf(second)).toHaveLength(1);
    expect(entryIdsOf(second)).not.toEqual(entryIdsOf(first));
  });

  it("an as-needed dose past the day's maximum is logged with the over-maximum warning", async () => {
    const med = await medication("Acetaminophen", { type: "asNeeded", maxPerDay: 2 });

    const first = await logDose({ medicationId: med.id, status: "given" });
    const second = await logDose({ medicationId: med.id, status: "given" });
    expect([warningsOf(first), warningsOf(second)]).toEqual([[], []]);

    const third = await logDose({ medicationId: med.id, status: "given" });
    expect(third.isError).toBeUndefined();
    const warning = doseWarningText({ type: "overMax", count: 2, max: 2 }, LA);
    expect(warningsOf(third)).toEqual([warning]);
    expect(textOf(third)).toContain(`\n${warning}\n`);
    expect(entryIdsOf(third)).toHaveLength(1);
  });

  it("a first dose, a repeat and a skipped dose answer as before", async () => {
    const med = await medication("Metoprolol", {
      type: "scheduled",
      slots: [{ time: clockOf(minutesAgo(0)) }],
    });

    const first = await logDose({ medicationId: med.id, status: "given" });
    expect(warningsOf(first)).toEqual([]);
    expect(textOf(first).split("\n")).toHaveLength(3);

    const repeat = await logDose({ medicationId: med.id, status: "given" });
    expect(textOf(repeat)).toMatch(/^Already logged, nothing added: /);
    expect(warningsOf(repeat)).toEqual([]);
    expect(textOf(repeat).split("\n")).toHaveLength(3);

    const skipped = await logDose({ medicationId: med.id, status: "skipped", note: "Asleep" });
    expect(warningsOf(skipped)).toEqual([]);
  });

  it("a dose more than 120 minutes from a given slot isn't that slot's: no warning", async () => {
    const givenAt = minutesAgo(235);
    const med = await medication("Amlodipine", {
      type: "scheduled",
      slots: [{ time: clockOf(minutesAgo(240)) }],
    });

    const first = await logDose({ medicationId: med.id, status: "given", occurredAt: givenAt });
    expect(warningsOf(first)).toEqual([]);
    const late = await logDose({ medicationId: med.id, status: "given", amount: "1 tablet" });
    expect(late.isError).toBeUndefined();
    expect(warningsOf(late)).toEqual([]);
  });

  it("a dose between two slots warns for the given slot it's recorded against", async () => {
    // Slots two hours apart ("08:00" and "10:00"); the dose at "08:30" is within both windows.
    const eight = minutesAgo(30);
    const ten = new Date(msOf(eight) + 120 * 60_000).toISOString();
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

    const between = await logDose({ medicationId: med.id, status: "given", amount: "2 tablets" });
    expect(between.isError).toBeUndefined();
    const warning = doseWarningText({ type: "alreadyGiven", time: clockOf(eight), givenAt: eight }, LA);
    expect(warningsOf(between)).toEqual([warning]);
    expect(entryIdsOf(between)).toHaveLength(1);
    expect(entryIdsOf(between)).not.toEqual(entryIdsOf(first));
  });

  it("a dose nearer an open slot than the given one answers it with no warning", async () => {
    // Slots "08:00" and "10:00"; the dose at "09:50" answers "10:00".
    const eight = minutesAgo(110);
    const ten = new Date(msOf(eight) + 120 * 60_000).toISOString();
    const med = await medication("Furosemide", {
      type: "scheduled",
      slots: [{ time: clockOf(eight) }, { time: clockOf(ten) }],
    });

    await logDose({ medicationId: med.id, status: "given", amount: "1 tablet", occurredAt: eight });
    const late = await logDose({ medicationId: med.id, status: "given", amount: "2 tablets" });
    expect(late.isError).toBeUndefined();
    expect(warningsOf(late)).toEqual([]);
    expect(textOf(late).split("\n")).toHaveLength(3);
  });

  it("a dose before yesterday isn't checked", async () => {
    const givenAt = minutesAgo(3 * 24 * 60);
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

  it("a round over the day's maximum is given with the over-maximum warning", async () => {
    const { pass } = await medTime("Comfort", { type: "asNeeded", maxPerDay: 1 });

    // Today in the group's zone, both: a round before midnight isn't today's.
    const midnight = startOfDay(dayInZone(new Date(minutesAgo(0)), LA), LA).toISOString();
    const first = await give({ passId: pass.id, occurredAt: [minutesAgo(5), midnight].sort().at(-1) });
    expect(first.isError).toBeUndefined();
    expect(warningsOf(first)).toEqual([]);

    const second = await give({ passId: pass.id });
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
