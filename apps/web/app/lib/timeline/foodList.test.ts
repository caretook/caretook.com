import { foodNamer } from "@caretook/data/domain";
import { expect, test } from "vitest";
import { foodList } from "./foodList";

const english = foodList(false);
const named = (...lines: string[]) =>
  foodNamer(english)(lines.map((text, y) => ({ text, y, height: 5 })))[0]?.name;

test("each line of the list has a name in both languages, and no name is offered twice", () => {
  for (const names of [english, foodList(true)]) {
    expect(names.filter(({ name }) => !name || name !== name.trim())).toEqual([]);
    const all = names.map(({ name, item }) => `${item} ${name.toLowerCase()}`);
    expect(all.filter((name, i) => all.indexOf(name) !== i)).toEqual([]);
  }
});

test.each([
  [["MADE-UP MILLS", "Oats & Honey", "Granola Bars"], "Granola bar"],
  [["STRAWBERRY", "Lowfat Yogurt", "made with real milk"], "Yogurt"],
  [["Made-Up", "CREAMY PEANUT BUTTER"], "Peanut butter"],
  [["Peanut Butter", "Chocolate Chip", "Protein Bar"], "Protein bar"],
  [["CHICKEN NOODLE", "SOUP"], "Chicken noodle soup"],
  [["Made-Up Cola", "Zero Sugar"], "Soda"],
  [["VANILLA", "ALMOND MILK"], "Almond milk"],
  [["Macaroni & Cheese", "Original"], "Macaroni and cheese"],
  [["Sea Salt", "POTATO CHIPS"], "Potato chips"],
  [["100% Orange Juice", "No pulp"], "Orange juice"],
  [["Lemon", "Sparkling Water"], "Sparkling water"],
  [["Honey Roasted", "Peanuts"], "Peanuts"],
])("the made-up front %j is %s", (lines, name) => {
  expect(named(...lines)).toBe(name);
});

test.each([
  [["PALOMITAS DE MAÍZ", "con mantequilla"], "Palomitas"],
  [["MELÓN DE AGUA"], "Sandía"],
  [["MELÓN"], "Melón"],
])("the made-up Spanish front %j is %s, not a food one of its words names", (lines, name) => {
  const spanish = foodNamer(foodList(true));
  expect(spanish(lines.map((text, y) => ({ text, y, height: 5 })))[0]?.name).toBe(name);
});
