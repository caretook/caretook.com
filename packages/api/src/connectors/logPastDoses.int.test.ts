import type { AuthUser } from "@caretook/data";

import {
  assistantActionService,
  careGroupService,
  getDb,
  isError,
  medicationPassService,
  medicationService,
  SYSTEM_USER,
  timelineEntryModel,
  timelineEntryService,
} from "@caretook/data";
import { doseSlotIdFor, passRoundId, slotIdReach } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  toolRequest,
} from "./testing";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";

// log_past_doses through /mcp with real tokens: a fictional week of the
// paper sheet, seeded through the services. The clock is pinned to noon
// yesterday (Los Angeles, the recipient's zone), so "today" has a slot due
// earlier and one later, and every write is in the real past. Medications
// were added 20 days before it (their row and "started" entry), so every
// day read has its slots. All data is fictional.

const LA = "America/Los_Angeles";
const CLIENT = "Test Claude";
const TODAY = addDays(dayInZone(new Date(), LA), -1);
const CLOCK = zonedInstant(TODAY, "12:00", LA);
const day = (n: number) => addDays(TODAY, n);
const at = (d: string, time: string) => zonedInstant(d, time, LA).toISOString();

const handler = mcpHandler({ now: () => CLOCK });

type Mark = { medicationId: string; day: string; time: string; status: string; note?: string };
type Result = {
  outcome: string;
  mark: Mark;
  entryId: string | null;
  recorded?: { status: string; loggedBy: string | null };
};
type Structured = { results: Result[]; added: number; via: string; url: string };

const world = async (clock = CLOCK) => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const viewer = await createUser("viewer");
  for (const who of [owner, caretaker, viewer]) await enablePasswordSignIn(who.user.id);
  const { group, recipient } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
  ]);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const passes = ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
  const morning = passes.find((p) => p.name === "Morning")!;
  const evening = passes.find((p) => p.name === "Evening")!;
  const added = new Date(clock.getTime() - 20 * 24 * 60 * 60_000).toISOString();
  const addMedication = async (fields: Record<string, unknown>) => {
    const medication = ok(
      await medicationService.create(owner.ctx, { groupId: group.id, ...fields } as never, {
        changedAt: added,
      }),
    )!;
    // The row's own time too: the due-dose core gives no slots before the day it was added.
    await getDb().$client.query(`UPDATE medication SET created_at = $1 WHERE id = $2`, [
      added,
      medication.id,
    ]);
    return medication;
  };
  const metformin = await addMedication({
    name: "Metformin",
    strength: "500 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ passId: morning.id }, { passId: evening.id }] },
  });
  const lisinopril = await addMedication({
    name: "Lisinopril",
    strength: "10 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ passId: morning.id, amount: "2 tablets" }] },
  });
  const vitamin = await addMedication({
    name: "Vitamin D",
    dose: "1 capsule",
    schedule: { type: "scheduled", slots: [{ time: "13:00" }] },
  });
  /** A dose logged in the app. */
  const logged = async (
    who: { ctx: { authUser: AuthUser } },
    occurredAt: string,
    details: Record<string, unknown>,
  ) =>
    ok(
      await timelineEntryService.create(who.ctx, {
        groupId: group.id,
        recipientId: recipient.id,
        kind: "dose",
        occurredAt,
        timeZone: LA,
        details,
      } as never),
    )!;
  const connect = async (who: typeof owner, scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: who.user.email, groupId: group.id, scope, clientName: CLIENT })).tokens
      .access_token;
  const doses = async () =>
    ok(
      await timelineEntryModel.list({
        authUser: SYSTEM_USER,
        filter: { groupId: { type: "eq", value: group.id }, kind: { type: "eq", value: "dose" } },
        paginate: { page: 1, limit: 500 },
      }),
    ).data;
  return {
    owner,
    caretaker,
    viewer,
    group,
    morning,
    evening,
    metformin,
    lisinopril,
    vitamin,
    addMedication,
    logged,
    connect,
    doses,
  };
};
type World = Awaited<ReturnType<typeof world>>;

