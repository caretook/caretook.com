import type { PrintMedicationInput, PrintRecipient } from "../medications/printSheet";

import type { MedicationSchedule, ScheduleChange } from "@caretook/data/schema";

import { DOSE_STATUSES } from "@caretook/data/schema";
import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  AS_NEEDED_LINES,
  DOSE_MARKS,
  moveWeek,
  parseWeekStart,
  thisWeekStart,
  weekLabel,
  weeklySheet,
} from "./weeklySheet";

const ZONE = "America/Los_Angeles";
// 10:00 on Wednesday, Nov 18, 2026 in Los Angeles (18:00 UTC).
const NOW = new Date("2026-11-18T18:00:00Z");

const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
const EVENING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1002";
const NOON = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1003";
const passes = [
  { id: EVENING, name: "Evening", time: "20:00", sortOrder: 2 },
  { id: MORNING, name: "Morning", time: "08:00", sortOrder: 0 },
  { id: NOON, name: "Lunch", time: "12:30", sortOrder: 1 },
];

const recipient: PrintRecipient = {
  name: "Edith Example",
  preferredName: "Grandma Edie",
  dateOfBirth: "1941-03-14",
  timeZone: ZONE,
};

let n = 0;
const med = (patch: Partial<PrintMedicationInput> & { name: string }): PrintMedicationInput => ({
  id: `m${++n}`,
  strength: null,
  form: null,
  dose: null,
  directions: null,
  reason: null,
  schedule: { type: "asNeeded" },
  status: "current",
  startedOn: null,
  stoppedOn: null,
  stopReason: null,
  stopNote: null,
  prescriberId: null,
  pharmacyId: null,
  ...patch,
});

const sheet = (
  medications: PrintMedicationInput[],
  weekStart?: string | null,
  now = NOW,
  changes: ScheduleChange[] = [],
) =>
  weeklySheet({
    recipient,
    groupName: "Edie's Family",
    medications,
    passes,
    changes,
    weekStart,
    now,
    locale: "en-US",
  });

describe("the week", () => {
  it("starts on this week's Monday in the recipient's zone by default", () => {
    const s = sheet([]);
    expect(s.start).toBe("2026-11-16");
    expect(s.thisWeekStart).toBe("2026-11-16");
    expect(s.days.map((d) => `${d.weekday} ${d.date}`)).toEqual([
      "Mon Nov 16",
      "Tue Nov 17",
      "Wed Nov 18",
      "Thu Nov 19",
      "Fri Nov 20",
      "Sat Nov 21",
      "Sun Nov 22",
    ]);
    expect(s.label).toBe("Nov 16 – 22, 2026");
    expect([moveWeek(s.start, -1), moveWeek(s.start, 1)]).toEqual(["2026-11-09", "2026-11-23"]);
  });

  it("takes the recipient's day, not UTC's: late Sunday there is still last week", () => {
    // 04:00 UTC on Monday, Nov 23 is 20:00 on Sunday, Nov 22 in Los Angeles.
    expect(thisWeekStart(new Date("2026-11-23T04:00:00Z"), ZONE)).toBe("2026-11-16");
    expect(thisWeekStart(new Date("2026-11-23T04:00:00Z"), "UTC")).toBe("2026-11-23");
  });

  it("starts on a chosen day, and ignores one that isn't a real day", () => {
    expect(sheet([], "2026-11-26").days.map((d) => d.weekday)).toEqual([
      "Thu",
      "Fri",
      "Sat",
      "Sun",
      "Mon",
      "Tue",
      "Wed",
    ]);
    expect(sheet([], "2026-02-30").start).toBe("2026-11-16");
    expect(sheet([], "next week").start).toBe("2026-11-16");
    expect(parseWeekStart("2026-11-23")).toBe("2026-11-23");
    expect(parseWeekStart("2026-13-01")).toBeNull();
    expect(parseWeekStart(null)).toBeNull();
  });

  it("has seven calendar days across a clock change in the recipient's zone", () => {
    // Clocks go back at 2:00 on Sunday, Nov 1, 2026 in Los Angeles; forward on Mar 8, 2026.
    const fall = sheet([], null, new Date("2026-11-01T09:30:00Z")); // 1:30 PST, after the change
    expect(fall.start).toBe("2026-10-26");
    expect(fall.days.map((d) => d.day)).toEqual([
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
    ]);
    expect(fall.days.at(-1)?.weekday).toBe("Sun");
    expect(fall.label).toBe("Oct 26 – Nov 1, 2026");
    expect(moveWeek(fall.start, 1)).toBe("2026-11-02");

    // Just after midnight on the Monday after spring forward: that Monday's week.
    const spring = sheet([], null, new Date("2026-03-09T07:05:00Z")); // 00:05 PDT, Mar 9
    expect(spring.start).toBe("2026-03-09");
    expect(moveWeek(spring.start, -1)).toBe("2026-03-02");
    expect(sheet([], "2026-03-02").days.map((d) => d.day)).toContain("2026-03-08");
  });

  it("names both years across New Year", () => {
    expect(weekLabel("2026-12-28", "en-US")).toBe("Dec 28, 2026 – Jan 3, 2027");
  });
});

