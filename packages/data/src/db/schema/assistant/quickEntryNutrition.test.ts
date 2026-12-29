import { describe, expect, test } from "vitest";
import { logNutritionActionZSchema, nutritionDetailsOf } from "./assistantActions";
import { parseQuickEntry } from "./quickEntry";
import { QUICK_ENTRY_GUIDE_CONTEXT } from "./quickEntryGuide";

// Jot's food and drink lines: what the reader makes of them, and the action
// shape the runners write from.

/** Thursday, Nov 19, 2026, 16:00 in Los Angeles. */
const context = { ...QUICK_ENTRY_GUIDE_CONTEXT, now: new Date("2026-11-20T00:00:00Z") };
const at = "2026-11-20T00:00:00.000Z";
const lead = (line: string) => parseQuickEntry(line, context).parts.map((part) => part.readings[0]!);

describe("reading food and drink", () => {
  test.each([
    ["ate half lunch", { item: "food", portion: "half", energy: null, title: "lunch" }],
    ["ate all of dinner 600 kcal", { item: "food", portion: "all", energy: 600, title: "dinner" }],
    ["drank 240 ml milk 150 calories", { item: "drink", volume: 240, energy: 150, title: "milk" }],
    ["200 ml juice", { item: "drink", volume: 200, title: "juice" }],
    ["juice 200 ml", { item: "drink", volume: 200, title: "juice" }],
    ["about 200 ml juice", { item: "drink", volume: 200, title: "juice" }],
  ])("%s", (line, read) => {
    const [reading] = lead(line);
    expect(reading).toMatchObject({ kind: "nutrition", warnings: [] });
    expect(reading!.actions).toEqual([{ type: "logNutrition", ...read, note: null, occurredAt: at }]);
  });

  test("a drink in fl oz is stored in mL", () => {
    const [reading] = lead("drank 8 oz water");
    expect(reading!.kind).toBe("nutrition");
    expect(reading!.actions[0]).toMatchObject({ item: "drink", title: "water" });
    const { volume } = reading!.actions[0] as { volume: number };
    expect(Math.round(volume)).toBe(237);
  });

  test("other words after a drink's calories stay its note, or one of their own past a comma", () => {
    const milk = { volume: 240, energy: 150, title: "milk" };
    const [together] = lead("drank 240 ml milk 150 calories with breakfast");
    expect(together!.actions).toEqual([expect.objectContaining({ ...milk, note: "with breakfast" })]);
    const [drink, note] = lead("drank 240 ml milk 150 calories, with breakfast");
    expect(drink!.actions).toEqual([expect.objectContaining({ ...milk, note: null })]);
    expect(note!.actions).toEqual([expect.objectContaining({ type: "addNote", title: "with breakfast" })]);
  });

  test("calories alone make no drink", () => {
    expect(lead("drank milk 150 calories").map((r) => r.kind)).not.toContain("nutrition");
  });

  test("an amount a vital reads stays the vital's", () => {
    expect(lead("urine 200 ml").map((r) => r.kind)).toEqual(["vital"]);
  });

  test.each(["vomited 200 ml", "threw up 200 ml", "diarrhea 300 ml", "200 ml vomit", "drained 50 ml"])(
    "%s: a bare amount after another verb, or with a symptom, isn't a drink",
    (line) => {
      expect(lead(line).map((r) => r.kind)).not.toContain("nutrition");
    },
  );

  test.each(["gave 15 ml lactulose", "gave 60 ml water via peg"])(
    "%s: a dose of a medication not on the list isn't a drink",
    (line) => {
      expect(lead(line).map((r) => r.kind)).not.toContain("nutrition");
    },
  );

  test("forced with nothing to read, it's a note that says why", () => {
    const [reading] = lead("f: soup");
    expect(reading!.kind).toBe("note");
    expect(reading!.warnings).toEqual([
      { message: "Couldn't read a nutrition in this, so it's a note.", blocking: false },
    ]);
  });

  test("a food or drink lifts out of a mixed line, the rest a note", () => {
    expect(lead("drank 300 ml water, slept well").map((r) => r.kind)).toEqual(["nutrition", "note"]);
  });

  test("an amount over the limit blocks its card", () => {
    expect(lead("drank 9000 ml water")[0]!.warnings).toEqual([
      { message: "A drink can be at most 5,000 mL.", blocking: true },
    ]);
    expect(lead("drank 240 ml milk 9000 calories")[0]!.warnings).toEqual([
      { message: "Calories can be at most 5,000 kcal.", blocking: true },
    ]);
  });
});

describe("logNutrition", () => {
  const ok = (input: unknown) => logNutritionActionZSchema.safeParse(input).success;
  const base = { type: "logNutrition", occurredAt: at };

  test("a food and a drink parse", () => {
    expect(ok({ ...base, item: "food", portion: "half", energy: 600, title: "lunch" })).toBe(true);
    expect(ok({ ...base, item: "drink", volume: 240, note: "with ice" })).toBe(true);
  });

  test("the entry keeps every total given, and has no key for one that wasn't", () => {
    const detailsOf = (input: object) =>
      nutritionDetailsOf(logNutritionActionZSchema.parse({ ...base, ...input }));
    const totals = { energy: 150, nutrients: { sodium: 0, protein: 8 }, serving: "1 cup", servings: 1.5 };
    const food = { item: "food", portion: "half" };
    const drink = { item: "drink", volume: 240 };
    for (const item of [food, drink])
      expect(detailsOf({ ...item, ...totals })).toEqual({ ...item, ...totals });
    const none = { energy: null, nutrients: {} };
    expect(Object.keys(detailsOf({ ...food, ...none }))).toEqual(["item", "portion", "energy"]);
    expect(Object.keys(detailsOf({ ...drink, ...none }))).toEqual(["item", "volume"]);
  });

  test("vital readings or an amount over the limit are refused", () => {
    expect(ok({ ...base, item: "drink", volume: 240, readings: [{ type: "heartRate", value: 72 }] })).toBe(
      false,
    );
    expect(ok({ ...base, item: "drink", volume: 5001 })).toBe(false);
    expect(ok({ ...base, item: "food", portion: "all", energy: 5001 })).toBe(false);
    expect(ok({ ...base, item: "food", volume: 240 })).toBe(false);
  });
});
