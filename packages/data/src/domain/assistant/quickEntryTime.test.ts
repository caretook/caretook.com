import type { QuickEntryContext } from "../../db/schema/assistant/quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "../../db/schema/assistant/quickEntry";
import { findTime, resolveTime } from "./quickEntryTime";

// Words that aren't times leave the time alone. The clock is fixed in the
// recipient's zone, America/Los_Angeles, like the parser's own table.

/** Thursday, Nov 19, 2026, 8:00 in Los Angeles (16:00 UTC). */
const NOW = new Date("2026-11-19T16:00:00Z");

const context: QuickEntryContext = {
  now: NOW,
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [{ id: "33333333-3333-4333-8333-333333333333", name: "Tylenol", strength: "500 mg" }],
  providers: [{ id: "55555555-5555-4555-8555-555555555555", name: "Dr. Sandra Lee", type: "clinician" }],
  members: [],
};

const find = (line: string) => findTime(line.split(" "));
const specOf = (line: string) => {
  const spec = find(line)?.spec;
  return spec && "day" in spec ? spec : undefined;
};
const top = (line: string) => parseQuickEntry(line, context).parts[0]!.readings[0]!;

describe("words that aren't times", () => {
  test.each([
    "sat up in chair",
    "sat at the table",
    "sat in the sun",
    "sun was out",
    "the sat",
    "she sat",
    "he sat",
    "they sat",
    "then she sat",
    "mom sat",
    "my mom sat",
    "2nd tylenol",
    "the 2nd tylenol",
    "the 2nd dose",
    "2nd evening dose",
    "2nd night in a row",
    "2nd floor",
    "2nd floor at the clinic",
    "the 2nd dose at the clinic",
    "2nd at least",
    "the 2nd at all",
    "2nd at first",
    "the 2nd at",
    "the 2nd at 25",
    "gave the 2nd at bedtime",
    "gave the 2nd at home",
    "gave the 2nd evening",
    "took 2nd at lunch",
    "had her 2nd at the clinic",
    "her 2nd at the clinic",
    "gave a 2nd at the clinic",
    "took an 8th at the clinic",
    "received the 2nd at the clinic",
    "received a 2nd at the clinic",
    "got the 2nd at the clinic",
    "gave a 2nd",
    "gave the 2nd",
    "took an 8th",
    "a 2nd",
    "a 2nd at the clinic",
    "pain 8 a bit better",
    "pain 8 p",
  ])("%s has no time", (line) => {
    expect(find(line)).toBeNull();
  });
});

describe("the days they must not take away", () => {
  test.each([
    ["sat 2pm", { weekday: 6 }],
    ["sat 2 pm", { weekday: 6 }],
    ["sat at 2", { weekday: 6 }],
    ["sat morning", { weekday: 6 }],
    ["sun in the morning", { weekday: 0 }],
    ["on sat", { weekday: 6 }],
    ["last sat", { weekday: 6, modifier: "last" }],
    ["next sun", { weekday: 0, modifier: "next" }],
    ["this sat", { weekday: 6, modifier: "this" }],
    ["dr lee sat", { weekday: 6 }],
    ["appt sat", { weekday: 6 }],
    ["call mom sat", { weekday: 6 }],
    ["she sat 2pm", { weekday: 6 }],
    ["she left on sat", { weekday: 6 }],
    ["on the 2nd", { date: 2 }],
    ["on 2nd", { date: 2 }],
    ["dr lee the 2nd", { date: 2 }],
    ["25th at 2pm", { date: 25 }],
    ["the 25th at night", { date: 25 }],
    ["the 25th in the morning", { date: 25 }],
    ["dr lee the 2nd at the clinic", { date: 2 }],
    ["dr lee 2nd at kaiser", { date: 2 }],
    ["the 2nd at home", { date: 2 }],
    ["dr lee the 2nd at 123 main st", { date: 2 }],
    ["the 2nd at the clinic at 2pm", { date: 2 }],
    ["nov 2nd", { month: 11, date: 2 }],
    ["2nd nov", { month: 11, date: 2 }],
  ])("%s", (line, day) => {
    expect(specOf(line)?.day).toEqual(day);
  });

  test.each(["a 2nd at 2pm", "gave the 2nd at 2pm"])("%s keeps the time and takes no day", (line) => {
    expect(specOf(line)?.day).toBeUndefined();
    expect(specOf(line)?.clock).toMatchObject({ hour: 2, meridiem: "pm" });
  });

  test("a named ordinal before a clock time stays that day", () => {
    expect(specOf("dr lee the 2nd at 2pm")?.day).toEqual({ date: 2 });
    expect(specOf("dr lee the 2nd at 2pm")?.clock).toMatchObject({ hour: 2, meridiem: "pm" });
  });

  test.each([
    ["gave the 2nd at night", "night"],
    ["gave the 2nd in the morning", "morning"],
    ["a 2nd in the morning", "morning"],
  ])("%s keeps the part of day and takes no day", (line, period) => {
    expect(specOf(line)?.day).toBeUndefined();
    expect(find(line)?.spec).toMatchObject({ period });
  });

  test.each([
    ["dr lee the 2nd in the morning", "morning"],
    ["dr lee the 2nd at night", "night"],
  ])("%s stays on that day", (line, period) => {
    expect(specOf(line)?.day).toEqual({ date: 2 });
    expect(specOf(line)).toMatchObject({ period });
  });

  test("a count word still guards an ordinal after 'on'", () => {
    expect(find("on the 2nd dose")).toBeNull();
  });
});

