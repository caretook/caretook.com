import type { ScannedNutrition } from "@caretook/data/domain";
import type { FoodField } from "./nutritionCheck";

import { describe, expect, it } from "vitest";
import { DEFAULT_UNITS, nutritionDetailsZSchema } from "@caretook/data/schema";
import { editRow, reviewRows } from "../scan/reviewRows";
import {
  acceptFood,
  checkedFood,
  foodQuestions,
  foodRow,
  foodRules,
  isOffered,
  nearTitles,
  retakenFood,
} from "./nutritionCheck";

// A made-up oat cereal, a can of a made-up drink, and the group's own foods.

const CEREAL: ScannedNutrition = {
  name: { text: "Oat & Honey Crunch", rows: ["OAT & HONEY", "CRUNCH"] },
  item: "food",
  serving: { text: "2/3 cup (55g)", row: "Serving size 2/3 cup (55g)" },
  servingsPerContainer: 6,
  calories: { amount: 230, row: "Calories 230" },
  nutrients: { protein: { amount: 3.5, row: "Protein 3.5g" }, sodium: { amount: 160, row: "Sodium 160mg" } },
  panel: true,
};
const CAN: ScannedNutrition = { ...CEREAL, serving: { text: "1 can", row: "Serving size 1 can" } };
const past = (...titles: string[]) => titles.map((title) => ({ title, amount: null, portion: null }));
const AROUND = {
  titles: {
    food: past("Toast", "Honey Yogurt", "Crunch Bar", "Oat Crunch", "Oatmeal", "Oat Bread"),
    drink: past("Honey Tea"),
  },
  units: DEFAULT_UNITS,
};
const NOW = new Date(2027, 0, 1, 8, 30);

const check = (scanned: ScannedNutrition) => {
  let rows = reviewRows([foodRow(scanned, NOW)], foodRules);
  return {
    say: (key: FoodField, value: string) => {
      rows = editRow(rows, rows[0]!.id, key, value, foodRules, acceptFood);
    },
    row: () => rows[0]!,
    asks: () => foodQuestions(scanned, rows[0]!, AROUND),
    /** What waits for an answer, in order. */
    open: () =>
      foodQuestions(scanned, rows[0]!, AROUND)
        .map(({ key }) => key)
        .filter((key) => rows[0]!.unsure.includes(key)),
    saved: () => checkedFood(rows[0]!),
  };
};