describe("the rows", () => {
  it("group medications by pass in the passes' order, then times of their own by time, by name within each", () => {
    const s = sheet([
      med({
        name: "Metformin",
        strength: "500 mg",
        dose: "1 tablet",
        schedule: { type: "scheduled", slots: [{ passId: EVENING }, { passId: MORNING }] },
      }),
      med({
        name: "lisinopril",
        strength: "10 mg",
        dose: "1 tablet",
        schedule: { type: "scheduled", slots: [{ passId: MORNING }] },
      }),
      med({
        name: "Latanoprost",
        dose: "1 drop",
        schedule: { type: "scheduled", slots: [{ time: "21:00" }] },
      }),
      med({
        name: "Vitamin D",
        schedule: { type: "scheduled", slots: [{ time: "09:00" }, { passId: NOON }] },
      }),
    ]);
    expect(s.groups.map((g) => [g.name, g.time, g.rows.map((r) => r.title)])).toEqual([
      ["Morning", "8:00", ["lisinopril 10 mg", "Metformin 500 mg"]],
      ["Lunch", "12:30", ["Vitamin D"]],
      ["Evening", "20:00", ["Metformin 500 mg"]],
      [null, "9:00", ["Vitamin D"]],
      [null, "21:00", ["Latanoprost"]],
    ]);
    expect(new Set(s.groups.flatMap((g) => g.rows.map((r) => r.key))).size).toBe(6);
  });

  it("put two medications at one time of their own in one group", () => {
    const s = sheet([
      med({ name: "B", schedule: { type: "scheduled", slots: [{ time: "14:00" }] } }),
      med({ name: "A", schedule: { type: "scheduled", slots: [{ time: "14:00" }] } }),
    ]);
    expect(s.groups).toHaveLength(1);
    expect(s.groups[0]?.rows.map((r) => r.title)).toEqual(["A", "B"]);
  });

  it("show the slot's amount, else the usual dose, else none", () => {
    const s = sheet([
      med({
        name: "Metformin",
        form: "tablet",
        dose: "1 tablet",
        schedule: {
          type: "scheduled",
          slots: [{ passId: MORNING, amount: "2 tablets" }, { passId: EVENING }],
        },
      }),
      med({ name: "Plain", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } }),
    ]);
    const amounts = s.groups.flatMap((g) => g.rows.map((r) => [g.name, r.title, r.amount]));
    expect(amounts).toEqual([
      ["Morning", "Metformin", "2 tablets"],
      ["Morning", "Plain", null],
      ["Evening", "Metformin", "1 tablet"],
    ]);
    expect(s.groups[0]?.rows[0]).toMatchObject({ form: "Tablet" });
  });

  it("leave out stopped and deleted medications, and slots in unknown passes", () => {
    const s = sheet([
      med({
        name: "Done",
        status: "completed",
        stoppedOn: "2026-11-04",
        schedule: { type: "scheduled", slots: [{ passId: MORNING }] },
      }),
      med({
        name: "Gone",
        deletedAt: "2026-11-01T00:00:00Z",
        schedule: { type: "scheduled", slots: [{ passId: MORNING }] },
      }),
      med({
        name: "Lost",
        schedule: { type: "scheduled", slots: [{ passId: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1999" }] },
      }),
      med({ name: "PRN", status: "discontinued", stoppedOn: "2026-11-04", stopReason: "other" }),
    ]);
    expect(s.groups).toEqual([]);
    expect(s.asNeeded).toEqual([]);
  });

  it("are empty with no medications", () => {
    const s = sheet([]);
    expect([s.groups, s.asNeeded]).toEqual([[], []]);
  });
});

describe("the clock", () => {
  const american = wordsOf(serverText("en", { throwOnMissing: true }), "en", "en-US");
  const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, " ");
  const timed = [
    med({
      name: "Ondansetron",
      schedule: { type: "interval", everyMinutes: 480, from: "due", startsAt: "2026-11-17T14:00:00Z" },
    }),
    med({
      name: "Vitamin D",
      schedule: { type: "scheduled", slots: [{ time: "22:00" }, { passId: MORNING }] },
    }),
    med({ name: "Zinc", schedule: { type: "scheduled", slots: [{ passId: NOON }] } }),
  ];

  it("reads AM and PM with a language and region's words, in time order still; keys stay raw", () => {
    const s = weeklySheet({ recipient, medications: timed, passes, now: NOW, words: american });
    expect(s.groups.map((g) => [g.key.startsWith("time:") ? g.key : "pass", plain(g.time)])).toEqual([
      ["pass", "8:00 AM"],
      ["pass", "12:30 PM"],
      ["time:22:00", "10:00 PM"],
    ]);
    expect(s.intervals[0]!.lines.map((line) => plain(line[1]))).toEqual(["6:00 AM", "2:00 PM", "10:00 PM"]);
  });

  it("reads 24-hour with no words' locale, as before", () => {
    const s = weeklySheet({ recipient, medications: timed, passes, now: NOW, locale: "en-US" });
    expect(s.groups.map((g) => g.time)).toEqual(["8:00", "12:30", "22:00"]);
    expect(s.intervals[0]!.lines.map((line) => line[1])).toEqual(["6:00", "14:00", "22:00"]);
  });
});

describe("medications every few hours", () => {
  const interval = (everyHours: number, from: "due" | "given", startsAt: string) => ({
    type: "interval" as const,
    everyMinutes: everyHours * 60,
    from,
    startsAt,
  });
  const byDay = (lines: (string | null)[][]) => lines[0]!.map((_, d) => lines.map((line) => line[d]));

  it("from the due time, print each day's doses with their times, from the first dose on", () => {
    const s = sheet([
      // From 6:00 on Tuesday, Nov 17 (14:00 UTC): three a day, none on Monday.
      med({
        name: "Ondansetron",
        strength: "4 mg",
        dose: "1 tablet",
        schedule: interval(8, "due", "2026-11-17T14:00:00Z"),
      }),
    ]);
    expect(s.groups).toEqual([]);
    expect(s.asNeeded).toEqual([]);
    expect(s.intervals).toHaveLength(1);
    const row = s.intervals[0]!;
    expect(row).toMatchObject({
      title: "Ondansetron 4 mg",
      amount: "1 tablet",
      rule: "Every 8 hours, from the due time",
    });
    expect(byDay(row.lines)).toEqual([
      [null, null, null],
      ...Array.from({ length: 6 }, () => ["6:00", "14:00", "22:00"]),
    ]);
  });

  it("from the due time, give a day that fits fewer doses an empty line", () => {
    // Every 5 hours from midnight Monday: five on Monday to Thursday, four on Friday.
    const s = sheet([med({ name: "Five", schedule: interval(5, "due", "2026-11-16T08:00:00Z") })]);
    const days = byDay(s.intervals[0]!.lines);
    expect(days[0]).toEqual(["0:00", "5:00", "10:00", "15:00", "20:00"]);
    expect(days[3]).toEqual(["3:00", "8:00", "13:00", "18:00", "23:00"]);
    expect(days[4]).toEqual(["4:00", "9:00", "14:00", "19:00", null]);
  });

  it("from the due time, count elapsed hours across a clock change: seven on the fall-back Sunday", () => {
    // Every 4 hours from 0:00 PDT on Monday, Oct 26; clocks go back at 2:00 on Sunday, Nov 1.
    const s = sheet(
      [med({ name: "Four", schedule: interval(4, "due", "2026-10-26T07:00:00Z") })],
      "2026-10-26",
    );
    const days = byDay(s.intervals[0]!.lines);
    expect(days[0]).toEqual(["0:00", "4:00", "8:00", "12:00", "16:00", "20:00", null]);
    expect(days[6]).toEqual(["0:00", "3:00", "7:00", "11:00", "15:00", "19:00", "23:00"]);
  });

  it("from when given, leave each line's time blank, as many a day as the interval fits, from the first dose's day", () => {
    const s = sheet([
      // First due at 9:00 on Wednesday, Nov 18.
      med({
        name: "Lorazepam",
        dose: "1 tablet",
        schedule: { ...interval(4, "given", "2026-11-18T17:00:00Z"), amount: "half a tablet" },
      }),
      med({ name: "Daily", schedule: interval(24, "given", "2026-11-01T17:00:00Z") }),
    ]);
    expect(s.intervals.map((r) => [r.title, r.amount, r.rule])).toEqual([
      ["Daily", null, "Every 24 hours, from when given"],
      ["Lorazepam", "half a tablet", "Every 4 hours, from when given"],
    ]);
    expect(byDay(s.intervals[0]!.lines)).toEqual(Array.from({ length: 7 }, () => [""]));
    const lorazepam = byDay(s.intervals[1]!.lines);
    expect(lorazepam.slice(0, 2)).toEqual([Array<null>(6).fill(null), Array<null>(6).fill(null)]);
    expect(lorazepam.slice(2)).toEqual(Array.from({ length: 5 }, () => Array<string>(6).fill("")));
  });

  it("leave out stopped ones and one whose first dose is after the week", () => {
    const s = sheet([
      med({
        name: "Stopped",
        status: "completed",
        stoppedOn: "2026-11-10",
        schedule: interval(6, "due", "2026-11-01T17:00:00Z"),
      }),
      med({ name: "Later", schedule: interval(6, "due", "2026-12-01T17:00:00Z") }),
    ]);
    expect(s.intervals).toEqual([]);
  });
});

describe("a schedule change mid-week", () => {
  let c = 0;
  const changed = (medicationId: string, occurredAt: string, before: MedicationSchedule) => ({
    id: `c${++c}`,
    occurredAt,
    details: { medicationId, change: "changed", fields: ["schedule"], before: { schedule: before } },
  });
  const byDay = (lines: (string | null)[][]) => lines[0]!.map((_, d) => lines.map((line) => line[d]));
  const ALL = Array<boolean>(7).fill(true);

  it("from a new clock time on, boxes the new time; before it, the old one", () => {
    const amlodipine = med({
      name: "Amlodipine",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ time: "09:00" }, { passId: EVENING }] },
    });
    // 6:00 on Thursday, Nov 19 in Los Angeles: from 8:00 to 9:00.
    const change = changed(amlodipine.id, "2026-11-19T14:00:00Z", {
      type: "scheduled",
      slots: [{ time: "08:00" }, { passId: EVENING }],
    });
    const s = sheet([amlodipine], null, NOW, [change]);
    const before = [true, true, true, false, false, false, false];
    expect(s.groups.map((g) => [g.name, g.time, g.rows.map((r) => r.days)])).toEqual([
      ["Evening", "20:00", [ALL]],
      [null, "8:00", [before]],
      [null, "9:00", [before.map((on) => !on)]],
    ]);
  });

  it("from a new interval on, prints the new rule's lines; before it, the old rule's", () => {
    const every = (hours: number, startsAt: string): MedicationSchedule => ({
      type: "interval",
      everyMinutes: hours * 60,
      from: "due",
      startsAt,
    });
    // Every 8 hours from 6:00 on Monday; from midnight Thursday (Los Angeles), every 6 hours.
    const ondansetron = med({ name: "Ondansetron", schedule: every(6, "2026-11-19T08:00:00Z") });
    const change = changed(ondansetron.id, "2026-11-19T08:00:00Z", every(8, "2026-11-16T14:00:00Z"));
    const s = sheet([ondansetron], null, NOW, [change]);
    expect(s.intervals.map((r) => [r.key, r.rule])).toEqual([
      [ondansetron.id, "Every 8 hours, from the due time"],
      [`${ondansetron.id}:1`, "Every 6 hours, from the due time"],
    ]);
    const old = byDay(s.intervals[0]!.lines);
    expect(old.slice(0, 3)).toEqual(Array.from({ length: 3 }, () => ["6:00", "14:00", "22:00"]));
    expect(old.slice(3)).toEqual(Array.from({ length: 4 }, () => [null, null, null]));
    const next = byDay(s.intervals[1]!.lines);
    expect(next.slice(0, 3)).toEqual(Array.from({ length: 3 }, () => [null, null, null, null]));
    expect(next.slice(3)).toEqual(Array.from({ length: 4 }, () => ["0:00", "6:00", "12:00", "18:00"]));
  });

  it("leaves a week with no change of its own as the present schedule lays it out", () => {
    const medications = [
      med({ name: "Lisinopril", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } }),
      med({
        name: "Ondansetron",
        schedule: { type: "interval", everyMinutes: 480, from: "due", startsAt: "2026-11-16T14:00:00Z" },
      }),
    ];
    // Another medication's change says nothing about these.
    const other = changed("m-other", "2026-11-18T14:00:00Z", { type: "asNeeded" });
    const s = sheet(medications, null, NOW, [other]);
    expect(s).toEqual(sheet(medications));
    expect(s.groups.flatMap((g) => g.rows.map((r) => r.days))).toEqual([ALL]);
    expect(byDay(s.intervals[0]!.lines)).toEqual(Array.from({ length: 7 }, () => ["6:00", "14:00", "22:00"]));
  });
});