/** The sheet: a mark per box, and what each comes to. */
const sheetOf = (w: World) => {
  const mark = (medicationId: string, d: string, time: string, status = "given", note?: string): Mark => ({
    medicationId,
    day: d,
    time,
    status,
    ...(note && { note }),
  });
  return [
    // Three days back: Morning's two, Evening's one, Vitamin D's own time.
    [mark(w.metformin.id, day(-3), "08:00"), "add"],
    [mark(w.lisinopril.id, day(-3), "08:00"), "add"],
    [mark(w.metformin.id, day(-3), "20:00", "skipped"), "add"],
    [mark(w.vitamin.id, day(-3), "13:00"), "add"],
    // Four days back, with the sheet's note.
    [mark(w.lisinopril.id, day(-4), "08:00", "refused", "Said it tasted bad"), "add"],
    // Two days back: Morning's Metformin given in the app, Lisinopril joins its round; Evening's given, the sheet says refused.
    [mark(w.metformin.id, day(-2), "08:00"), "alreadyLogged"],
    [mark(w.lisinopril.id, day(-2), "08:00"), "add"],
    [mark(w.metformin.id, day(-2), "20:00", "refused"), "conflict"],
    // Today: Morning has passed, Evening is still ahead.
    [mark(w.metformin.id, day(0), "08:00"), "add"],
    [mark(w.metformin.id, day(0), "20:00"), "notYet"],
    // Vitamin D isn't taken at 08:00; fifteen days back is past the reach.
    [mark(w.vitamin.id, day(-3), "08:00"), "noSlot"],
    [mark(w.metformin.id, day(-15), "08:00"), "tooOld"],
  ] as const;
};

/** The app's doses two days back: Morning's Metformin (in a round) by the caretaker, Evening's by the owner. */
const seedApp = async (w: World) => {
  const round = crypto.randomUUID();
  const morning = await w.logged(w.caretaker, at(day(-2), "08:10"), {
    medicationId: w.metformin.id,
    status: "given",
    amount: "1 tablet",
    scheduledFor: "08:00",
    passId: w.morning.id,
    passLogId: round,
  });
  const evening = await w.logged(w.owner, at(day(-2), "20:05"), {
    medicationId: w.metformin.id,
    status: "given",
    scheduledFor: "20:00",
    passId: w.evening.id,
  });
  return { round, morning, evening };
};