describe("a scanned food's check", () => {
  it("asks what it is and how much, each answer saying what it would save", () => {
    const { asks, open } = check(CEREAL);
    expect(open()).toEqual(["name", "had"]);
    const [name, had] = asks();
    expect(name!.answers.map(({ value }) => value)).toEqual([
      "Oat & Honey Crunch",
      "Honey Yogurt",
      "Crunch Bar",
    ]);
    expect(had!.answers.map(({ value }) => value)).toEqual(["1", "6", "0.5", "2"]);
    expect(had!.answers.map(({ under }) => /\d+ kcal/.exec(under ?? "")?.[0])).toEqual([
      "230 kcal",
      "1380 kcal",
      "115 kcal",
      "460 kcal",
    ]);
  });

  it("offers the whole package only where its servings were read", () => {
    const { servingsPerContainer: _, ...unsaid } = CEREAL;
    const had = check(unsaid)
      .asks()
      .find(({ key }) => key === "had");
    expect(had!.answers.map(({ value }) => value)).toEqual(["1", "0.5", "2"]);
  });

  it("is saved with no name, never without how much, and as what was had", () => {
    const one = check(CEREAL);
    one.say("name", "");
    expect(one.saved()).toBeNull();
    // No number is no answer: it is asked still.
    one.say("had", "some");
    expect(one.open()).toEqual(["had"]);
    one.say("had", "1,5");
    expect(one.open()).toEqual([]);
    expect(one.row().ticked).toBe(true);
    const saved = one.saved()!;
    expect(saved).toEqual({
      at: NOW.toISOString(),
      details: {
        item: "food",
        portion: "all",
        energy: 345,
        nutrients: { protein: 5.25, sodium: 240 },
        serving: "2/3 cup (55g)",
        servings: 1.5,
      },
    });
    expect(nutritionDetailsZSchema.safeParse(saved.details).success).toBe(true);
  });

  it("asks calories in doubt before how much, and saves none nobody confirmed", () => {
    const one = check({ ...CEREAL, calories: { amount: 280, row: "Calories 280", doubt: true } });
    expect(one.open()).toEqual(["name", "calories", "had"]);
    one.say("had", "1");
    expect(one.saved()!.details.energy).toBeUndefined();
    one.say("calories", "230");
    expect(one.saved()!.details.energy).toBe(230);
    // Answered, it is still there to be changed.
    expect(one.asks().map(({ key }) => key)).toContain("calories");
  });

  it("asks a drink's volume where its serving says none, and only while it is a drink", () => {
    const one = check(CAN);
    one.say("had", "2");
    one.say("item", "drink");
    expect(one.open()).toEqual(["name", "volume"]);
    expect(one.saved()).toBeNull();
    one.say("volume", "12 fl oz");
    expect(one.saved()!.details).toMatchObject({ item: "drink", volume: 710, energy: 460 });
    one.say("item", "food");
    expect(one.asks().map(({ key }) => key)).not.toContain("volume");
    expect(one.saved()!.details).toMatchObject({ item: "food" });
  });

  it("asks again how much was had of a drink, where it is more than an entry holds", () => {
    const one = check({ ...CAN, item: "drink", serving: { text: "1 L", row: "Serving size 1 L" } });
    one.say("name", "");
    one.say("had", "12");
    expect(one.open()).toEqual(["had"]);
    expect(one.row().ticked).toBe(false);
    expect(one.asks().find(({ key }) => key === "had")!.says).toBeDefined();
    one.say("had", "2");
    expect(one.open()).toEqual([]);
    expect(one.saved()!.details).toMatchObject({ volume: 2000, servings: 2 });
    // Next to none of it is no drink either, and not too much.
    one.say("had", "0.0001");
    expect(one.open()).toEqual(["had"]);
    expect(one.asks().find(({ key }) => key === "had")!.says).toBeUndefined();
    one.say("had", "2");
    // Too much by what one serving holds: that, put right, settles it too.
    one.say("volume", "4 L");
    expect(one.open()).toEqual(["had"]);
    one.say("volume", "400 mL");
    expect(one.open()).toEqual([]);
    expect(one.saved()!.details).toMatchObject({ volume: 800 });
  });

  it("asks one serving's volume where the printed one is more than an entry holds", () => {
    const one = check({ ...CAN, item: "drink", serving: { text: "12000 mL", row: "Serving size 12000 mL" } });
    one.say("had", "1");
    expect(one.open()).toEqual(["name", "volume"]);
    one.say("volume", "1/0 L");
    expect(one.open()).toEqual(["name", "volume"]);
    one.say("volume", "1200 mL");
    expect(one.saved()!.details).toMatchObject({ volume: 1200 });
  });

  it("asks a total too large for an entry as one that wasn't read", () => {
    const one = check({ ...CEREAL, nutrients: { protein: { amount: 800, row: "Protein 800g" } } });
    one.say("had", "2");
    expect(one.open()).toEqual(["name", "protein"]);
    expect(
      one
        .asks()
        .find(({ key }) => key === "protein")!
        .answers.map(({ value }) => value),
    ).toEqual([""]);
    one.say("protein", "8");
    expect(one.open()).toEqual(["name"]);
    expect(one.saved()!.details.nutrients).toEqual({ protein: 16 });
  });
});

it("a past food is near by a whole word it shares, the most logged first", () => {
  expect(nearTitles(past("Oatmeal", "Oat Bread", "oat & honey crunch"), "Oat & Honey Crunch")).toEqual([
    "Oat Bread",
  ]);
});

describe("a food's panel photographed again from its check", () => {
  it("has the new photo's numbers, and what the person answered as they left it", () => {
    const { say, row } = check({ ...CEREAL, calories: { amount: 20, row: "Calories 20", doubt: true } });
    say("name", "Crunch");
    say("had", "2");
    say("protein", "4 g");
    const photo = {
      ...CEREAL,
      name: null,
      nutrients: { ...CEREAL.nutrients, iron: { amount: 8, row: "Iron 8mg", doubt: true as const } },
    };
    const now = retakenFood(CEREAL, photo, row());
    expect(now.scanned.name).toEqual(CEREAL.name);
    expect(now.row.values).toMatchObject({
      name: "Crunch",
      had: "2",
      calories: "230",
      protein: "4 g",
      iron: "8 mg",
    });
    expect(now.row.unsure).toEqual(["iron"]);
  });
});