describe("as-needed rows", () => {
  it("come by name, with the dose, the limit and blank lines", () => {
    const s = sheet([
      med({ name: "Ibuprofen", schedule: { type: "asNeeded" } }),
      med({
        name: "Acetaminophen",
        strength: "500 mg",
        dose: "2 tablets",
        schedule: { type: "asNeeded", maxPerDay: 4 },
      }),
      med({ name: "Daily", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } }),
    ]);
    expect(s.asNeeded.map(({ medicationId: _id, ...row }) => row)).toEqual([
      {
        title: "Acetaminophen 500 mg",
        form: null,
        amount: "2 tablets",
        limit: "Up to 4 in 24 hours",
        lines: AS_NEEDED_LINES,
      },
      {
        title: "Ibuprofen",
        form: null,
        amount: null,
        limit: null,
        lines: AS_NEEDED_LINES,
      },
    ]);
  });
});

describe("medications of unknown schedule", () => {
  it("go by the name alone where it doesn't say what is in them, told apart where two share it", () => {
    const many = (strength: string) => ({
      per: "One tablet",
      lines: ["calcium", "chromium", "copper", "iodine", "iron"].map((name) => ({ name, strength })),
    });
    const titles = (...strengths: string[]) =>
      sheet(
        strengths.map((s) =>
          med({ name: "Daily Multi", ingredients: many(s), schedule: { type: "unknown" } }),
        ),
      ).unknown.map(({ title }) => title);
    expect(titles("1 mg")).toEqual(["Daily Multi"]);
    expect(new Set(titles("1 mg", "2 mg")).size).toBe(2);
    const one = { lines: [{ name: "acetaminophen", strength: "500 mg" }] };
    expect(sheet([med({ name: "Tylenol", ingredients: one })]).asNeeded[0]?.title).toBe(
      "Tylenol (Acetaminophen 500 mg)",
    );
    const bare = (per: string) =>
      med({ name: "Tylenol", ingredients: { per, lines: [{ name: "acetaminophen" }] } });
    expect(
      sheet([bare("5 mL"), bare("15 mL")])
        .asNeeded.map(({ title }) => title)
        .sort(),
    ).toEqual(["Tylenol (Acetaminophen) (15 mL)", "Tylenol (Acetaminophen) (5 mL)"]);
  });

  it("get blank rows of their own, with no limit, and none of the as-needed or timed ones", () => {
    const s = sheet([med({ name: "Melatonin", dose: "1 tablet", schedule: { type: "unknown" } })]);
    expect(s.unknown.map(({ medicationId: _id, ...row }) => row)).toEqual([
      { title: "Melatonin", form: null, amount: "1 tablet", limit: null, lines: AS_NEEDED_LINES },
    ]);
    expect([s.groups, s.intervals, s.asNeeded]).toEqual([[], [], []]);
  });
});

