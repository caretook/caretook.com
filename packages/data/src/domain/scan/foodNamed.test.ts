import { describe, expect, it } from "vitest";
import { foodNamer, type FoodName } from "./foodNamed";

const LISTED: readonly FoodName[] = [
  { name: "Butter", item: "food", flavor: true },
  { name: "Peanut butter", item: "food", flavor: true },
  { name: "Cookies", item: "food" },
  { name: "Strawberries", item: "food", flavor: true, said: ["Fresas"] },
  { name: "Yogurt", item: "food" },
  { name: "Greek yogurt", item: "food" },
  { name: "Milk", item: "drink", flavor: true },
];
const front = (...lines: readonly string[]) =>
  lines.map((text, i) => ({ text, height: i === 0 ? 10 : 4, y: i }));
const names = (lines: readonly string[], own: readonly FoodName[] = []) =>
  foodNamer(LISTED, own)(front(...lines)).map(({ name }) => name);

describe("the food a front names", () => {
  it("is the longer name, over the one inside it", () => {
    expect(names(["MADE-UP FARMS", "PEANUT", "BUTTER"])).toEqual(["Peanut butter"]);
  });

  it("is the food, over what it tastes of, however large that is printed", () => {
    expect(names(["STRAWBERRY", "Greek Yogurt"])[0]).toBe("Greek yogurt");
    expect(names(["Peanut Butter Cookie"])[0]).toBe("Cookies");
  });

  it("is the group's own first, as they wrote it, where the front has all its words", () => {
    const own: FoodName[] = [
      { name: "Grandpa's yogurt", item: "food" },
      { name: "made-up yogurt", item: "food" },
    ];
    expect(names(["MADE-UP", "YOGURT"], own)[0]).toBe("made-up yogurt");
  });

  it("is none for a brand or a slogan, and is found in either language", () => {
    expect(names(["MADE-UP", "So good you'll smile"])).toEqual([]);
    expect(names(["FRESA"])).toEqual(["Strawberries"]);
  });
});
