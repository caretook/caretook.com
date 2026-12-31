import type { UnitChoices } from "@caretook/data/schema";
import type { DaySummary, SummaryEntry } from "./daySummary";

import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  daySummary as summarize,
  summariesByDay as summarizeDays,
  summaryLabel,
  summaryText,
} from "./daySummary";
import { baselineStart, shiftDayKey } from "../../../../lib/timeline/timelineDays";

/** A summary with every part in one list (`parts`), the expanded lines' in order. */
const withParts = (summary: DaySummary) => ({ ...summary, parts: summary.lines.flatMap((l) => l.parts) });
const daySummary = (...args: Parameters<typeof summarize>) => withParts(summarize(...args));
const summariesByDay = (...args: Parameters<typeof summarizeDays>) =>
  new Map([...summarizeDays(...args)].map(([day, summary]) => [day, withParts(summary)]));

const LA = "America/Los_Angeles";
const UNITS: UnitChoices = { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" };
const NAMES: Record<string, string> = { ann: "Ann Lee", sam: "Sam Okafor" };
const context = { units: UNITS, nameOf: (id: string) => NAMES[id] ?? "Former member" };

/** A loosely typed entry: rows can hold readings this build doesn't know. */
const base = (kind: SummaryEntry["kind"], occurredAt: string, createdBy = "ann", extra: object = {}) =>
  ({ kind, occurredAt, title: null, details: null, createdBy, cancelledAt: null, ...extra }) as SummaryEntry;
const bp = (at: string, systolic: number, diastolic: number, by = "ann") =>
  base("vital", at, by, { details: { readings: [{ type: "bloodPressure", systolic, diastolic }] } });
const hr = (at: string, value: number) =>
  base("vital", at, "ann", { details: { readings: [{ type: "heartRate", value }] } });
const symptom = (at: string, name: string, severity: number | null = null, by = "ann") =>
  base("symptom", at, by, { details: { name, severity } });
const event = (at: string, title: string | null, cancelledAt: string | null = null) =>
  base("event", at, "ann", { title, cancelledAt });
const food = (at: string, energy?: number, by = "ann") =>
  base("nutrition", at, by, { details: { item: "food", portion: "all", energy } });
const drink = (at: string, volume: number, energy?: number) =>
  base("nutrition", at, "ann", { details: { item: "drink", volume, energy } });
const note = (at: string, by = "ann") => base("note", at, by);
const dose = (at: string, by = "sam") =>
  base("dose", at, by, { details: { medicationId: "m", status: "given" } });

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

const DAY = "2026-11-18T18:00:00Z";
const BEFORE = "2026-11-15T18:00:00Z";

describe("daySummary", () => {
  it("is empty for an empty day", () => {
    expect(daySummary([], [], context)).toEqual({ parts: [], highlights: [], lines: [] });
  });

  it("is empty for a day of doses only (doses aren't summarised)", () => {
    expect(daySummary([dose(DAY)], [], context).parts).toEqual([]);
  });

  it("is empty for a day of notes only (notes aren't summarised)", () => {
    expect(daySummary([note(DAY), note(DAY, "sam")], [], context).parts).toEqual([]);
  });

  it("sums up vitals, symptoms, events and who logged, in that order (notes count only as logging)", () => {
    const day = [
      note("2026-11-18T22:00:00Z", "sam"),
      bp("2026-11-18T20:00:00Z", 141, 88),
      event("2026-11-18T19:00:00Z", "Fell in bathroom"),
      symptom("2026-11-18T18:30:00Z", "Pain", 6, "sam"),
      note("2026-11-18T18:10:00Z"),
      bp("2026-11-18T17:00:00Z", 128, 80),
      note("2026-11-18T16:00:00Z"),
      dose("2026-11-18T15:00:00Z", "ann"),
    ];
    const baseline = [bp(BEFORE, 125, 78), bp(BEFORE, 138, 86)];
    const summary = daySummary(day, baseline, context);
    expect(summaryText(summary.parts)).toBe(
      "BP 128–141/80–88 ↑ · Pain 6 (new) · Fell in bathroom · Ann, Sam",
    );
    expect(summary.parts[0]).toMatchObject({ direction: "up", directionLabel: "higher than last week" });
    expect(summaryLabel(summary.parts)).toBe(
      "BP 128–141/80–88, higher than last week; Pain 6 (new); Fell in bathroom; Ann, Sam",
    );
    expect(summary.lines.map((l) => l.label)).toEqual(["Vitals", "Symptoms", "Events", "Logged by"]);
  });

  it("highlights vitals with an arrow, new or severe symptoms, and events; not who logged", () => {
    const day = [
      bp(DAY, 150, 90),
      hr(DAY, 70),
      symptom(DAY, "Cough", 2),
      symptom(DAY, "Nausea", 5),
      symptom(DAY, "Rash", 1),
      event(DAY, "PT visit"),
    ];
    const baseline = [
      bp(BEFORE, 120, 80),
      hr(BEFORE, 64),
      hr(BEFORE, 80),
      symptom(BEFORE, "Cough"),
      symptom(BEFORE, "Nausea"),
    ];
    const summary = daySummary(day, baseline, context);
    expect(summaryText(summary.parts)).toBe(
      "BP 150/90 ↑ · HR 70 bpm · Nausea 5 · Cough 2 · Rash 1 (new) · PT visit · Ann",
    );
    // HR is within last week, Cough is old and mild: left out.
    expect(summaryText(summary.highlights)).toBe("BP 150/90 ↑ · Nausea 5 · Rash 1 (new) · PT visit");
  });

  it("has no highlights on an unremarkable day", () => {
    const summary = daySummary(
      [hr(DAY, 70), symptom(DAY, "Cough", 2)],
      [hr(BEFORE, 64), hr(BEFORE, 80), symptom(BEFORE, "Cough")],
      context,
    );
    expect(summary.parts).not.toEqual([]);
    expect(summary.highlights).toEqual([]);
  });

  it("marks a symptom new only when the baseline didn't have it (any case or spacing)", () => {
    // The latest spelling names it: "Pain" was logged after "pain".
    const day = [
      symptom(DAY, "Nausea", 3),
      symptom("2026-11-18T19:00:00Z", "Pain", 4),
      symptom(DAY, "pain", 7),
    ];
    const summary = daySummary(day, [symptom(BEFORE, "  NAUSEA ")], context);
    // Highest severity first, and the highest severity of each.
    expect(summaryText(summary.parts)).toBe("Pain 7 (new) · Nausea 3 · Ann");
  });

  it('treats "Knee pain" and "knee pain" as one symptom, for highest severity and (new)', () => {
    const day = [symptom(DAY, "Knee pain", 6), symptom("2026-11-18T19:00:00Z", "knee  pain", 3)];
    // One part, its highest severity, named as last written; not new against "KNEE PAIN".
    expect(summaryText(daySummary(day, [symptom(BEFORE, "KNEE PAIN")], context).parts)).toBe(
      "knee pain 6 · Ann",
    );
    expect(summaryText(daySummary(day, [], context).parts)).toBe("knee pain 6 (new) · Ann");
  });

  it("shows a symptom with no severity by name", () => {
    expect(summaryText(daySummary([symptom(DAY, "Dizzy")], [], context).parts)).toBe("Dizzy (new) · Ann");
  });

  it("leaves cancelled events out, and names an untitled event", () => {
    const day = [event(DAY, "Dialysis", DAY), event(DAY, null), event(DAY, "Walk")];
    expect(summaryText(daySummary(day, [], context).parts)).toBe("Event · Walk · Ann");
  });

  it("gives a type absent from the baseline an arrow only in the unusual band", () => {
    expect(daySummary([hr(DAY, 72)], [], context).parts[0]).toEqual({ kind: "vital", text: "HR 72 bpm" });
    expect(daySummary([hr(DAY, 72)], [bp(BEFORE, 120, 80)], context).parts[0]!.direction).toBeUndefined();
    expect(daySummary([bp(DAY, 190, 95)], [], context).parts[0]).toMatchObject({
      text: "BP 190/95",
      direction: "up",
      directionLabel: "unusually high",
    });
    expect(daySummary([hr(DAY, 35)], [], context).parts[0]).toMatchObject({ direction: "down" });
  });

  it("puts the unusual band before the baseline, and points down below the baseline", () => {
    // Within last week's range of highs, but unusual: still up.
    expect(daySummary([bp(DAY, 185, 90)], [bp(BEFORE, 190, 92)], context).parts[0]!.direction).toBe("up");
    expect(daySummary([hr(DAY, 58)], [hr(BEFORE, 64), hr(BEFORE, 80)], context).parts[0]).toMatchObject({
      direction: "down",
      directionLabel: "lower than last week",
    });
    // Within the baseline: no arrow. Both above and below it: no arrow either.
    expect(
      daySummary([hr(DAY, 70)], [hr(BEFORE, 64), hr(BEFORE, 80)], context).parts[0]!.direction,
    ).toBeUndefined();
    expect(
      daySummary([hr(DAY, 60), hr(DAY, 90)], [hr(BEFORE, 64), hr(BEFORE, 80)], context).parts[0]!.direction,
    ).toBeUndefined();
  });

  it("shows readings in the viewer's units, and counts bowel movements", () => {
    const temp = base("vital", DAY, "ann", { details: { readings: [{ type: "temperature", value: 37 }] } });
    const bm = (bristol: number | null) =>
      base("vital", DAY, "ann", { details: { readings: [{ type: "bowelMovement", bristol }] } });
    expect(daySummary([temp], [], context).parts[0]!.text).toBe("Temp 98.6 °F");
    expect(daySummary([temp], [], { ...context, units: { ...UNITS, temperature: "c" } }).parts[0]!.text).toBe(
      "Temp 37 °C",
    );
    expect(daySummary([bm(4), bm(6), bm(null)], [], context).parts[0]!.text).toBe("BM ×3 type 4–6");
  });

  it("skips readings this build doesn't know", () => {
    const odd = base("vital", DAY, "ann", { details: { readings: [{ type: "mood", value: 3 }] } });
    expect(daySummary([odd], [], context).parts).toEqual([]);
  });

  it("uses full names when two authors share a first name", () => {
    const names = { a: "Sam Lee", b: "Sam Okafor", c: "Ann Lee" };
    const ctx = { units: UNITS, nameOf: (id: string) => names[id as keyof typeof names] };
    const day = [event(DAY, "Walk"), note(DAY, "a"), note(DAY, "b"), note(DAY, "c")].map((e, i) =>
      i === 0 ? { ...e, createdBy: "a" } : e,
    );
    expect(daySummary(day, [], ctx).lines.at(-1)!.parts[0]!.text).toBe("Sam Lee, Sam Okafor, Ann");
  });
});

describe("food and drink", () => {
  it("come after symptoms and before events, and stand out", () => {
    const day = [event(DAY, "Walk"), drink(DAY, 1200, 250), food(DAY, 600), symptom(DAY, "Pain", 6)];
    const summary = daySummary(day, [], context);
    expect(summaryText(summary.highlights)).toBe(
      "Pain 6 (new) · Drinks about 1200\u00a0mL · About 850\u00a0kcal · Walk",
    );
    expect(summary.lines.map((l) => l.label)).toEqual(["Symptoms", "Food and drink", "Events", "Logged by"]);
  });

  it("give a day of nothing else a line and its author", () => {
    const summary = daySummary([food(DAY, 600, "sam")], [], context);
    expect(summaryText(summary.highlights)).toBe("About 600\u00a0kcal");
    expect(summaryText(summary.parts)).toBe("About 600\u00a0kcal · Sam");
  });

  it("say how many calories are missing in the line only when nothing else stands out", () => {
    const alone = daySummary([food(DAY), food(DAY)], [], context);
    expect(summaryText(alone.highlights)).toBe("Calories missing on 2 of 2");
    const beside = daySummary([food(DAY), food(DAY), event(DAY, "Walk")], [], context);
    expect(summaryText(beside.highlights)).toBe("Walk");
    expect(summaryText(beside.parts)).toBe("Calories missing on 2 of 2 · Walk · Ann");
  });

  it("skip an entry whose details are gone", () => {
    expect(daySummary([base("nutrition", DAY)], [], context).parts).toEqual([]);
  });

  it("are so far today, and not on another day", () => {
    const today = "2026-11-18";
    const days = summariesByDay([food(DAY, 600), food(BEFORE, 500)], [today, "2026-11-15"], LA, {
      ...context,
      today,
    });
    expect(days.get(today)!.lines[0]!.label).toBe("Food and drink so far");
    expect(days.get("2026-11-15")!.lines[0]!.label).toBe("Food and drink");
  });
});

describe("symptom rating", () => {
  const rated = (entries: SummaryEntry[], baseline: SummaryEntry[] = [], words?: typeof SPANISH) => {
    const part = daySummary(entries, baseline, { ...context, words }).parts.find(
      (p) => p.kind === "symptom",
    )!;
    return { part, at: part.rating ? part.text.slice(part.rating.start) : undefined };
  };

  it("points at the score in the text, in English and Spanish", () => {
    for (const words of [undefined, SPANISH]) {
      const { part, at } = rated([symptom(DAY, "Cough", 6)], [], words);
      expect(part.rating?.value).toBe(6);
      expect(at?.startsWith("6")).toBe(true);
    }
  });

  it("points at the last 7 for a symptom named Pain 7 rated 7", () => {
    const { part } = rated([symptom(DAY, "Pain 7", 7)], [symptom(BEFORE, "Pain 7")]);
    expect(part.text).toBe("Pain 7 7");
    expect(part.rating).toEqual({ value: 7, start: 7 });
  });

  it("has a rating for 0, none when unrated, and the highest when logged twice", () => {
    expect(rated([symptom(DAY, "Cough", 0)]).part.rating?.value).toBe(0);
    expect(rated([symptom(DAY, "Cough")]).part.rating).toBeUndefined();
    const twice = [symptom(DAY, "Cough", 3), symptom("2026-11-18T19:00:00Z", "Cough", 8)];
    expect(rated(twice).part.rating?.value).toBe(8);
  });
});

describe("summariesByDay", () => {
  it("compares each day with the 7 days before it, by calendar day across a DST change", () => {
    // Clocks went back in Los Angeles on Sunday, Nov 1 2026.
    const entries = [
      symptom("2026-11-06T02:00:00Z", "Cough"), // Nov 5, 19:00 PDT... baseline for Nov 8 and Nov 12
      symptom("2026-11-01T07:30:00Z", "Cough"), // 00:30 PDT on Nov 1
      symptom("2026-11-02T07:30:00Z", "Rash"), // 23:30 PST on Nov 1
      symptom("2026-10-25T19:00:00Z", "Rash"), // Oct 25: 7 days before Nov 1
      symptom("2026-10-24T19:00:00Z", "Cough"), // Oct 24: 8 days before Nov 1, outside
    ];
    const days = summariesByDay(entries, ["2026-11-01", "2026-11-05"], LA, context);
    expect(summaryText(days.get("2026-11-01")!.parts)).toBe("Cough (new) · Rash · Ann");
    expect(summaryText(days.get("2026-11-05")!.parts)).toBe("Cough · Ann");
  });

  it("gives a day with nothing in it an empty summary", () => {
    expect(summariesByDay([], ["2026-11-18"], LA, context).get("2026-11-18")).toEqual({
      parts: [],
      highlights: [],
      lines: [],
    });
  });
});

describe("day keys", () => {
  it("shifts by calendar days and starts the baseline early enough for any zone", () => {
    expect(shiftDayKey("2026-11-01", -7)).toBe("2026-10-25");
    expect(shiftDayKey("2026-03-08", 1)).toBe("2026-03-09");
    expect(baselineStart("2026-11-18")).toBe("2026-11-10T00:00:00.000Z");
  });
});
