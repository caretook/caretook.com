import { describe, expect, it } from "vitest";
import { foodNamer, type FoodName, printedNames } from "./foodNamed";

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

describe("the names a front's rows may be, to pick", () => {
  const { mend } = foodNamer([...LISTED, { name: "Honey", item: "food" }]);

  it("are the rows together, then each, written as a name is, with what the package claims left out", () => {
    expect(printedNames(["CITRUS TWIST", "Handerafted Since"])).toEqual(["Citrus Twist"]);
    const sizes = [
      { text: "OAT & HONEY", height: 4, y: 0 },
      { text: "CRUNCH", height: 9, y: 5 },
    ];
    expect(printedNames(["OAT & HONEY", "CRUNCH"], sizes)).toEqual([
      "Oat & Honey Crunch",
      "Crunch",
      "Oat & Honey",
    ]);
    expect(printedNames(["Naturally Flavored", "MADE WITH REAL FRUIT"])).toEqual([]);
    expect(printedNames(["Natural", "BBQ CHIPS"])[0]).toBe("Natural BBQ Chips");
  });

  it.each([
    ["CITRUS TWIST Handcrafted Since", "Citrus Twist"],
    ["ZINGO EST. 1922", "Zingo"],
    ["SUGAR FREE ZINGO", "Zingo"],
    ["NATURALLY FLAVORED ZINGO", "Zingo"],
    ["LECHE ESTÁNDAR", "Leche Estándar"],
  ])("keep what a row says beside its claim: %s", (row, name) => {
    expect(printedNames([row])).toEqual([name]);
  });

  it.each([
    [["CITRUS TWIST", "Handcrafted Since", "PAL CANE SUGAR"], ["Citrus Twist"]],
    [["CITRUS TWIST", "MADE WITH REAL SUGAR", "NO SUGAR ADDED"], ["Citrus Twist"]],
    [["ZINGERS", "GOOD SOURCE OF FIBER"], ["Zingers"]],
    [["ZINGERS", "EXCELLENT SOURCE OF VITAMIN C"], ["Zingers"]],
    [["ZINGERS", "BUENA FUENTE DE FIBRA"], ["Zingers"]],
    [["ZINGO", "REFRIGERATE AFTER OPENING"], ["Zingo"]],
    [["ZINGO", "HANDCRAFTED IN SMALL BATCHES"], ["Zingo"]],
    [["ZINGO", "NATURALLY SWEETENED"], ["Zingo"]],
    [["ZINGO", "GOOD SOURCE OF", "FIBER"], ["Zingo"]],
    [["ZINGO", "EXCELLENT", "SOURCE OF VITAMIN C"], ["Zingo"]],
    [["ZINGO", "REFRIGERATE", "AFTER OPENING"], ["Zingo"]],
    [["ZINGO Handcrafted", "in small batches"], ["Zingo"]],
    [["ZINGO", "NO", "SUGAR ADDED"], ["Zingo"]],
    [["GOOD SOURCE OF FIBER", "ZINGO"], ["Zingo"]],
    [["NATURALLY", "ZINGO"], ["Zingo"]],
    [["ORGANIC CANE SUGAR"], ["Organic Cane Sugar"]],
    [["NO SUGAR ADDED"], []],
    [
      ["ZINGORA", "HOT SAUCE"],
      ["Zingora Hot Sauce", "Zingora", "Hot Sauce"],
    ],
    [
      ["ZINGO", "SUGAR COOKIES"],
      ["Zingo Sugar Cookies", "Zingo", "Sugar Cookies"],
    ],
  ])("have no scrap of a slogan or of what it is sweetened with: %j", (rows, names) => {
    expect(printedNames(rows)).toEqual(names);
  });

  it("have no row that is only a part of one alone", () => {
    expect(printedNames(["MACARONI AND", "CHEESE"])).toEqual(["Macaroni and Cheese", "Cheese"]);
  });

  it("have a misread word mended only to the one listed word that looks like it", () => {
    expect(printedNames(["HONEV PUFFS"], [], mend)).toEqual(["Honey Puffs"]);
    expect(printedNames(["MONEY PUFFS"], [], mend)).toEqual(["Money Puffs"]);
  });
});