describe("as-needed limits", () => {
  const limit = (schedule: { type: "asNeeded"; maxPerDay?: number; minMinutes?: number }) =>
    sheet([med({ name: "Pain", schedule })]).asNeeded[0]?.limit;

  it("read as the count, the gap, both or nothing", () => {
    expect(limit({ type: "asNeeded", maxPerDay: 4 })).toBe("Up to 4 in 24 hours");
    expect(limit({ type: "asNeeded", minMinutes: 240 })).toBe("At least 4 hours apart");
    expect(limit({ type: "asNeeded", maxPerDay: 4, minMinutes: 240 })).toBe(
      "Up to 4 in 24 hours, at least 4 hours apart",
    );
    expect(limit({ type: "asNeeded" })).toBeNull();
  });

  it("says one hour in the singular", () => {
    expect(limit({ type: "asNeeded", minMinutes: 60 })).toBe("At least 1 hour apart");
  });
});

describe("the header", () => {
  it("reads as the medication list's", () => {
    const s = sheet([]);
    expect(s.recipient).toEqual({ name: "Edith Example (Grandma Edie)", dateOfBirth: "Mar 14, 1941" });
    expect([s.groupName, s.printedOn]).toEqual(["Edie's Family", "Nov 18, 2026"]);
  });
});

