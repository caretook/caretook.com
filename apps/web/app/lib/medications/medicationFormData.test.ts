import type { DueDose, DueMedication, MedicationSchedule, PassLike } from "@caretook/data/schema";

import { dueDoses, medicationContentZSchema } from "@caretook/data/schema";
import { zonedInstant } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import {
  intervalAnchors,
  isFieldIssue,
  issuesForSlotRows,
  medicationFromForm,
  nextDoseDefault,
  passAmountField,
  passIntervalAnchors,
} from "./medicationFormData";

const form = (fields: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of fields) data.append(key, value);
  return data;
};

const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
const EVENING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1002";

/** The schema's issues as the form shows them (`issuesForSlotRows`, as the routes do). */
const issuesOf = (input: unknown) => {
  const parsed = medicationContentZSchema.safeParse(input);
  return parsed.success
    ? []
    : issuesForSlotRows(
        parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        [],
      );
};

describe("medicationFromForm", () => {
  it("reads ingredient lines in place of the strength, and the box's text once every saved line is removed", () => {
    const content = (fields: [string, string][]) =>
      medicationContentZSchema.parse(
        medicationFromForm(form([["name", "Daytime Cold"], ["scheduleType", "asNeeded"], ...fields])).input,
      ).ingredients;
    expect(
      content([
        ["ingredientName", "acetaminophen"],
        ["ingredientStrength", "325 mg"],
        ["ingredientName", ""],
        ["ingredientStrength", ""],
        ["ingredientName", "guaifenesin"],
        ["ingredientStrength", ""],
        ["ingredientsPer", "15 mL"],
      ]),
    ).toEqual({
      per: "15 mL",
      lines: [{ name: "acetaminophen", strength: "325 mg" }, { name: "guaifenesin" }],
    });
    // A name left as shown is saved as it was stored, line by line; a changed one as typed.
    expect(
      content([
        ...[
          ["Zinc", "zinc"],
          ["Zinc", "Zinc"],
          ["Copper", "iron"],
          ["Folate", ""],
        ].flatMap(([name, stored]): [string, string][] => [
          ["ingredientName", name!],
          ["ingredientStored", stored!],
          ["ingredientStrength", "2 mg"],
        ]),
        ["ingredientsPer", ""],
      ])?.lines.map((line) => line.name),
    ).toEqual(["zinc", "Zinc", "Copper", "Folate"]);
    expect(
      medicationFromForm(
        form([
          ["strength", "10 mg"],
          ["ingredientsPer", ""],
        ]),
      ).input,
    ).toMatchObject({
      ingredients: { lines: [{ strength: "10 mg" }] },
    });
    expect(
      content([
        ["strength", ""],
        ["ingredientsPer", ""],
      ]),
    ).toBeNull();
    // A form that never had lines says only the strength.
    expect(medicationFromForm(form([["strength", "10 mg"]])).input).not.toHaveProperty("ingredients");
  });

  it("reads a scheduled medication, dropping blank time rows", () => {
    const { input, slotRows, added } = medicationFromForm(
      form([
        ["name", "Sertraline"],
        ["strength", "50 mg"],
        ["form", "tablet"],
        ["dose", "1 tablet"],
        ["scheduleType", "scheduled"],
        ["time", "20:00"],
        ["time", ""],
        ["time", "08:00"],
        ["maxPerDay", "4"],
        ["startedOn", "2026-11-01"],
        ["prescriberId", "p1"],
        ["pharmacyId", ""],
        ["refillsLeft", "2"],
      ]),
    );
    expect(input).toMatchObject({
      name: "Sertraline",
      strength: "50 mg",
      form: "tablet",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ time: "20:00" }, { time: "08:00" }] },
      startedOn: "2026-11-01",
      prescriberId: "p1",
      pharmacyId: null,
      lastFilledOn: null,
      refillsLeft: 2,
    });
    expect(slotRows).toEqual([{ time: 0 }, { time: 2 }]);
    expect(added).toEqual({});
  });

  it("reads ticked passes with their amounts, then times with theirs", () => {
    const { input, slotRows } = medicationFromForm(
      form([
        ["scheduleType", "scheduled"],
        ["passId", EVENING],
        ["passId", MORNING],
        [passAmountField(MORNING), " 1000 mg "],
        [passAmountField(EVENING), ""],
        // An unticked pass's amount is ignored.
        [passAmountField("0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1003"), "3 mg"],
        ["time", ""],
        ["timeAmount", "ignored"],
        ["time", "14:00"],
        ["timeAmount", "2 tablets"],
        ["time", "21:00"],
        ["timeAmount", " "],
      ]),
    );
    expect(input.schedule).toEqual({
      type: "scheduled",
      slots: [
        { passId: EVENING },
        { passId: MORNING, amount: "1000 mg" },
        { time: "14:00", amount: "2 tablets" },
        { time: "21:00" },
      ],
    });
    expect(slotRows).toEqual([{ pass: EVENING }, { pass: MORNING }, { time: 1 }, { time: 2 }]);
    // The shared schema takes it as it is (stored passes first).
    expect(medicationContentZSchema.parse({ name: "A", schedule: input.schedule }).schedule).toEqual({
      type: "scheduled",
      slots: [
        { passId: MORNING, amount: "1000 mg" },
        { passId: EVENING },
        { time: "14:00", amount: "2 tablets" },
        { time: "21:00" },
      ],
    });
  });

  it("reads a named time row as a new med time its slot names, others as times of their own", () => {
    const { input, added, slotRows } = medicationFromForm(
      form([
        ["scheduleType", "scheduled"],
        ["time", "08:00"],
        ["timeName", " "],
        ["timeAmount", "1 tablet"],
        ["time", "12:00"],
        ["timeName", " Noon "],
        ["timeAmount", "2 tablets"],
        ["time", ""],
        ["timeName", ""],
        ["timeAmount", ""],
        ["time", ""],
        ["timeName", "Bedtime"],
        ["timeAmount", ""],
      ]),
    );
    const [noon, bedtime] = added.passes ?? [];
    expect(added.passes).toEqual([
      { id: noon?.id, name: "Noon", time: "12:00" },
      // No time yet: kept, so the save asks for it.
      { id: bedtime?.id, name: "Bedtime", time: "" },
    ]);
    expect(noon?.id).not.toBe(bedtime?.id);
    expect(input.schedule).toEqual({
      type: "scheduled",
      slots: [
        { time: "08:00", amount: "1 tablet" },
        { passId: noon?.id, amount: "2 tablets" },
        { passId: bedtime?.id },
      ],
    });
    expect(slotRows).toEqual([{ time: 0 }, { time: 1, passId: noon?.id }, { time: 3, passId: bedtime?.id }]);
  });

  it("makes no med time from a name left on a schedule that isn't at set times", () => {
    for (const scheduleType of ["asNeeded", "interval"]) {
      const { added } = medicationFromForm(
        form([
          ["scheduleType", scheduleType],
          ["time", "12:00"],
          ["timeName", "Noon"],
        ]),
      );
      expect(added).toEqual({});
    }
  });

  it("reads as needed, with or without a maximum, ignoring any times", () => {
    const read = (max: string) =>
      medicationFromForm(
        form([
          ["scheduleType", "asNeeded"],
          ["time", "08:00"],
          ["maxPerDay", max],
        ]),
      ).input.schedule;
    expect(read("4")).toEqual({ type: "asNeeded", maxPerDay: 4 });
    expect(read("")).toEqual({ type: "asNeeded" });
  });

  it("reads an as-needed least gap in hours as minutes, beside a maximum or alone", () => {
    const read = (fields: [string, string][]) =>
      medicationFromForm(form([["scheduleType", "asNeeded"], ...fields])).input.schedule;
    expect(read([["minHours", "4"]])).toEqual({ type: "asNeeded", minMinutes: 240 });
    expect(
      read([
        ["maxPerDay", "4"],
        ["minHours", "6"],
      ]),
    ).toEqual({ type: "asNeeded", maxPerDay: 4, minMinutes: 360 });
    expect(read([["minHours", " "]])).toEqual({ type: "asNeeded" });
  });

  it("reads an unknown or empty form as none, and an empty refill count as none", () => {
    const { input } = medicationFromForm(form([["form", "lozenge"]]));
    expect(input.form).toBeNull();
    expect(input.refillsLeft).toBeNull();
  });

  it("reads the chosen type, and none chosen or an unknown one as none", () => {
    expect(medicationFromForm(form([["type", "supplement"]])).input.type).toBe("supplement");
    expect(medicationFromForm(form([["type", "vitamin"]])).input.type).toBeNull();
    expect(medicationFromForm(form([])).input.type).toBeNull();
  });

  it("reads a new prescriber or pharmacy by name, in place of a chosen one", () => {
    const { input, added } = medicationFromForm(
      form([
        ["prescriberId", "p1"],
        ["newPrescriber", "  Dr. Ada Moss "],
        ["pharmacyId", "ph1"],
        ["newPharmacy", ""],
      ]),
    );
    expect(added).toEqual({ prescriber: "Dr. Ada Moss" });
    expect(input.prescriberId).toBeNull();
    expect(input.pharmacyId).toBe("ph1");
  });

  it("reads the conditions it's for, each once, and none when none are chosen", () => {
    const { conditionIds } = medicationFromForm(
      form([
        ["conditionId", "c1"],
        ["conditionId", ""],
        ["conditionId", "c2"],
        ["conditionId", "c1"],
      ]),
    );
    expect(conditionIds).toEqual(["c1", "c2"]);
    expect(medicationFromForm(form([["name", "A"]])).conditionIds).toEqual([]);
  });

  it("gives the shared schema what it needs for the form's messages", () => {
    const blank = medicationFromForm(form([["scheduleType", "scheduled"]])).input;
    expect(issuesOf(blank)).toEqual(
      expect.arrayContaining([
        { path: "name", message: "Enter a name" },
        { path: "schedule.times", message: "Add at least one time" },
      ]),
    );
    const twice = medicationFromForm(
      form([
        ["name", "A"],
        ["time", "08:00"],
        ["time", "08:00"],
      ]),
    ).input;
    expect(issuesOf(twice)).toEqual([{ path: "schedule.times", message: "List each time once" }]);
    const tooMany = medicationFromForm(
      form([
        ["name", "A"],
        ["scheduleType", "asNeeded"],
        ["maxPerDay", "30"],
      ]),
    ).input;
    expect(issuesOf(tooMany)).toEqual([{ path: "schedule.maxPerDay", message: "At most 24 in 24 hours" }]);
    const tooLong = medicationFromForm(
      form([
        ["name", "A"],
        ["scheduleType", "asNeeded"],
        ["minHours", "30"],
      ]),
    ).input;
    expect(issuesOf(tooLong)).toEqual([{ path: "schedule.minMinutes", message: "At most 24 hours" }]);
  });
});