it("offers the front's own words as names where no list has one, and keeps them a place beside the group's", () => {
  const front = { text: "", rows: ["CITRUS CRUNCH", "Handcrafted Since"], guesses: ["Citrus Crunch"] };
  const asked = (name: ScannedNutrition["name"]) => check({ ...CEREAL, name }).asks()[0]!;
  expect(asked(front).answers.map(({ value }) => value)).toEqual([
    "Crunch Bar",
    "Oat Crunch",
    "Citrus Crunch",
  ]);
  const alone = asked({ ...front, rows: ["CITRUS TWIST"], guesses: ["Citrus Twist"] });
  expect(alone.answers).toEqual([{ value: "Citrus Twist" }]);
  expect(alone.typed).toBeUndefined();
  // Only ever picked.
  expect(check({ ...CEREAL, name: front }).row().values.name).toBeUndefined();
});

it("a can's size off its front is its amount, asked of nobody; a front of claims alone has its name typed", () => {
  const net = { volume: 355, row: "12 FL OZ (355 mL)" };
  const drink: ScannedNutrition = {
    ...CAN,
    name: { text: "", rows: ["SINCE SMILES"] },
    item: "drink",
    servingsPerContainer: 1,
    net,
  };
  const can = check(drink);
  expect(can.open()).toEqual(["name", "had"]);
  const [name] = can.asks();
  expect(name).toMatchObject({ answers: [], typed: true, printed: "SINCE SMILES" });
  can.say("name", "Fizz");
  can.say("had", "1");
  expect(can.saved()?.details).toMatchObject({ item: "drink", volume: 355 });
  expect(check({ ...drink, servingsPerContainer: 12 }).open()).toContain("volume");
});

describe("a number in doubt", () => {
  const ask = (scanned: ScannedNutrition, key: FoodField, said: [FoodField, string][] = []) => {
    const one = check(scanned);
    for (const [field, value] of said) one.say(field, value);
    return one.asks().find((asked) => asked.key === key)!;
  };
  const values = (asked: ReturnType<typeof ask>) => asked.answers.map(({ value }) => value);

  it("offers every reading of it with its unit, three at most, and picks none", () => {
    const sodium = { amount: 160, row: "Sodium 160mg", doubt: true as const, rivals: [180, 16, 60] };
    const scanned = { ...CEREAL, nutrients: { sodium } };
    const asked = ask(scanned, "sodium");
    expect(values(asked)).toEqual(["160 mg", "180 mg", "16 mg"]);
    expect([asked.typed, asked.typeIt]).toEqual([undefined, undefined]);
    const one = check(scanned);
    one.say("had", "1");
    expect(one.saved()!.details.nutrients?.sodium).toBeUndefined();
  });

  it("tells an amount picked among its readings from one typed", () => {
    const scanned = {
      ...CEREAL,
      nutrients: { sodium: { amount: 160, doubt: true as const, rivals: [180] } },
    };
    const one = check(scanned);
    one.say("sodium", "180 mg");
    expect(isOffered(scanned, one.row(), "sodium", AROUND)).toBe(true);
    one.say("sodium", "170");
    expect(isOffered(scanned, one.row(), "sodium", AROUND)).toBe(false);
  });

  it("offers what a row with no sure amount may say, and is typed only where there is nothing", () => {
    const fat = { amount: null, row: "Total Fat 89", doubt: true as const };
    const of = (rivals?: number[]) =>
      ask({ ...CEREAL, nutrients: { totalFat: { ...fat, ...(rivals && { rivals }) } } }, "totalFat");
    expect(values(of([8, 89]))).toEqual(["8 g", "89 g"]);
    expect(of([8, 89]).typeIt).toBeUndefined();
    expect(of().typeIt).toBeDefined();
  });

  it("offers a serving's other readings, and a drink's likely amounts", () => {
    const serving = { text: "2/3 cup (55g)", doubt: true as const, rivals: ["2/3 cup (65g)"] };
    expect(values(ask({ ...CEREAL, serving }, "serving"))).toEqual(["2/3 cup (55g)", "2/3 cup (65g)"]);
    const drink: ScannedNutrition = { ...CAN, item: "drink", sizes: [355, 335] };
    const volume = ask({ ...drink, servingsPerContainer: 1 }, "volume");
    expect(values(volume)).toEqual(["355 mL", "335 mL"]);
    expect(volume.typed).toBeUndefined();
    expect(ask({ ...CAN, item: "drink" }, "volume")).toMatchObject({ answers: [], typed: true });
  });

  it("offers none that is too much for an entry", () => {
    const protein = { amount: 800, row: "Protein 800g", rivals: [8] };
    expect(values(ask({ ...CEREAL, nutrients: { protein } }, "protein", [["had", "2"]]))).toEqual(["8 g"]);
  });
});
