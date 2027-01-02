import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { APART, CAN, DRINK, FRONT, PLAIN, PLAIN_SAYS, RUNNING } from "./nutritionPanels.fixture";
import { foodNamer, type FoodName } from "./foodNamed";
import { isDrunk } from "./nutritionFacts";
import { nutritionTarget, packageVolume, volumeGuesses } from "./nutritionTarget";
import { NOT_TURNED, turnReading, turnStep, type TurnState } from "./turn";

const LISTED: readonly FoodName[] = [
  { name: "Crunch", item: "food" },
  { name: "Soda", item: "drink", said: ["Cola"] },
];
const target = nutritionTarget(foodNamer(LISTED));
const photo = (lines: readonly ScanLine[]) => {
  const text = { lines, barcodes: [], seen: true as const };
  return target.toDraft(target.read(text), text);
};

describe("a food's photos", () => {
  it("give the panel's numbers with their rows, and never a name from it", () => {
    const draft = photo(PLAIN);
    expect(draft).toMatchObject({
      name: null,
      panel: true,
      item: "food",
      calories: { amount: 230, row: "Calories 230" },
      nutrients: { addedSugars: { amount: 10, row: "Includes 10g Added Sugars 20%" } },
    });
    expect(Object.keys(draft.nutrients)).toHaveLength(Object.keys(PLAIN_SAYS).length - 1);
    expect(photo(DRINK).item).toBe("drink");
  });

  it("take a sauce served by the spoon for a food, whatever that is in mL", () => {
    expect(photo(RUNNING)).toMatchObject({ item: "food", serving: { text: "2 tsp (10mL)" } });
    expect(["3 cdas (45 mL)", "2tsp(10mL)"].map(isDrunk)).toEqual([false, false]);
    expect(isDrunk("1 taza (240 mL)")).toBe(true);
  });

  it("give the front's words for the name, which is only ever a food we know", () => {
    expect(
      nutritionTarget().toDraft({ values: {}, unsure: [] }, { lines: FRONT, barcodes: [] }).name,
    ).toEqual({
      text: "",
      rows: ["OAT & HONEY", "CRUNCH"],
      guesses: ["Oat & Honey Crunch", "Oat & Honey", "Crunch"],
    });
    expect(photo(FRONT)).toMatchObject({
      name: { text: "Crunch", rows: ["OAT & HONEY", "CRUNCH"] },
      panel: false,
      nutrients: {},
    });
  });

  it("are one draft in either order", () => {
    const [front, panel] = [photo(FRONT), photo(PLAIN)];
    expect(target.join!(front, panel)).toEqual({ ...panel, name: front.name });
    expect(target.join!(panel, front)).toEqual({ ...panel, name: front.name });
  });
});