describe("issuesForSlotRows", () => {
  it("moves the schedule's slot issues to the form's time rows and passes", () => {
    const rows = [{ pass: MORNING }, { time: 0 }, { time: 2 }];
    expect(
      issuesForSlotRows(
        [
          { path: "schedule.slots.2.time", message: "Use a time like 08:00" },
          { path: "schedule.slots.1", message: "Choose a med time or a time of day" },
          { path: "schedule.slots.1.amount", message: "Too long" },
          { path: "schedule.slots.0.amount", message: "Too long" },
          { path: "schedule.slots.0.passId", message: "Choose a med time" },
          { path: "schedule.slots", message: "List each time once" },
          { path: "name", message: "Enter a name" },
        ],
        rows,
      ),
    ).toEqual([
      { path: "schedule.times.2", message: "Use a time like 08:00" },
      { path: "schedule.times.0", message: "Choose a med time or a time of day" },
      { path: "schedule.times.0.amount", message: "Too long" },
      { path: `schedule.passes.${MORNING}.amount`, message: "Too long" },
      { path: "schedule.passes", message: "Choose a med time" },
      { path: "schedule.times", message: "List each time once" },
      { path: "name", message: "Enter a name" },
    ]);
  });

  it("puts a new med time's issues and its slot's on its own row", () => {
    const rows = [{ time: 0 }, { time: 2, passId: MORNING }];
    expect(
      issuesForSlotRows(
        [
          { path: `passes.${MORNING}.name`, message: "Taken" },
          { path: `passes.${MORNING}.time`, message: "Use a time like 08:00" },
          { path: "schedule.slots.1.passId", message: "Choose a med time" },
          { path: "schedule.slots.1.amount", message: "Too long" },
        ],
        rows,
      ).map((i) => i.path),
    ).toEqual(["schedule.times.2.name", "schedule.times.2", "schedule.times.2", "schedule.times.2.amount"]);
  });

  it("leaves an issue on a slot it doesn't know as it is", () => {
    expect(issuesForSlotRows([{ path: "schedule.slots.5", message: "?" }], [{ time: 0 }])).toEqual([
      { path: "schedule.slots.5", message: "?" },
    ]);
  });
});