describe("log_past_doses", { timeout: 60_000 }, () => {
  it("adds a sheet's open slots at their times in their rounds, and reports every other mark", async () => {
    const w = await world();
    const app = await seedApp(w);
    const token = await w.connect(w.caretaker);
    const sheet = sheetOf(w);
    const result = await callTool(handler, token, "log_past_doses", { marks: sheet.map(([m]) => m) });
    expect(result.isError).toBeUndefined();
    const out = result.structuredContent as unknown as Structured;
    expect(out.results.map((r) => r.outcome)).toEqual(sheet.map(([, o]) => o));
    expect(out.results.map((r) => r.mark)).toEqual(sheet.map(([m]) => m));
    expect(out.added).toBe(7);
    expect(out.via).toBe(CLIENT);

    // Each add a dose at its slot's moment, with the slot's amount, via the client.
    const byId = new Map((await w.doses()).map((d) => [d.id, d]));
    const dose = (i: number) => byId.get(out.results[i]!.entryId!)!;
    expect(dose(0)).toMatchObject({
      via: CLIENT,
      createdBy: w.caretaker.user.id,
      details: {
        medicationId: w.metformin.id,
        status: "given",
        amount: "1 tablet",
        scheduledFor: "08:00",
        passId: w.morning.id,
      },
    });
    expect(new Date(dose(0).occurredAt).toISOString()).toBe(at(day(-3), "08:00"));
    expect(dose(1).details).toMatchObject({ medicationId: w.lisinopril.id, amount: "2 tablets" });
    expect(dose(2).details).toMatchObject({ status: "skipped", passId: w.evening.id, scheduledFor: "20:00" });
    expect(new Date(dose(2).occurredAt).toISOString()).toBe(at(day(-3), "20:00"));
    expect(dose(4).details).toMatchObject({ status: "refused", note: "Said it tasted bad" });
    // One round per med time and day; a medication's own time has none; a started round is joined.
    const roundOf = (i: number) => (dose(i).details as { passLogId?: string | null }).passLogId ?? null;
    expect(roundOf(0)).toBe(passRoundId(`pass:${w.morning.id}`, day(-3)));
    expect(roundOf(1)).toBe(roundOf(0));
    expect(roundOf(2)).toBe(passRoundId(`pass:${w.evening.id}`, day(-3)));
    expect(roundOf(3)).toBeNull();
    expect(dose(3).details).toMatchObject({
      medicationId: w.vitamin.id,
      scheduledFor: "13:00",
      amount: "1 capsule",
    });
    expect(roundOf(6)).toBe(app.round);

    // The app's doses: reported with their ids, the conflict left as it was.
    expect(out.results[5]).toMatchObject({ entryId: app.morning.id });
    expect(out.results[7]).toMatchObject({
      entryId: app.evening.id,
      recorded: { status: "given", loggedBy: "owner" },
    });
    expect(byId.get(app.evening.id)!.details).toMatchObject({ status: "given" });
    for (const i of [9, 10, 11]) expect(out.results[i]!.entryId).toBeNull();

    const text = result.content[0]!.text;
    expect(text).toContain("Added 7 doses, 1 already logged, 1 to check, 3 not logged.");
    expect(text).toMatch(
      /Evening, Metformin 500 mg: the sheet says refused, the app says given \(logged by owner\)\. Ask the member; it can be changed in the app\./,
    );
    expect(text).toContain("Evening, Metformin 500 mg: not logged, that dose's time hasn't come yet.");
    expect(text).toContain("08:00, Metformin 500 mg: not logged, more than 14 days back");
    expect(text).toContain("08:00, Vitamin D: not logged, no scheduled dose");
    expect(text).toContain(`/app/groups/${w.group.id}/timeline`);
    expect(text).toContain(`Shown as "via ${CLIENT}".`);

    // past_doses then shows the added slots in their marks' states.
    const record = await callTool(handler, token, "past_doses", { from: day(-4), days: 5 });
    type Slot = { medicationId: string; time: string; state: string; dose: { entryId: string } | null };
    const days = (record.structuredContent as { days: { day: string; rounds: { slots: Slot[] }[] }[] }).days;
    const stateOf = (m: Mark) =>
      days
        .find((d) => d.day === m.day)!
        .rounds.flatMap((r) => r.slots)
        .find((s) => s.medicationId === m.medicationId && s.time === m.time)!;
    for (const [i, [m, o]] of sheet.entries())
      if (o === "add") {
        expect(stateOf(m).state, `${m.day} ${m.time}`).toBe(m.status);
        expect(stateOf(m).dose!.entryId).toBe(out.results[i]!.entryId);
      }

    // The same sheet again adds nothing.
    const again = await callTool(handler, token, "log_past_doses", { marks: sheet.map(([m]) => m) });
    const twice = again.structuredContent as unknown as Structured;
    expect(twice.added).toBe(0);
    expect(twice.results.map((r) => r.outcome)).toEqual(
      sheet.map(([, o]) => (o === "add" ? "alreadyLogged" : o)),
    );
    expect(again.content[0]!.text).toMatch(/^Nothing added, 8 already logged, 1 to check, 3 not logged\./);
    expect(again.content[0]!.text).not.toContain("Shown as");
    expect((await w.doses()).length).toBe(byId.size);
  });

  it("logs a past interval dose at its instance's moment with its slot id, and past_doses shows it given", async () => {
    const w = await world();
    const token = await w.connect(w.caretaker);
    // Every 6 hours from the due time: 03:00, 09:00, 15:00 and 21:00.
    const schedule = {
      type: "interval",
      everyMinutes: 360,
      from: "due",
      startsAt: at(day(-19), "03:00"),
    } as const;
    const oxycodone = await w.addMedication({ name: "Oxycodone", dose: "5 mg", schedule });
    const marks = [
      { medicationId: oxycodone.id, day: day(-3), time: "09:00", status: "given" },
      { medicationId: oxycodone.id, day: day(-3), time: "10:00", status: "given" },
    ];
    const result = await callTool(handler, token, "log_past_doses", { marks });
    expect(result.isError).toBeUndefined();
    const out = result.structuredContent as unknown as Structured;
    expect(out.results.map((r) => r.outcome)).toEqual(["add", "noSlot"]);

    const [logged] = await w.doses();
    expect(logged!.id).toBe(out.results[0]!.entryId);
    expect(new Date(logged!.occurredAt).toISOString()).toBe(at(day(-3), "09:00"));
    expect(logged!.details).toMatchObject({
      medicationId: oxycodone.id,
      status: "given",
      scheduledFor: "09:00",
    });
    // The id log_dose and the device give that dose: keyed by the instance's moment.
    expect(logged!.id).toBe(
      doseSlotIdFor(
        {
          medicationId: oxycodone.id,
          status: "given",
          occurredAt: at(day(-3), "09:05"),
          scheduledFor: "09:00",
        },
        { timeZone: LA, ...slotIdReach(schedule) },
      ),
    );

    const record = await callTool(handler, token, "past_doses", { from: day(-3), days: 1 });
    type Slot = { medicationId: string; time: string; state: string; dose: { entryId: string } | null };
    const [shown] = (record.structuredContent as { days: { rounds: { slots: Slot[] }[] }[] }).days;
    const own = shown!.rounds.flatMap((r) => r.slots).filter((s) => s.medicationId === oxycodone.id);
    expect(own.map((s) => `${s.time} ${s.state}`)).toEqual([
      "03:00 missed",
      "09:00 given",
      "15:00 missed",
      "21:00 missed",
    ]);
    expect(own[1]!.dose!.entryId).toBe(logged!.id);
  });

  it("adds each dose once when two identical sheets arrive at once", async () => {
    const w = await world();
    const token = await w.connect(w.caretaker);
    const marks = sheetOf(w)
      .filter(([, o]) => o === "add")
      .map(([m]) => m);
    const [a, b] = await Promise.all([
      callTool(handler, token, "log_past_doses", { marks }),
      callTool(handler, token, "log_past_doses", { marks }),
    ]);
    const added = [a, b].map((r) => (r.structuredContent as unknown as Structured).added);
    expect(added.sort()).toEqual([0, marks.length]);
    expect((await w.doses()).length).toBe(marks.length);
  });

  describe.each(["due", "given"] as const)("an interval med time, from %s", (from) => {
    /** Comfort, every 4 hours from 10:00 three days back, with two medications in it. */
    const comfortWorld = async () => {
      const w = await world();
      const pass = ok(
        await medicationPassService.create(w.owner.ctx, {
          groupId: w.group.id,
          name: "Comfort",
          time: "10:00",
          timing: { type: "interval", everyMinutes: 240, from, startsAt: at(day(-3), "10:00") },
        }),
      )!;
      const schedule = { type: "scheduled", slots: [{ passId: pass.id }] };
      const morphine = await w.addMedication({ name: "Morphine", dose: "5 mg", schedule });
      const lorazepam = await w.addMedication({ name: "Lorazepam", dose: "1 mg", schedule });
      const roundId = (time: string) => passRoundId(`pass:${pass.id}@${at(day(-3), time)}`, day(-3));
      /** Morphine given in the app, in no round unless one is named. */
      const given = (time: string, passLogId?: string) =>
        w.logged(w.owner, at(day(-3), time), {
          medicationId: morphine.id,
          status: "given",
          scheduledFor: time,
          passId: pass.id,
          ...(passLogId && { passLogId }),
        });
      const mark = (time: string, status = "given"): Mark => ({
        medicationId: lorazepam.id,
        day: day(-3),
        time,
        status,
      });
      const token = await w.connect(w.caretaker);
      const sheet = async (marks: Mark[]) =>
        (await callTool(handler, token, "log_past_doses", { marks }))
          .structuredContent as unknown as Structured;
      const givePass = (d: string, time: string) =>
        callTool(handler, token, "give_pass", { passId: pass.id, occurredAt: at(d, time) });
      const detailsOf = async (id: string | null) => (await w.doses()).find((d) => d.id === id)?.details;
      return { ...w, pass, lorazepam, roundId, given, mark, sheet, givePass, detailsOf };
    };

    it("keeps two rounds of a day apart, each by its own moment", async () => {
      const w = await comfortWorld();
      await w.given("10:00");
      await w.given("14:00");
      const out = await w.sheet([w.mark("10:00"), w.mark("14:00")]);
      expect(out.results.map((r) => r.outcome)).toEqual(["add", "add"]);
      for (const [i, time] of ["10:00", "14:00"].entries())
        expect(await w.detailsOf(out.results[i]!.entryId)).toMatchObject({
          passId: w.pass.id,
          scheduledFor: time,
          passLogId: w.roundId(time),
        });
    });

    it("joins the round already started at a mark's moment, and no other", async () => {
      const w = await comfortWorld();
      const started = crypto.randomUUID();
      await w.given("10:00", started);
      await w.given("14:00");
      const out = await w.sheet([w.mark("14:00"), w.mark("10:00")]);
      expect(out.results.map((r) => r.outcome)).toEqual(["add", "add"]);
      expect(await w.detailsOf(out.results[0]!.entryId)).toMatchObject({ passLogId: w.roundId("14:00") });
      expect(await w.detailsOf(out.results[1]!.entryId)).toMatchObject({ passLogId: started });
    });

    it("two sheets at once, given and refused for a later round: one dose, the other a conflict", async () => {
      const w = await comfortWorld();
      await w.given("10:00");
      await w.given("14:00");
      const outs = (
        await Promise.all(["given", "refused"].map((status) => w.sheet([w.mark("14:00", status)])))
      ).map((o) => o.results[0]!);
      const added = outs.find((o) => o.outcome === "add")!;
      expect(outs.find((o) => o !== added)).toMatchObject({ outcome: "conflict", entryId: added.entryId });
      // Morphine's two, and the one added.
      expect(await w.doses()).toHaveLength(3);
    });

    it("give_pass gives the round due now, not an earlier one", async () => {
      const w = await comfortWorld();
      await w.given("10:00");
      const result = await w.givePass(day(-3), "14:05");
      expect(result.isError).toBeUndefined();
      const ids = (result.structuredContent as { entryIds: string[] }).entryIds;
      expect(ids).toHaveLength(2);
      for (const id of ids)
        expect(await w.detailsOf(id)).toMatchObject({ scheduledFor: "14:00", passLogId: w.roundId("14:00") });
    });

    it("give_pass just after a round is given on time refuses, writing nothing", async () => {
      const w = await comfortWorld();
      expect((await w.givePass(day(-3), "10:00")).isError).toBeUndefined();
      expect(await w.doses()).toHaveLength(2);
      const again = await w.givePass(day(-3), "10:05");
      expect(again.isError).toBe(true);
      expect(again.structuredContent).toMatchObject({
        error: {
          code: "assistantActionService:nothingLeft",
          message: "Nothing in Comfort can be given at that time.",
        },
      });
      expect(await w.doses()).toHaveLength(2);
    });

    it("give_pass before any round says nothing is left, not that it has no medications", async () => {
      const w = await comfortWorld();
      const result = await w.givePass(day(-6), "12:00");
      expect(result.structuredContent).toMatchObject({
        error: { code: "assistantActionService:nothingLeft" },
      });
      expect(await w.doses()).toEqual([]);
    });
  });

  describe("an interval med time's round answered late (from given)", () => {
    /** Comfort, every 4 hours from 10:00 three days back, and a sheet's marks for that round. */
    const comfortWorld = async () => {
      const w = await world();
      const pass = ok(
        await medicationPassService.create(w.owner.ctx, {
          groupId: w.group.id,
          name: "Comfort",
          time: "10:00",
          timing: { type: "interval", everyMinutes: 240, from: "given", startsAt: at(day(-3), "10:00") },
        }),
      )!;
      const schedule = { type: "scheduled", slots: [{ passId: pass.id }] } as const;
      const b = await w.addMedication({ name: "Morphine", dose: "5 mg", schedule });
      const addA = (into: Record<string, unknown> = schedule) =>
        w.addMedication({ name: "Lorazepam", dose: "1 mg", schedule: into });
      const changeA = async (id: string, time: string, into: object) =>
        ok(
          await medicationService.update(w.owner.ctx, id, { schedule: into } as never, {
            changedAt: at(day(-3), time),
          }),
        );
      const given = (time: string) =>
        w.logged(w.owner, at(day(-3), time), {
          medicationId: b.id,
          status: "given",
          scheduledFor: "10:00",
          passId: pass.id,
        });
      const mark = (medicationId: string, time = "10:00"): Mark => ({
        medicationId,
        day: day(-3),
        time,
        status: "given",
      });
      const token = await w.connect(w.caretaker);
      const sheet = async (marks: Mark[]) => {
        const result = await callTool(handler, token, "log_past_doses", { marks });
        const out = result.structuredContent as unknown as Structured;
        return { text: textOf(result), outcomes: out.results.map((r) => r.outcome), results: out.results };
      };
      /** When each dose of a medication was given. */
      const givenAt = async (medicationId: string) =>
        (await w.doses())
          .filter((d) => (d.details as { medicationId: string }).medicationId === medicationId)
          .map((d) => new Date(d.occurredAt).toISOString());
      /** Comfort's rounds that day, as past_doses lists them. */
      const times = async () => {
        const read = await callTool(handler, token, "past_doses", { from: day(-3), days: 1 });
        type Round = { time: string; slots: { medicationId: string }[] };
        const { days } = read.structuredContent as { days: { rounds: Round[] }[] };
        return days[0]!.rounds.filter((r) => r.slots.some((s) => s.medicationId === b.id)).map((r) => r.time);
      };
      return { ...w, pass, schedule, b, addA, changeA, given, mark, sheet, givenAt, times };
    };
    const NONE = { type: "asNeeded" };

    it("is written at that answer, the next round unmoved; one never on an interval at its slot's moment", async () => {
      const w = await comfortWorld();
      const a = await w.addA();
      await w.given("10:20");
      expect(await w.times()).toEqual(["10:00", "14:20"]);
      const marks = [w.mark(a.id), w.mark(w.b.id), w.mark(w.vitamin.id, "13:00")];
      const out = await w.sheet(marks);
      expect(out.outcomes).toEqual(["add", "alreadyLogged", "add"]);
      expect(await w.givenAt(a.id)).toEqual([at(day(-3), "10:20")]);
      expect(await w.givenAt(w.vitamin.id)).toEqual([at(day(-3), "13:00")]);
      // The id, the time named and the round are still the slot's.
      const written = (await w.doses()).find((d) => d.id === out.results[0]!.entryId)!;
      const moment = at(day(-3), "10:00");
      expect(written.details).toMatchObject({
        scheduledFor: "10:00",
        passLogId: passRoundId(`pass:${w.pass.id}@${moment}`, day(-3)),
      });
      const timing = { type: "interval", everyMinutes: 240, from: "given", startsAt: moment } as const;
      expect(written.id).toBe(
        doseSlotIdFor(
          {
            medicationId: a.id,
            status: "given",
            occurredAt: moment,
            slotAt: moment,
            passId: w.pass.id,
            scheduledFor: "10:00",
          },
          { timeZone: LA, passTime: "10:00", ...slotIdReach({ ...timing, passId: w.pass.id }) },
        ),
      );
      expect(await w.times()).toEqual(["10:00", "14:20"]);
      expect((await w.sheet(marks)).outcomes).toEqual(["alreadyLogged", "alreadyLogged", "alreadyLogged"]);
      expect(await w.givenAt(a.id)).toHaveLength(1);
    });

    it("takes one that joined while it was open, at the answer after", async () => {
      const w = await comfortWorld();
      const a = await w.addA(NONE);
      await w.changeA(a.id, "11:00", w.schedule);
      await w.given("12:30");
      expect((await w.sheet([w.mark(a.id)])).outcomes).toEqual(["add"]);
      expect(await w.givenAt(a.id)).toEqual([at(day(-3), "12:30")]);
      expect((await w.sheet([w.mark(a.id)])).outcomes).toEqual(["alreadyLogged"]);
      expect(await w.givenAt(a.id)).toHaveLength(1);
      expect(await w.times()).toEqual(["10:00", "16:30"]);
    });

    it("writes nothing for one taken out before the answer, and says why, twice", async () => {
      const w = await comfortWorld();
      const a = await w.addA();
      await w.changeA(a.id, "10:10", NONE);
      await w.given("13:00");
      for (const _ of [1, 2]) {
        const out = await w.sheet([w.mark(a.id)]);
        expect(out.outcomes).toEqual(["cantPlace"]);
        expect(out.results[0]!.entryId).toBeNull();
        expect(out.text).toContain("Nothing added, 1 not logged.");
        expect(out.text).toMatch(
          /Comfort, Lorazepam.*: not logged, it can't be placed without moving or repeating another dose \(log it in the app\)\./,
        );
        expect(await w.givenAt(a.id)).toEqual([]);
      }
      expect(await w.times()).toEqual(["10:00", "17:00"]);
    });
  });

  describe("read on from the last answer before the range", () => {
    type Slot = { medicationId: string; time: string; at: string; state: string };
    // A week with no clock change, whenever this runs: 24 hours on is the same time the next day.
    const day = (n: number) => addDays("2026-09-15", n);
    const clock = zonedInstant(day(0), "12:00", LA);
    const handler = mcpHandler({ now: () => clock });
    /** A medication's doses, each logged in the app, and what both tools make of its days. */
    const readWorld = async () => {
      const w = await world(clock);
      const token = await w.connect(w.caretaker);
      const add = (schedule: object) => w.addMedication({ name: "Methadone", dose: "5 mg", schedule });
      const addToPass = async (timing: { everyMinutes: number; from: string; startsAt: string }) => {
        const pass = ok(
          await medicationPassService.create(w.owner.ctx, {
            groupId: w.group.id,
            name: "Comfort",
            time: "10:00",
            timing: { type: "interval", ...timing } as never,
          }),
        )!;
        return { ...(await add({ type: "scheduled", slots: [{ passId: pass.id }] })), passId: pass.id };
      };
      const given = (medication: { id: string; passId?: string }, d: string, time: string) =>
        w.logged(w.owner, at(d, time), {
          medicationId: medication.id,
          status: "given",
          ...(medication.passId && { passId: medication.passId }),
        });
      /** Each of its slots `past_doses` lists from that day through today. */
      const listed = async (medicationId: string, from: string) => {
        const read = await callTool(handler, token, "past_doses", { from, days: 14 });
        const { days } = read.structuredContent as {
          days: { day: string; rounds: { slots: Slot[] }[] }[];
        };
        return days.flatMap((d) =>
          d.rounds
            .flatMap((r) => r.slots)
            .filter((s) => s.medicationId === medicationId)
            .map((s) => ({ ...s, day: d.day })),
        );
      };
      const outcomes = async (marks: Mark[]) => {
        const result = await callTool(handler, token, "log_past_doses", { marks });
        return (result.structuredContent as unknown as Structured).results.map((r) => r.outcome);
      };
      const mark = (medicationId: string, d: string, time: string): Mark => ({
        medicationId,
        day: d,
        time,
        status: "given",
      });
      /** Each slot listed, as "day time state", then what a sheet naming it comes to. */
      const both = async (medicationId: string, from: string) => {
        const slots = await listed(medicationId, from);
        const marks = slots.map((s) => mark(medicationId, s.day, s.time));
        return {
          slots: slots.map((s) => `${s.day} ${s.time} ${s.state}`),
          outcomes: marks.length ? await outcomes(marks) : [],
        };
      };
      return { ...w, add, addToPass, given, outcomes, mark, both };
    };

    const DAILY = { everyMinutes: 24 * 60, from: "given" };

    describe.each(["its own interval", "an interval med time"] as const)("%s", (kind) => {
      const medicationOf = (w: Awaited<ReturnType<typeof readWorld>>, startsAt: string) =>
        kind === "its own interval"
          ? w.add({ type: "interval", ...DAILY, startsAt })
          : w.addToPass({ ...DAILY, startsAt });

      it("an extra dose the day before the range answers nothing, in both tools", async () => {
        const w = await readWorld();
        const med = await medicationOf(w, at(day(-5), "23:59"));
        await w.given(med, day(-5), "23:59");
        // Given again: the next is due at 23:59.
        await w.given(med, day(-4), "00:30");
        expect((await w.both(med.id, day(-3))).slots).toEqual([]);
        expect(await w.outcomes([w.mark(med.id, day(-3), "00:30")])).toEqual(["noSlot"]);

        // That one answered, the day's own is listed, and a sheet naming it finds it.
        await w.given(med, day(-4), "23:59");
        const read = await w.both(med.id, day(-3));
        expect(read.slots).toEqual([`${day(-3)} 23:59 overdue`]);
        expect(read.outcomes).toEqual(["add"]);
        const then = await w.both(med.id, day(-3));
        expect(then.slots).toEqual([`${day(-3)} 23:59 given`, `${day(-2)} 23:59 overdue`]);
        expect(then.outcomes).toEqual(["alreadyLogged", "add"]);
        expect((await w.both(med.id, day(-1))).slots).toEqual([`${day(-1)} 23:59 overdue`]);
      });

      it("adds today's dose after an extra one yesterday, as Today reads it too", async () => {
        const w = await readWorld();
        const med = await medicationOf(w, at(day(-2), "10:00"));
        await w.given(med, day(-2), "10:00");
        // Too early for 10:00's, so an extra; 09:00's answers it.
        await w.given(med, day(-1), "07:30");
        await w.given(med, day(-1), "09:00");
        const read = await w.both(med.id, day(0));
        expect(read.slots).toEqual([`${day(0)} 09:00 overdue`]);
        expect(read.outcomes).toEqual(["add"]);
        expect((await w.both(med.id, day(0))).outcomes).toEqual(["alreadyLogged"]);
      });
    });

    it("leaves a from-due medication's record, and a clock one's, as they were", async () => {
      const w = await readWorld();
      const due = await w.add({
        type: "interval",
        ...DAILY,
        from: "due",
        startsAt: at(day(-10), "23:59"),
      });
      for (const med of [due, w.lisinopril]) {
        await w.given(med, day(-5), "23:59");
        await w.given(med, day(-4), "00:30");
      }
      expect(await w.both(due.id, day(-3))).toEqual({
        slots: [
          `${day(-3)} 23:59 missed`,
          `${day(-2)} 23:59 missed`,
          `${day(-1)} 23:59 overdue`,
          `${day(0)} 23:59 upcoming`,
        ],
        outcomes: ["add", "add", "add", "notYet"],
      });
      expect(await w.both(w.lisinopril.id, day(-3))).toEqual({
        slots: [
          `${day(-3)} 08:00 missed`,
          `${day(-2)} 08:00 missed`,
          `${day(-1)} 08:00 missed`,
          `${day(0)} 08:00 overdue`,
        ],
        outcomes: ["add", "add", "add", "add"],
      });
    });
  });

  it("give_pass keeps a clock med time's round and dose ids, and its words", async () => {
    const w = await world();
    const token = await w.connect(w.caretaker);
    const occurredAt = at(day(-3), "08:05");
    const give = () => callTool(handler, token, "give_pass", { passId: w.morning.id, occurredAt });
    expect((await give()).isError).toBeUndefined();
    const doses = await w.doses();
    expect(doses).toHaveLength(2);
    for (const dose of doses) {
      const { medicationId } = dose.details as { medicationId: string };
      expect(dose.details).toMatchObject({ passLogId: passRoundId(`pass:${w.morning.id}`, day(-3)) });
      expect(dose.id).toBe(
        doseSlotIdFor(
          { medicationId, status: "given", occurredAt, passId: w.morning.id, scheduledFor: "08:00" },
          { timeZone: LA, passTime: "08:00" },
        ),
      );
    }
    expect((await give()).structuredContent).toMatchObject({
      error: {
        code: "assistantActionService:nothingLeft",
        message: "Nothing is left to give in Morning today.",
      },
    });
  });

  // B-984: one slot answered two ways at once. Each pair must end as one of its two calls ran first.
  describe("one slot, two answers at once (B-984)", () => {
    const sheetMark = (w: World, status: string) => ({
      medicationId: w.metformin.id,
      day: day(-3),
      time: "08:00",
      status,
    });

    it("two sheets, given and refused: one dose, the other sheet told of the conflict", async () => {
      const w = await world();
      const token = await w.connect(w.caretaker);
      const results = await Promise.all(
        ["given", "refused"].map((status) =>
          callTool(handler, token, "log_past_doses", { marks: [sheetMark(w, status)] }),
        ),
      );
      const outs = results.map((r) => (r.structuredContent as unknown as Structured).results[0]!);
      const added = outs.find((o) => o.outcome === "add")!;
      const other = outs.find((o) => o !== added);
      // As a repeat today: the later sheet's mark is a conflict naming the dose there.
      expect(other).toMatchObject({ outcome: "conflict", entryId: added.entryId });
      const doses = await w.doses();
      expect(doses.map((d) => d.id)).toEqual([added.entryId]);
    });

    it("log_dose twice, given and refused: two doses, as one after the other gives", async () => {
      const w = await world();
      const token = await w.connect(w.caretaker);
      const occurredAt = at(day(-3), "08:00");
      const results = await Promise.all(
        ["given", "refused"].map((status) =>
          callTool(handler, token, "log_dose", { medicationId: w.metformin.id, status, occurredAt }),
        ),
      );
      for (const r of results) expect(textOf(r)).toMatch(/^Logged: /);
      const doses = await w.doses();
      expect(doses.map((d) => (d.details as { status: string }).status).sort()).toEqual(["given", "refused"]);
    });

    it("a sheet's refused against log_dose's given: as whichever ran first", async () => {
      const w = await world();
      const token = await w.connect(w.caretaker);
      const [sheet, logged] = await Promise.all([
        callTool(handler, token, "log_past_doses", { marks: [sheetMark(w, "refused")] }),
        callTool(handler, token, "log_dose", {
          medicationId: w.metformin.id,
          status: "given",
          occurredAt: at(day(-3), "08:00"),
        }),
      ]);
      expect(sheet.isError).toBeUndefined();
      expect(logged.isError).toBeUndefined();
      const mark = (sheet.structuredContent as unknown as Structured).results[0]!;
      const loggedId = (logged.structuredContent as { entryIds: string[] }).entryIds[0];
      const doses = await w.doses();
      if (mark.outcome === "conflict") {
        // log_dose first: the sheet reports its dose and adds none.
        expect(mark).toMatchObject({ entryId: loggedId, recorded: { status: "given" } });
        expect(doses.map((d) => d.id)).toEqual([loggedId]);
      } else {
        // The sheet first: log_dose's different answer is its own dose, as it is one after the other.
        expect(mark.outcome).toBe("add");
        expect(doses.map((d) => d.id).sort()).toEqual([mark.entryId, loggedId].sort());
      }
    });
  });

  it("refuses a sheet of 201 marks or one with a bad status whole, writing nothing", async () => {
    const w = await world();
    const token = await w.connect(w.caretaker);
    const good = { medicationId: w.metformin.id, day: day(-3), time: "08:00", status: "given" };
    const many = await callTool(handler, token, "log_past_doses", {
      marks: Array.from({ length: 201 }, () => good),
    });
    expect(many.isError).toBe(true);
    const bad = await callTool(handler, token, "log_past_doses", {
      marks: [good, { ...good, status: "missed" }],
    });
    expect(bad.isError).toBe(true);
    // The service refuses the same batch on its own.
    const direct = await assistantActionService.logPastDoses(
      w.caretaker.ctx,
      w.group.id,
      [good, { ...good, status: "missed" }],
      { via: CLIENT, now: CLOCK },
    );
    expect(direct).toMatchObject({ code: "assistantActionService:invalid" });
    expect(await w.doses()).toEqual([]);
  });

  it("isn't for a read grant, nor a viewer's", async () => {
    const w = await world();
    const marks = [{ medicationId: w.metformin.id, day: day(-3), time: "08:00", status: "given" }];
    for (const token of [await w.connect(w.caretaker, "read"), await w.connect(w.viewer, "read")]) {
      const res = await mcpPost(handler, token, toolRequest("log_past_doses", { marks }));
      expect(res.status).toBe(403);
    }
    // And the service refuses a viewer outright.
    const direct = await assistantActionService.logPastDoses(w.viewer.ctx, w.group.id, marks, {
      via: CLIENT,
      now: CLOCK,
    });
    expect(isError(direct)).toBe(true);
    expect(await w.doses()).toEqual([]);
  });
});
