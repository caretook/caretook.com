import type { PrintedTimeline } from "./printedSheet";

import { describe, expect, it } from "vitest";
import { UNIT_OPTIONS, VITAL_TYPES, VITALS } from "../timeline/vitals";
import { PRINTED_CHECK_IN_PARTS, printedSheetCreateZSchema } from "./printedSheet";

// What a printed sheet's record may hold: any number of symptoms, vitals and
// check-ins, each named once. All data is fictional.

const uuid = (n: number) => `4b7d2e90-6c1a-4e8f-9b35-1d0a7c3fe${String(n).padStart(3, "0")}`;
const checkIns = (count: number, parts: PrintedTimeline["sides"][number]["checkIns"][number]["parts"]) =>
  Array.from({ length: count }, () => ({ parts }));
const symptoms = (count: number): PrintedTimeline["symptoms"] =>
  Array.from({ length: count }, (_, i) => ({
    typeId: i ? uuid(i) : null,
    name: `Symptom ${i + 1}`,
    box: i === count - 1 ? "scale" : "square",
  }));
const TODAY: PrintedTimeline = {
  locale: "es",
  people: [{ userId: uuid(1), initials: "AL1" }],
  symptoms: symptoms(5),
  vitals: [
    { type: "bloodPressure", unit: null },
    { type: "temperature", unit: "f" },
    { type: "spo2", unit: null },
    { type: "sleep", unit: null },
  ],
  sides: [
    { side: "front", checkIns: checkIns(3, [...PRINTED_CHECK_IN_PARTS]), handoff: true, newTodos: 3 },
    { side: "back", checkIns: checkIns(4, [...PRINTED_CHECK_IN_PARTS]), handoff: false, newTodos: 0 },
  ],
};
const ALL_VITALS: PrintedTimeline["vitals"] = VITAL_TYPES.map((type) => {
  const measure = VITALS[type].fields.flatMap(({ unit }) => (typeof unit === "string" ? [unit] : []))[0];
  return { type, unit: measure ? UNIT_OPTIONS[measure][0] : null };
});

const sheet = (kind: string, shown: unknown, more: Record<string, unknown> = {}) =>
  printedSheetCreateZSchema.safeParse({
    id: uuid(900),
    groupId: uuid(901),
    code: "7KQ4M2XP",
    layoutVersion: 2,
    kind,
    shown,
    ...more,
  }).success;
const timeline = (change: Partial<PrintedTimeline> = {}) => sheet("timeline", { ...TODAY, ...change });
const todos = (rows: number, sheets = 1) =>
  sheet("todos", {
    locale: "en",
    people: [],
    sheets: Array.from({ length: sheets }, () => ({
      rows: Array.from({ length: rows }, (_, i) => ({ todoId: uuid(i), top: 100 + i, height: 75.6 })),
      newTodosTop: null,
    })),
  });

describe("a printed sheet's record", () => {
  it("takes today's Timeline and to-do sheets", () => {
    expect(timeline()).toBe(true);
    expect(todos(14, 3)).toBe(true);
    expect(todos(0)).toBe(true);
  });

  it.each<[string, Partial<PrintedTimeline>]>([
    [
      "no symptoms, no vitals, 5 check-ins",
      {
        symptoms: [],
        vitals: [],
        sides: [{ side: "front", checkIns: checkIns(5, ["when", "nutrition"]), handoff: false, newTodos: 0 }],
      },
    ],
    ["6 symptoms and no vitals", { symptoms: symptoms(6), vitals: [] }],
    ["every vital and no symptoms", { symptoms: [], vitals: ALL_VITALS }],
    [
      "one check-in on a side",
      { sides: [{ side: "back", checkIns: checkIns(1, ["when", "vitals"]), handoff: false, newTodos: 1 }] },
    ],
    ["nobody to tick", { people: [] }],
  ])("takes a Timeline with %s", (_, change) => {
    expect(timeline(change)).toBe(true);
  });

  it("refuses a vital twice, one the app has not, and another measure's unit", () => {
    const [pressure, temperature] = TODAY.vitals as [
      PrintedTimeline["vitals"][number],
      PrintedTimeline["vitals"][number],
    ];
    expect(timeline({ vitals: [temperature, { ...temperature, unit: "c" }] })).toBe(false);
    expect(timeline({ vitals: [{ type: "mood" as "sleep", unit: null }] })).toBe(false);
    expect(timeline({ vitals: [{ ...temperature, unit: "kg" }] })).toBe(false);
    expect(timeline({ vitals: [{ ...temperature, unit: null }] })).toBe(false);
    expect(timeline({ vitals: [{ ...pressure, unit: "c" }] })).toBe(false);
  });

  it("refuses another kind's shape, an unknown key, a side twice or none, and lists past their caps", () => {
    expect(sheet("todos", TODAY)).toBe(false);
    expect(sheet("weekly", TODAY)).toBe(false);
    expect(sheet("timeline", { ...TODAY, note: "Slept well" })).toBe(false);
    expect(timeline({ sides: [] })).toBe(false);
    expect(timeline({ sides: [TODAY.sides[0]!, TODAY.sides[0]!] })).toBe(false);
    expect(timeline({ symptoms: symptoms(41) })).toBe(false);
    expect(todos(61)).toBe(false);
    // Each list within its cap, and all of it too large.
    expect(todos(60, 200)).toBe(false);
  });

  it("refuses a code that isn't 8 of the alphabet", () => {
    for (const code of ["7KQ4M2X", "7KQ4M2XP-B", "7KQ4M2X0", "7kq4m2xp"])
      expect(sheet("timeline", TODAY, { code }), code).toBe(false);
  });
});