describe("isFieldIssue", () => {
  it("knows the fields the form shows", () => {
    expect(isFieldIssue("name")).toBe(true);
    expect(isFieldIssue("type")).toBe(true);
    expect(isFieldIssue("schedule.times.3")).toBe(true);
    expect(isFieldIssue("schedule.times.3.amount")).toBe(true);
    expect(isFieldIssue("schedule.times.3.name")).toBe(true);
    expect(isFieldIssue("schedule.passes")).toBe(true);
    expect(isFieldIssue(`schedule.passes.${MORNING}.amount`)).toBe(true);
    expect(isFieldIssue("schedule.maxPerDay")).toBe(true);
    expect(isFieldIssue("schedule.minMinutes")).toBe(true);
    expect(isFieldIssue("conditionIds")).toBe(true);
    expect(isFieldIssue("stoppedOn")).toBe(false);
  });
});

describe("every few hours", () => {
  const LA = "America/Los_Angeles";
  const at = (day: string, time: string) => zonedInstant(day, time, LA);
  const STARTS = at("2027-06-09", "14:00").toISOString();

  it("the three kinds parse: at set times, every few hours and as needed", () => {
    const schedule = (fields: [string, string][]) => medicationFromForm(form(fields)).input.schedule;
    const shared: [string, string][] = [
      ["time", "08:00"],
      ["maxPerDay", "3"],
      ["everyHours", "4"],
      ["intervalFrom", "given"],
      ["startsAt", STARTS],
    ];
    expect(schedule([["scheduleType", "scheduled"], ...shared])).toEqual({
      type: "scheduled",
      slots: [{ time: "08:00" }],
    });
    expect(schedule([["scheduleType", "interval"], ...shared])).toEqual({
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: STARTS,
    });
    expect(schedule([["scheduleType", "asNeeded"], ...shared])).toEqual({ type: "asNeeded", maxPerDay: 3 });
  });

  it("an edit keeps an interval's stored amount, which the form has no field for", () => {
    const fields = form([
      ["scheduleType", "interval"],
      ["everyHours", "6"],
      ["intervalFrom", "due"],
      ["startsAt", STARTS],
    ]);
    const stored = {
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: STARTS,
      amount: "5 mL",
    } as const;
    expect(medicationFromForm(fields, stored).input.schedule).toEqual({
      type: "interval",
      everyMinutes: 360,
      from: "due",
      startsAt: STARTS,
      amount: "5 mL",
    });
    // None stored, a switch from set times, or a new medication: no amount.
    const { amount: _amount, ...noAmount } = stored;
    expect(medicationFromForm(fields, noAmount).input.schedule).not.toHaveProperty("amount");
    expect(
      medicationFromForm(fields, { type: "scheduled", slots: [{ time: "08:00", amount: "2 mL" }] }).input
        .schedule,
    ).not.toHaveProperty("amount");
    expect(medicationFromForm(fields).input.schedule).not.toHaveProperty("amount");
    // Switched to set times, the interval's amount goes with it.
    expect(
      medicationFromForm(
        form([
          ["scheduleType", "scheduled"],
          ["time", "08:00"],
        ]),
        stored,
      ).input.schedule,
    ).toEqual({ type: "scheduled", slots: [{ time: "08:00" }] });
  });

  it("an interval's issues are the shared schema's, each on its field", () => {
    const issues = (fields: [string, string][]) =>
      issuesOf({
        name: "Morphine",
        type: "prescription",
        schedule: medicationFromForm(form([["scheduleType", "interval"], ...fields])).input.schedule,
      });
    expect(issues([["intervalFrom", "due"]])).toEqual([
      { path: "schedule.everyMinutes", message: "Enter how many hours" },
      { path: "schedule.startsAt", message: "Enter when the next dose is" },
    ]);
    expect(
      issues([
        ["everyHours", "25"],
        ["intervalFrom", "due"],
        ["startsAt", STARTS],
      ])[0],
    ).toEqual({ path: "schedule.everyMinutes", message: "At most every 24 hours" });
    expect(
      issues([
        ["everyHours", "1.5"],
        ["startsAt", STARTS],
      ]),
    ).toEqual([
      { path: "schedule.everyMinutes", message: "Use whole hours" },
      { path: "schedule.from", message: "Choose from due or from given" },
    ]);
    for (const path of ["schedule.everyMinutes", "schedule.from", "schedule.startsAt"])
      expect(isFieldIssue(path)).toBe(true);
  });

  describe("the Next dose at default", () => {
    const NOW = at("2027-06-09", "10:00");
    const MED: DueMedication = {
      id: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9e1001",
      name: "Morphine oral solution",
      strength: "10 mg/5 mL",
      dose: "2.5 mL",
      status: "current",
      deletedAt: null,
      // Every 6 hours from 02:00: due at 02:00 and 08:00 today, next at 14:00.
      schedule: {
        type: "interval",
        everyMinutes: 360,
        from: "due",
        startsAt: at("2027-06-08", "02:00").toISOString(),
      },
    };
    const dose = (time: string, id: string): DueDose => ({
      id,
      occurredAt: at("2027-06-09", time).toISOString(),
      details: { medicationId: MED.id, status: "given" },
    });
    const anchorsOf = (medication: DueMedication, doses: DueDose[], lastAnswers: DueDose[] = []) =>
      intervalAnchors({
        due: dueDoses({ medications: [medication], doses, lastAnswers, now: NOW, timeZone: LA }),
        lastAnswers,
        medicationId: medication.id,
        now: NOW,
      });

    it("reads the last due time, the last answer and the next dose through the engine", () => {
      const anchors = anchorsOf(MED, [dose("08:40", "d1")]);
      expect(anchors).toEqual({
        lastDueAt: at("2027-06-09", "08:00").toISOString(),
        lastAnswerAt: at("2027-06-09", "08:40").toISOString(),
        nextAt: at("2027-06-09", "14:00").toISOString(),
      });
      // From due: the last due time plus the new interval (08:00 + 4 h).
      expect(nextDoseDefault({ from: "due", everyMinutes: 240, anchors, now: NOW })).toBe(
        at("2027-06-09", "12:00").toISOString(),
      );
      // From given: the last answer plus it (08:40 + 4 h).
      expect(nextDoseDefault({ from: "given", everyMinutes: 240, anchors, now: NOW })).toBe(
        at("2027-06-09", "12:40").toISOString(),
      );
    });

    it("a last answer from before yesterday still counts, from given", () => {
      const older: DueDose = {
        id: "d0",
        occurredAt: at("2027-06-01", "09:00").toISOString(),
        details: { medicationId: MED.id, status: "skipped" },
      };
      const given = { ...MED, schedule: { ...MED.schedule, from: "given" } } as DueMedication;
      expect(anchorsOf(given, [], [older]).lastAnswerAt).toBe(older.occurredAt);
    });

    it("with nothing to count from, or no interval yet, it's now, to the minute", () => {
      const now = new Date(NOW.getTime() + 25_000);
      const none = { lastDueAt: null, lastAnswerAt: null, nextAt: null };
      expect(nextDoseDefault({ from: "due", everyMinutes: 240, anchors: none, now })).toBe(NOW.toISOString());
      expect(nextDoseDefault({ from: "given", everyMinutes: 240, anchors: null, now })).toBe(
        NOW.toISOString(),
      );
      const anchors = anchorsOf(MED, [dose("08:40", "d1")]);
      expect(nextDoseDefault({ from: "due", everyMinutes: null, anchors, now })).toBe(NOW.toISOString());
    });

    it("an as-needed medication has no due time, its dose today is its last answer; a clock one's last slot is its last due time", () => {
      const asNeeded = { ...MED, schedule: { type: "asNeeded" } } as DueMedication;
      expect(anchorsOf(asNeeded, [dose("08:40", "d1")])).toEqual({
        lastDueAt: null,
        lastAnswerAt: at("2027-06-09", "08:40").toISOString(),
        nextAt: null,
      });
      const clock = {
        ...MED,
        schedule: { type: "scheduled", slots: [{ time: "09:00" }, { time: "21:00" }] },
      };
      expect(anchorsOf(clock as DueMedication, [])).toEqual({
        lastDueAt: at("2027-06-09", "09:00").toISOString(),
        lastAnswerAt: null,
        nextAt: null,
      });
    });
  });

  describe("a Med time's Next dose at default", () => {
    const DAY = "2027-06-09";
    const COMFORT = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1003";
    const LOG = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d2001";
    const IDS = ["a", "b", "c"];
    const iso = (time: string, day = DAY) => at(day, time).toISOString();
    const every4 = (from: "due" | "given", startsAt = iso("06:00")): PassLike => ({
      id: COMFORT,
      name: "Comfort",
      time: "06:00",
      timing: { type: "interval", everyMinutes: 240, from, startsAt },
      sortOrder: 0,
    });
    const CLOCK: PassLike = { id: COMFORT, name: "Comfort", time: "08:00", timing: null, sortOrder: 0 };
    const IN: MedicationSchedule = { type: "scheduled", slots: [{ passId: COMFORT }] };
    const med = (id: string): DueMedication => ({
      id,
      name: id,
      strength: null,
      dose: "1 tablet",
      status: "current",
      deletedAt: null,
      schedule: IN,
    });
    const dose = (
      medicationId: string,
      occurredAt: string,
      details: Partial<DueDose["details"]> = {},
    ): DueDose => ({
      id: `${medicationId} ${occurredAt}`,
      occurredAt,
      details: { medicationId, status: "given", ...details },
    });
    const named = (medicationId: string, time: string, scheduledFor: string, day = DAY) =>
      dose(medicationId, iso(time, day), { passId: COMFORT, scheduledFor });
    const anchorsOf = ({
      pass,
      doses = [],
      lastAnswers = [],
      now = at(DAY, "11:00"),
      ids = IDS,
    }: {
      pass: PassLike;
      doses?: DueDose[];
      lastAnswers?: DueDose[];
      now?: Date;
      ids?: string[];
    }) =>
      passIntervalAnchors({
        due: dueDoses({ medications: ids.map(med), passes: [pass], doses, lastAnswers, now, timeZone: LA }),
        lastAnswers,
        passId: COMFORT,
        medicationIds: ids,
        passes: [pass],
        now,
      });

    it("reads the last due time over two medications' slots, and the round due now", () => {
      const doses = [named("a", "06:05", "06:00"), named("b", "06:10", "06:00")];
      expect(anchorsOf({ pass: every4("due"), doses, ids: ["a", "b"] })).toEqual({
        lastDueAt: iso("10:00"),
        lastAnswerAt: iso("06:05"),
        nextAt: iso("10:00"),
      });
    });

    it("a round of three doses counts from its earliest", () => {
      const doses = [
        named("c", "06:40", "06:00"),
        named("a", "06:05", "06:00"),
        named("b", "06:20", "06:00"),
      ];
      const anchors = anchorsOf({ pass: every4("given"), doses });
      expect(anchors.lastAnswerAt).toBe(iso("06:05"));
      expect(anchors.nextAt).toBe(iso("10:05"));
    });

    it("an earlier round's late dose doesn't win over the latest round", () => {
      const doses = [
        named("a", "06:00", "06:00"),
        named("a", "08:30", "10:00"),
        // Named for the 06:00 round, after the 10:00 one was given early.
        named("b", "09:00", "06:00"),
      ];
      const pass = every4("given");
      const due = dueDoses({
        medications: ["a", "b"].map(med),
        passes: [pass],
        doses,
        lastAnswers: [],
        now: at(DAY, "11:00"),
        timeZone: LA,
      });
      expect(
        due.matched.find((s) => s.medication.id === "b" && s.at === iso("06:00"))?.dose?.occurredAt,
      ).toBe(iso("09:00"));
      expect(anchorsOf({ pass, doses, ids: ["a", "b"] }).lastAnswerAt).toBe(iso("08:30"));
    });

    const OLD = "2027-06-01";

    it("with only a last answer from before yesterday, its round's earliest dose by passLogId", () => {
      const inLog = (medicationId: string, time: string) =>
        dose(medicationId, iso(time, OLD), { passId: COMFORT, scheduledFor: "06:00", passLogId: LOG });
      const lastAnswers = [
        named("a", "06:01", "06:00", OLD),
        inLog("a", "06:05"),
        inLog("b", "06:20"),
        inLog("c", "06:30"),
      ];
      const pass = every4("due");
      expect(anchorsOf({ pass, lastAnswers }).lastAnswerAt).toBe(iso("06:05", OLD));
      // Another Med time's medication isn't read.
      expect(anchorsOf({ pass, lastAnswers, ids: ["b", "c"] }).lastAnswerAt).toBe(iso("06:20", OLD));
    });

    it("and without one, by its Med time and time, within the interval's window", () => {
      const lastAnswers = [
        // The day before's round at the same time, and the earlier round of the same day.
        named("a", "10:00", "10:00", "2027-05-31"),
        named("b", "08:50", "06:00", OLD),
        named("a", "10:05", "10:00", OLD),
        named("b", "10:20", "10:00", OLD),
      ];
      expect(anchorsOf({ pass: every4("due"), lastAnswers }).lastAnswerAt).toBe(iso("10:05", OLD));
      // For a clock Med time the round is the day's, however far apart.
      const days = [
        named("a", "09:30", "08:00", "2027-05-31"),
        named("a", "07:30", "08:00", OLD),
        named("b", "12:30", "08:00", OLD),
      ];
      expect(anchorsOf({ pass: CLOCK, lastAnswers: days }).lastAnswerAt).toBe(iso("07:30", OLD));
    });

    it("a clock Med time's last due time and last answer, for a first change", () => {
      const doses = [named("a", "08:10", "08:00"), named("b", "08:30", "08:00")];
      expect(anchorsOf({ pass: CLOCK, doses })).toEqual({
        lastDueAt: iso("08:00"),
        lastAnswerAt: iso("08:10"),
        nextAt: null,
      });
      // Before today's, yesterday's are the last.
      const yesterday = [named("a", "08:20", "08:00", "2027-06-08")];
      expect(anchorsOf({ pass: CLOCK, doses: yesterday, now: at(DAY, "07:00") })).toEqual({
        lastDueAt: iso("08:00", "2027-06-08"),
        lastAnswerAt: iso("08:20", "2027-06-08"),
        nextAt: null,
      });
    });

    it("nothing given or due gives nulls, so Next dose at is now", () => {
      const now = at(DAY, "11:00");
      const anchors = anchorsOf({ pass: every4("given"), ids: [], now });
      expect(anchors).toEqual({ lastDueAt: null, lastAnswerAt: null, nextAt: null });
      for (const from of ["due", "given"] as const)
        expect(nextDoseDefault({ from, everyMinutes: 240, anchors, now })).toBe(now.toISOString());
    });

    it("tomorrow's round is the next one once today's are done", () => {
      const doses = IDS.map((id) => named(id, "22:00", "22:00"));
      const anchors = anchorsOf({
        pass: every4("due", iso("22:00")),
        doses,
        now: at(DAY, "22:10"),
      });
      expect(anchors.nextAt).toBe(iso("02:00", "2027-06-10"));
    });
  });
});