describe("am and pm", () => {
  test.each([
    ["8a", { hour: 8, minute: 0, meridiem: "am" }],
    ["8p", { hour: 8, minute: 0, meridiem: "pm" }],
    ["8:30p", { hour: 8, minute: 30, meridiem: "pm" }],
    ["8 am", { hour: 8, minute: 0, meridiem: "am" }],
    ["8 a.m.", { hour: 8, minute: 0, meridiem: "am" }],
    ["8 p.m", { hour: 8, minute: 0, meridiem: "pm" }],
    ["at 8 pm", { hour: 8, minute: 0, meridiem: "pm" }],
  ])("%s", (line, clock) => {
    expect(specOf(line)?.clock).toEqual(clock);
  });
});

describe("through the parser", () => {
  test("a member's name before a last 'sat' is the verb", () => {
    const members = [{ id: "66666666-6666-4666-8666-666666666666", name: "Sam Rivera" }];
    const timed = (line: string, extra: Partial<QuickEntryContext> = {}) =>
      parseQuickEntry(line, { ...context, members, ...extra }).parts[0]!.readings[0]!.actions[0];
    expect(timed("Sam sat")).toMatchObject({ occurredAt: NOW.toISOString() });
    expect(timed("Sam Rivera sat")).toMatchObject({ occurredAt: NOW.toISOString() });
    // Not when the name opens something else, or a provider has it too.
    expect(timed("call Sam sat")).not.toMatchObject({ occurredAt: NOW.toISOString() });
    const lee = [{ id: "66666666-6666-4666-8666-666666666666", name: "Lee Park" }];
    expect(timed("Lee sat", { members: lee })).not.toMatchObject({ occurredAt: NOW.toISOString() });
  });

  test("an ordinal before 'at a place' dates the event and keeps the place", () => {
    const r = top("dr lee the 2nd at the clinic");
    expect(r.kind).toBe("event");
    expect(r.actions[0]).toMatchObject({
      occurredAt: new Date("2026-12-02T08:00:00Z").toISOString(),
      allDay: true,
      place: "the clinic",
    });
  });

  test("an ordinal before 'at a time' keeps its clock", () => {
    const r = top("dr lee the 2nd at 2pm");
    expect(r.actions[0]).toMatchObject({
      occurredAt: new Date("2026-12-02T22:00:00Z").toISOString(),
      allDay: false,
    });
  });

  test.each(["gave a 2nd", "a 2nd at the clinic"])("a counted ordinal gets no day: %s logs now", (line) => {
    expect(top(line).actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });

  test.each(["dr lee the 2nd", "dr lee the 2nd at the clinic"])("a named day stays a day: %s", (line) => {
    const r = top(line);
    expect(r.kind).toBe("event");
    expect(r.actions[0]).toMatchObject({
      occurredAt: new Date("2026-12-02T08:00:00Z").toISOString(),
      allDay: true,
    });
  });

  test("'sat up in chair' is a note dated now", () => {
    const r = top("sat up in chair");
    expect(r.kind).toBe("note");
    expect(r.actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });

  test("'pain 8 a bit better' is a symptom, severity 8, dated now", () => {
    const r = top("pain 8 a bit better");
    expect(r.kind).toBe("symptom");
    expect(r.actions[0]).toMatchObject({ severity: 8, occurredAt: NOW.toISOString() });
  });

  test("'o2 sat 95' is still oxygen, dated now", () => {
    const r = top("o2 sat 95");
    expect(r.kind).toBe("vital");
    expect(r.actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });
});

// Dates and hours. Wall times below are Los Angeles (PST, UTC-8, in November).
const pst = (date: string, time: string) => new Date(`${date}T${time}:00-08:00`).toISOString();
const resolved = (line: string, direction: "past" | "future", now: Date) => {
  const spec = find(line)!.spec;
  const r = resolveTime(spec, { now, timeZone: "America/Los_Angeles", direction });
  return { at: r.at.toISOString(), allDay: r.allDay };
};
const parsedAt = (now: Date) => ({
  ...context,
  now,
  providers: [
    ...context.providers,
    { id: "66666666-6666-4666-8666-666666666666", name: "Dr. Elena Alvarez", type: "clinician" as const },
  ],
});
const topAt = (line: string, now: Date) => parseQuickEntry(line, parsedAt(now)).parts[0]!.readings[0]!;
const blockingOf = (r: ReturnType<typeof top>) => r.warnings.filter((w) => w.blocking);
const AT_7 = new Date(pst("2026-11-19", "07:00"));

describe("month/day dates", () => {
  test.each([
    ["11/25", { month: 11, date: 25 }],
    ["11/25/26", { month: 11, date: 25, year: 2026 }],
    ["11/25/2026", { month: 11, date: 25, year: 2026 }],
    ["3/10/26", { month: 3, date: 10, year: 2026 }],
    ["on 1/4", { month: 1, date: 4 }],
    ["on 1/2", { month: 1, date: 2 }],
    ["on 11/10", { month: 11, date: 10 }],
    ["2/29", { month: 2, date: 29 }],
    ["on 1/8", { month: 1, date: 8 }],
    ["on 2/5 ml", { month: 2, date: 5 }],
    ["11/25 at 2pm", { month: 11, date: 25 }],
    ["dr lee 2/14", { month: 2, date: 14 }],
    ["dr lee 3/8", { month: 3, date: 8 }],
    ["2/5/26 ml", { month: 2, date: 5, year: 2026 }],
  ])("%s", (line, day) => {
    expect(specOf(line)?.day).toEqual(day);
  });

  test.each([
    "gave 1/2 tylenol",
    "gave 1/3 tylenol",
    "gave 2/3 tylenol",
    "gave 1/4 tylenol",
    "gave 3/4 tylenol",
    "nausea 3/10",
    "6/10 pain in left knee",
    "11/10",
    "bp 120/80",
    "13/25",
    "11/31",
    "2/30",
    "2/29/26",
    "0/5",
    "gave 1/8 tsp",
    "gave 1/8 tylenol",
    "gave 2/5 ml",
    "gave 3/8 tsp",
    "1/6 tablet",
  ])("%s has no date", (line) => {
    expect(find(line)).toBeNull();
  });

  test("'11/25 at 2pm' is Nov 25, 14:00", () => {
    expect(resolved("11/25 at 2pm", "future", NOW).at).toBe(pst("2026-11-25", "14:00"));
  });

  test("'11/25' alone is all day ahead, and that day back", () => {
    expect(resolved("11/25", "future", NOW)).toEqual({ at: pst("2026-11-25", "00:00"), allDay: true });
    expect(resolved("11/25", "past", NOW)).toEqual({ at: pst("2025-11-25", "08:00"), allDay: false });
  });

  test("'on 1/4' and 'on 11/10' are those days", () => {
    expect(resolved("on 1/4", "future", NOW).at).toBe(pst("2027-01-04", "00:00"));
    expect(resolved("on 11/10", "past", NOW).at).toBe(pst("2026-11-10", "08:00"));
  });

  test("a typed year is kept, either way", () => {
    expect(resolved("11/25/26", "past", NOW).at).toBe(pst("2026-11-25", "00:00"));
    expect(resolved("1/5/26", "future", NOW).at).toBe(pst("2026-01-05", "00:00"));
  });

  test("Feb 29 without a year is the nearest leap year's", () => {
    expect(resolved("2/29", "future", NOW).at).toBe(pst("2028-02-29", "00:00"));
    expect(resolved("2/29", "past", NOW).at).toBe(pst("2024-02-29", "08:00"));
  });

  test("'dr alvarez 11/25 at 2pm' is an event on Nov 25 at 14:00", () => {
    const r = topAt("dr alvarez 11/25 at 2pm", NOW);
    expect(r.kind).toBe("event");
    expect(r.actions[0]).toMatchObject({ occurredAt: pst("2026-11-25", "14:00"), allDay: false });
  });
});

describe("a bare hour", () => {
  test.each([
    ["dr alvarez at 2", "future", "20:00", "2026-11-20", "14:00"],
    ["dr alvarez at 2", "future", "09:00", "2026-11-19", "14:00"],
    ["at 8", "future", "15:00", "2026-11-19", "20:00"],
    ["at 8", "future", "06:00", "2026-11-19", "08:00"],
    ["at 2am", "future", "20:00", "2026-11-20", "02:00"],
    ["at 05:00", "future", "20:00", "2026-11-20", "05:00"],
    ["at 5:00", "future", "20:00", "2026-11-20", "17:00"],
    ["gave tylenol at 2", "past", "09:00", "2026-11-19", "02:00"],
  ] as const)("%s read %s at %s", (line, direction, time, date, expected) => {
    const now = new Date(pst("2026-11-19", time));
    expect(resolved(line, direction, now).at).toBe(pst(date, expected));
  });
});

describe("a period that has begun", () => {
  test.each(["bp 120/80 this morning", "bp 120/80 in the morning", "n: had dialysis this morning"])(
    "%s at 7:00 is dated 7:00, unblocked",
    (line) => {
      const r = topAt(line, AT_7);
      expect(r.actions[0]).toMatchObject({ occurredAt: AT_7.toISOString() });
      expect(blockingOf(r)).toEqual([]);
    },
  );

  test("'woke at 5 this morning' is 5:00 today", () => {
    expect(topAt("woke at 5 this morning", AT_7).actions[0]).toMatchObject({
      occurredAt: pst("2026-11-19", "05:00"),
    });
  });

  test("'at 12 this morning' is the midnight that began today", () => {
    expect(topAt("woke at 12 this morning", AT_7).actions[0]).toMatchObject({
      occurredAt: pst("2026-11-19", "00:00"),
    });
  });

  test("at 10:00, 'bp 120/80 this morning' is 8:00", () => {
    const r = topAt("bp 120/80 this morning", new Date(pst("2026-11-19", "10:00")));
    expect(r.actions[0]).toMatchObject({ occurredAt: pst("2026-11-19", "08:00") });
  });

  test("before it begins, a past-only kind is still blocked", () => {
    const r = topAt("bp 120/80 this morning", new Date(pst("2026-11-19", "03:00")));
    expect(blockingOf(r).map((w) => w.message)).toEqual(["Can't be in the future"]);
  });

  test.each([
    ["call the pharmacy this afternoon", "12:30"],
    ["call the pharmacy tonight", "21:00"],
    ["walk this evening", "10:00"],
  ])("%s at %s is a todo first, its note dated now", (line, time) => {
    const now = new Date(pst("2026-11-19", time));
    const readings = parseQuickEntry(line, parsedAt(now)).parts[0]!.readings;
    expect(readings[0]!.kind).toBe("todo");
    expect(readings.find((r) => r.kind === "note")!.actions[0]).toMatchObject({
      occurredAt: now.toISOString(),
    });
  });

  test("'last night' is unchanged", () => {
    const now = new Date(pst("2026-11-19", "21:00"));
    expect(topAt("bp 120/80 last night", now).actions[0]).toMatchObject({
      occurredAt: pst("2026-11-18", "22:00"),
    });
  });
});

describe("clock times in words, 24-hour times and a day's part", () => {
  const doseAt = (line: string) => {
    const r = top(line);
    expect(r.kind).toBe("dose");
    return (r.actions[0] as { occurredAt: string }).occurredAt;
  };

  test.each([
    ["gave tylenol at half past six this morning", pst("2026-11-19", "06:30")],
    ["tylenol given at a quarter to seven this morning", pst("2026-11-19", "06:45")],
    ["tylenol given at seven fifteen this morning", pst("2026-11-19", "07:15")],
    ["gave tylenol at twenty two forty last night", pst("2026-11-18", "22:40")],
    ["gave tylenol yesterday around nine pm", pst("2026-11-18", "21:00")],
    ["gave tylenol at nine o'clock last night", pst("2026-11-18", "21:00")],
    ["tylenol given at nineteen hundred yesterday", pst("2026-11-18", "19:00")],
    ["refused tylenol @ 0545", pst("2026-11-19", "05:45")],
    ["gave tylenol at 0610", pst("2026-11-19", "06:10")],
    ["gave tylenol an hour and a half ago", pst("2026-11-19", "06:30")],
    ["gave tylenol two hours and ten minutes ago", pst("2026-11-19", "05:50")],
    ["gave tylenol forty five minutes ago", pst("2026-11-19", "07:15")],
    ["tylenol refused monday night", pst("2026-11-16", "22:00")],
    ["tylenol given on monday evening", pst("2026-11-16", "19:00")],
    ["gave tylenol yesterday afternoon", pst("2026-11-18", "14:00")],
    ["gave tylenol yesterday evening", pst("2026-11-18", "19:00")],
  ])("%s", (line, at) => {
    expect(doseAt(line)).toBe(at);
  });

  test.each([
    "gave tylenol 500 mg",
    "gave tylenol 1000 mg",
    "gave tylenol 2026",
    "gave one to two tylenol",
    "gave tylenol at one point",
  ])("%s is dated now", (line) => {
    expect(doseAt(line)).toBe(NOW.toISOString());
  });

  test.each(["bp 140/90", "nausea 5/10"])("%s is still no time", (line) => {
    expect(top(line).actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });
});

describe("wave 129 review", () => {
  test.each([
    ["at 1000", { hour: 10, minute: 0, meridiem: "am" }],
    ["@ 1130", { hour: 11, minute: 30, meridiem: "am" }],
    ["at 1159", { hour: 11, minute: 59, meridiem: "am" }],
    ["at 0030", { hour: 0, minute: 30 }],
    ["at 1200", { hour: 12, minute: 0, meridiem: "pm" }],
    ["at 2130", { hour: 21, minute: 30 }],
  ])("four digits %s are the 24-hour clock", (line, clock) => {
    expect(specOf(line)?.clock).toEqual(clock);
  });

  test("a four-digit morning time is that morning, not the evening before", () => {
    expect(resolved("at 1000", "future", NOW).at).toBe(pst("2026-11-19", "10:00"));
    expect(resolved("at 1000", "past", new Date(pst("2026-11-19", "11:00"))).at).toBe(
      pst("2026-11-19", "10:00"),
    );
  });

  test.each([
    ["a quarter to twelve pm", { hour: 11, minute: 45, meridiem: "am" }],
    ["a quarter to twelve am", { hour: 11, minute: 45, meridiem: "pm" }],
    ["ten to one pm", { hour: 12, minute: 50, meridiem: "pm" }],
    ["ten to one am", { hour: 12, minute: 50, meridiem: "am" }],
    ["a quarter to seven pm", { hour: 6, minute: 45, meridiem: "pm" }],
    ["five to twelve", { hour: 11, minute: 55 }],
    ["ten past twelve pm", { hour: 12, minute: 10, meridiem: "pm" }],
  ])("%s takes its am or pm from the hour said", (line, clock) => {
    expect(specOf(`at ${line}`)?.clock).toEqual(clock);
  });

  test("a bare 'N to M' in digits is a range, not a clock time", () => {
    const r = top("pain 5 to 10");
    expect(r.kind).toBe("symptom");
    expect(r.actions[0]).toMatchObject({ severity: 5, occurredAt: NOW.toISOString() });
    expect(specOf("pain 5 to 10")?.clock).toBeUndefined();
  });

  test.each(["gave one to two tylenol", "gave tylenol 5 to 10 minutes ago"])(
    "%s is no clock time",
    (line) => {
      expect(specOf(line)?.clock).toBeUndefined();
    },
  );

  test.each([
    ["at 5 to 10", { hour: 9, minute: 55 }],
    ["5 to 10 pm", { hour: 9, minute: 55, meridiem: "pm" }],
    ["a quarter to nine", { hour: 8, minute: 45 }],
    ["five to twelve", { hour: 11, minute: 55 }],
  ])("%s with a clock cue is still a time", (line, clock) => {
    expect(specOf(line)?.clock).toEqual(clock);
  });

  test.each([
    ["gave tylenol yesterday night at 0030", pst("2026-11-18", "00:30")],
    ["gave tylenol this morning at 1200", pst("2026-11-19", "12:00")],
    ["gave tylenol yesterday morning at 2130", pst("2026-11-18", "21:30")],
    ["gave tylenol yesterday evening at 0645", pst("2026-11-18", "06:45")],
  ])("%s: the 24-hour time wins over the part of the day", (line, at) => {
    const r = top(line);
    expect(r.kind).toBe("dose");
    expect(r.actions[0]).toMatchObject({ occurredAt: at });
  });
});

describe("wave 129 review, round 5", () => {
  test.each([
    "gave tylenol five hundred milligrams",
    "walked one hundred steps",
    "walked two hundred steps today",
  ])("%s: a spelled count in hundreds is no clock time", (line) => {
    expect(specOf(line)?.clock).toBeUndefined();
    expect(top(line).actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });

  test.each([
    ["gave tylenol at nineteen hundred", { hour: 19, minute: 0 }],
    ["gave tylenol @ twenty one hundred", { hour: 21, minute: 0 }],
    ["gave tylenol oh eight hundred hours", { hour: 8, minute: 0, meridiem: "am" }],
    ["gave tylenol nineteen hundred hours", { hour: 19, minute: 0 }],
  ])("%s: 'at' before or 'hours' after makes a spelled hundred a time", (line, clock) => {
    expect(specOf(line)?.clock).toEqual(clock);
  });
});

describe("a symptom's part of the day and 24-hour time", () => {
  /** The one part a line reads as: a symptom, its name and when. */
  const symptomOf = (line: string) => {
    const { parts } = parseQuickEntry(line, context);
    expect(parts).toHaveLength(1);
    const r = parts[0]!.readings[0]!;
    expect(r.kind).toBe("symptom");
    expect(r.actions).toHaveLength(1);
    return r.actions[0] as { name: string; occurredAt: string; note?: string | null };
  };

  test.each([
    ["agitated last evening", "Agitat", pst("2026-11-18", "19:00")],
    ["nausea last afternoon", "Nausea", pst("2026-11-18", "14:00")],
    ["Mom was confused yesterday afternoon.", "Confus", pst("2026-11-18", "14:00")],
    ["On Tuesday evening she was nauseated.", "Nause", pst("2026-11-17", "19:00")],
    ["confusion 0300", "Confusion", pst("2026-11-19", "03:00")],
    ["0300 confusion", "Confusion", pst("2026-11-19", "03:00")],
    ["dizzy 1530 hrs", "Dizz", pst("2026-11-18", "15:30")],
    ["dizzy 1530 hours", "Dizz", pst("2026-11-18", "15:30")],
    ["At three o'clock this morning she was confused.", "Confus", pst("2026-11-19", "03:00")],
    ["cough this am", "Cough", pst("2026-11-19", "08:00")],
    ["coughing in the night", "Cough", pst("2026-11-18", "22:00")],
  ])("%s", (line, name, at) => {
    const symptom = symptomOf(line);
    expect(symptom.name).toMatch(new RegExp(`^${name}[a-z]*$`, "i"));
    expect(symptom.note ?? null).toBeNull();
    expect(symptom.occurredAt).toBe(at);
  });

  test("a dose with a padded four-digit time is given then", () => {
    const r = top("tylenol 0500");
    expect(r.kind).toBe("dose");
    expect(r.actions[0]).toMatchObject({ occurredAt: pst("2026-11-19", "05:00") });
  });

  test.each([
    "nausea 2024",
    "gave tylenol 1000 mg",
    "gave tylenol 500",
    "bp 140/90",
    "dizzy 1530",
    "fever 0100 mg",
  ])("%s has no clock time", (line) => {
    expect(specOf(line)?.clock).toBeUndefined();
    expect(top(line).actions[0]).toMatchObject({ occurredAt: NOW.toISOString() });
  });
});