describe("the dose marks", () => {
  it("are G, S and R, one for each of the app's dose states, in its order, each with what it means", () => {
    expect(DOSE_MARKS.map((m) => [m.mark, m.state, m.label])).toEqual([
      ["G", "given", "Given"],
      ["S", "skipped", "Skipped"],
      ["R", "refused", "Refused"],
    ]);
    expect(DOSE_MARKS.map((m) => m.state)).toEqual([...DOSE_STATUSES]);
  });
});

describe("a stop set back to an earlier day, then a restart", () => {
  const changesOf = (medicationId: string): ScheduleChange[] => [
    {
      id: "stop",
      occurredAt: "2026-11-19T18:00:00Z",
      details: { medicationId, change: "stopped", stoppedOn: "2026-11-17" },
    },
    { id: "again", occurredAt: "2026-11-19T18:05:00Z", details: { medicationId, change: "resumed" } },
  ];
  const later = new Date("2026-11-25T18:00:00Z");
  const interval = (from: "due" | "given"): MedicationSchedule => ({
    type: "interval",
    everyMinutes: 480,
    from,
    startsAt: "2026-11-10T16:00:00.000Z",
  });

  it("has no boxes for the days it was stopped", () => {
    const m = med({ name: "Lisinopril", schedule: { type: "scheduled", slots: [{ time: "20:00" }] } });
    const s = sheet([m], "2026-11-16", later, changesOf(m.id));
    expect(s.groups[0]!.rows[0]!.days).toEqual([true, false, false, true, true, true, true]);
  });

  it.each(["due", "given"] as const)("has no lines for them on an interval from %s", (from) => {
    const m = med({ name: "Tylenol", schedule: interval(from) });
    const s = sheet([m], "2026-11-16", later, changesOf(m.id));
    const counts = Array.from({ length: 7 }, (_, d) =>
      s.intervals.reduce((n, row) => n + row.lines.filter((line) => line[d] !== null).length, 0),
    );
    expect(counts.map((c) => c > 0)).toEqual([true, false, false, true, true, true, true]);
  });

  it.each(["due", "given"] as const)("keeps a morning taken before it that day, from %s", (from) => {
    const m = med({ name: "Tylenol", schedule: interval(from) });
    // Stopped 10:00 to 15:00 on the 17th, then the stop set back to that day.
    const paused = [
      { id: "s0", occurredAt: "2026-11-17T18:00:00Z", details: { medicationId: m.id, change: "stopped" } },
      { id: "r0", occurredAt: "2026-11-17T23:00:00Z", details: { medicationId: m.id, change: "resumed" } },
    ];
    const s = sheet([m], "2026-11-16", later, [...paused, ...changesOf(m.id)]);
    const has = (d: number) => s.intervals.some((row) => row.lines.some((line) => line[d] !== null));
    expect([1, 2].map(has)).toEqual([true, false]);
  });

  const change = (
    medicationId: string,
    occurredAt: string,
    kind: "stopped" | "resumed",
    stoppedOn?: string,
  ) => ({
    id: `${kind} ${occurredAt}`,
    occurredAt,
    details: { medicationId, change: kind, ...(stoppedOn && { stoppedOn }) },
  });
  const daysWith = (m: ReturnType<typeof med>, changes: ScheduleChange[]) => {
    const { intervals } = sheet([m], "2026-11-16", later, changes);
    return Array.from({ length: 7 }, (_, d) =>
      intervals.some((row) => row.lines.some((line) => line[d] !== null)),
    );
  };

  it("has none for a day it was paused into and then set back over", () => {
    const m = med({ name: "Tylenol", schedule: interval("given") });
    const days = daysWith(m, [
      change(m.id, "2026-11-18T07:00:00Z", "stopped"),
      change(m.id, "2026-11-18T09:00:00Z", "resumed"),
      ...changesOf(m.id),
    ]);
    // Paused from 23:00 on the 17th to 01:00 on the 18th; the stop set back to the 17th runs from that restart.
    expect(days).toEqual([true, true, false, true, true, true, true]);
  });

  it("keeps a day it was taken only in the middle of", () => {
    const m = med({ name: "Tylenol", schedule: interval("given") });
    // On the 19th: a stop set back to the 17th at 09:00, taken 10:00 to 15:00, back at 22:00, and that last part
    // set back over the next morning.
    const days = daysWith(m, [
      change(m.id, "2026-11-19T17:00:00Z", "stopped", "2026-11-17"),
      change(m.id, "2026-11-19T18:00:00Z", "resumed"),
      change(m.id, "2026-11-19T23:00:00Z", "stopped"),
      change(m.id, "2026-11-20T06:00:00Z", "resumed"),
      change(m.id, "2026-11-20T18:00:00Z", "stopped", "2026-11-19"),
      change(m.id, "2026-11-20T18:05:00Z", "resumed"),
    ]);
    expect(days[3]).toBe(true);
  });
});