describe("a food's package before the moving camera", () => {
  type Key =
    Parameters<typeof target.toDraft>[0]["values"] extends Partial<Record<infer K, string>> ? K : never;
  /** So many looks at each side, a moment apart. */
  const turned = (...sides: readonly (readonly [lines: readonly ScanLine[], looks: number])[]) => {
    let state: TurnState<Key> = NOT_TURNED;
    let at = 0;
    for (const [lines, looks] of sides)
      for (let i = 0; i < looks; i++, at += 500) {
        const text = { lines, barcodes: [] };
        state = turnStep(target.turn!, state, {
          at,
          words: 9,
          look: target.turn!.look(text, target.read(text)),
        });
      }
    const { reading, ...turn } = turnReading(target.turn!, state);
    return { turn, draft: target.toDraft(reading, { lines: [], barcodes: [] }, turn) };
  };
  const without = (word: string) => PLAIN.filter(({ text }) => !text.includes(word));
  const misread = (from: string, to: string) =>
    PLAIN.map((line) => ({ ...line, text: line.text.replace(from, to) }));

  it("takes no photo of a panel read whole in two looks, and asks about none of its numbers", () => {
    expect(turned([PLAIN, 1]).turn.food?.enough).toBe(false);
    const { turn, draft } = turned([PLAIN, 9]);
    expect(turn).toMatchObject({ food: { enough: true } });
    expect(turn.photo).toBeUndefined();
    expect(draft.calories).toEqual({ amount: 230, row: "Calories 230" });
    expect(JSON.stringify(draft)).not.toContain("doubt");
  });

  it.each([
    ["a nutrient never seen", [[without("Potassium"), 9]]],
    ["a unit misread", [[misread("Sodium 1,160mg", "Sodium 1,160g"), 9]]],
    [
      "another number in one look",
      [
        [misread("Protein 3.5g", "Protein 35g"), 1],
        [PLAIN, 9],
      ],
    ],
    ["no heading", [[PLAIN.slice(1), 9]]],
    ["doubted rows", [[APART, 9]]],
  ] as const)("wants the photo for %s", (_, sides) => {
    const { turn } = turned(...sides);
    expect(turn.food?.enough).toBe(false);
    expect(turn.photo).toBe(true);
  });

  it("takes what the panel says it has none of as read", () => {
    const small = [
      ...without("Potassium"),
      { text: "Not a significant source of potassium.", box: { x: 0.1, y: 0.7, width: 0.5, height: 0.02 } },
    ];
    expect(turned([small, 2]).turn.food?.enough).toBe(true);
  });

  it("has what the looks read otherwise as more to pick, and a photo in doubt what was read before it", () => {
    const { draft } = turned([misread("Protein 3.5g", "Protein 35g"), 1], [PLAIN, 2]);
    expect(draft.nutrients.protein).toMatchObject({ amount: 3.5, doubt: true, rivals: [35] });
    expect(draft.nutrients.iron!.rivals).toBeUndefined();

    const unsure = photo([
      ...misread("Protein 3.5g", "Protein 3.59").filter(({ text }) => !/^(?:230|Serving size)/.test(text)),
    ]);
    const joined = target.join!(draft, unsure);
    expect(joined.nutrients.protein).toMatchObject({ amount: null, doubt: true, rivals: [3.5, 3.59, 35] });
    expect(joined.calories).toMatchObject({ amount: null, doubt: true, rivals: [230] });
    expect(joined.serving).toMatchObject({ text: "2/3 cup (55g)", doubt: true });
    // A sure photo stands alone.
    expect(target.join!(draft, photo(PLAIN)).nutrients.protein).toEqual({ amount: 3.5, row: "Protein 3.5g" });
  });

  it("offers what one look itself doubted, and what an unread amount may be", () => {
    const twice = [
      { text: "Nutrition Facts" },
      { text: "Calories 5, Sodium 190mg, Total Fat 89, Protein 1g, Sodium 380mg, Iron 0mg" },
    ];
    const read = { text: "Calories 5, Sodium 190mg, Total Fat 7mg, Protein 1g, Sodium 380mg, Iron 0mg" };
    const { nutrients } = turned([twice, 2], [[twice[0]!, read], 1]).draft;
    expect(nutrients.sodium).toMatchObject({ amount: 190, doubt: true, rivals: [380] });
    expect(nutrients.totalFat).toMatchObject({ amount: 7, doubt: true, rivals: [8, 89] });
  });

  it("asks about a nutrient read before that the photo has no row for, but for one it says there is none of", () => {
    const { draft } = turned([PLAIN, 2]);
    const joined = target.join!(draft, photo(without("Potassium")));
    expect(joined.nutrients.potassium).toMatchObject({
      amount: null,
      doubt: true,
      rivals: [draft.nutrients.potassium!.amount],
    });
    // A row whose amount was never read is asked too.
    const unread = turned([misread("Potassium 235mg 6%", "Potassium 6%"), 2]).draft;
    const seen = {
      ...unread,
      nutrients: { ...unread.nutrients, potassium: { amount: null, row: "Potassium 6%" } },
    };
    expect(target.join!(seen, photo(without("Potassium"))).nutrients.potassium).toMatchObject({
      amount: null,
      doubt: true,
    });
    const none = {
      text: "Not a significant source of potassium.",
      box: { x: 0.1, y: 0.7, width: 0.5, height: 0.02 },
    };
    expect(target.join!(draft, photo([...without("Potassium"), none])).nutrients.potassium).toBeUndefined();
  });

  it("keeps a panel read whole, whatever a later look at it misreads", () => {
    const { turn, draft } = turned([PLAIN, 2], [misread("230", "280"), 3]);
    expect(turn.food?.enough).toBe(true);
    expect(draft.calories?.amount).toBe(230);
  });

  const line = (text: string, y: number, height = 0.05): ScanLine => ({
    text,
    box: { x: 0.2, y, width: 0.4, height },
  });
  const COLA = [line("MADE-UP COLA", 0.2, 0.1), line("12 FL OZ (355 mL)", 0.8, 0.02)];

  it("takes a can's size from its front, which makes it a drink", () => {
    const { draft } = turned([CAN, 3], [COLA, 3]);
    expect(draft).toMatchObject({ item: "drink", name: { text: "Soda" }, serving: { text: "1 can" } });
    expect(packageVolume(draft)).toBe(355);
    // The front in view for one look may be cut.
    expect(packageVolume(turned([CAN, 3], [COLA, 1]).draft)).toBeNull();
  });

  it("never takes it over a printed serving, a weight or for one of several", () => {
    const of = (from: string, to: string) =>
      turned([CAN.map((one) => ({ ...one, text: one.text.replace(from, to) })), 3], [COLA, 3]).draft;
    expect(packageVolume(of("1 can", "8 fl oz (240 mL)"))).toBeNull();
    expect(packageVolume(of("1 can", "1 bowl (90g)"))).toBeNull();
    expect(packageVolume(of("1 serving per", "12 servings per"))).toBeNull();
    const pack = [line("MADE-UP COLA", 0.2, 0.1), line("12 CANS, 12 FL OZ (355 mL) EACH", 0.8, 0.02)];
    expect(packageVolume(turned([CAN, 3], [pack, 3]).draft)).toBeNull();
  });

  it("guesses what one serving holds by its measure, its container or its share of the front's size", () => {
    const of = (text: string, servingsPerContainer: number, volume = 1000) =>
      volumeGuesses({ serving: { text }, servingsPerContainer, net: { volume, row: "" } });
    expect(of("1 cup", 4)).toEqual([240]);
    expect(of("1 glass", 4)).toEqual([250]);
    expect(of("1 can", 12, 355)).toEqual([355]);
    expect(volumeGuesses({ serving: { text: "1 can" }, sizes: [355, 335] })).toEqual([355, 335]);
    expect(volumeGuesses({ serving: { text: "1 can" } })).toEqual([]);
  });
});
