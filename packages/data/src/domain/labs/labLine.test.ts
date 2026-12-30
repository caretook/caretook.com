import { describe, expect, it } from "vitest";
import { readLabLine } from "./labLine";

// Every result is made up.

describe("a typed line of lab results", () => {
  it("gives each test its value, parted by commas, semicolons, lines and 'and'", () => {
    expect(readLabLine("sodium 131, potassium 4.1")).toEqual([
      { name: "sodium", value: 131 },
      { name: "potassium", value: 4.1 },
    ]);
    expect(readLabLine("Na 131;K 4.1\nchloride: 99 and calcium was 9.2.")?.map(({ value }) => value)).toEqual(
      [131, 4.1, 99, 9.2],
    );
  });

  it("takes the longest listed name, its numbers and commas too, and any other up to its first number", () => {
    const names = (line: string) => readLabLine(line)?.map(({ name, value }) => [name, value]);
    expect(names("Vitamin B12 450, CA 125 30, a1c 7.1")).toEqual([
      ["Vitamin B12", 450],
      ["CA 125", 30],
      ["a1c", 7.1],
    ]);
    expect(names("Glucose, Urine 15, zorbium level 7")).toEqual([
      ["Glucose, Urine", 15],
      ["zorbium level", 7],
    ]);
  });

  it.each(
    [", ", "; ", "\n", " ", ","].flatMap((mark) =>
      ["and", "&", "then", "also", "plus", "And", "and also"].map((word) => `${mark}${word} `),
    ),
  )("parts two results at %j", (join) => {
    const names = (line: string) => readLabLine(line)?.map(({ name, value }) => [name, value]);
    expect(names(`sodium 131${join}calcium 9.2`)).toEqual([
      ["sodium", 131],
      ["calcium", 9.2],
    ]);
    expect(names(`sodium 131${join}zorbium 7`)?.[1]).toEqual(["zorbium", 7]);
  });

  it.each([", next ", "; but ", " as well as "])("parts two results at %j too", (join) => {
    expect(readLabLine(`sodium 131${join}calcium 9.2`)?.map(({ name }) => name)).toEqual([
      "sodium",
      "calcium",
    ]);
  });

  it.each(["and", "then", "also", "plus", "with", "or", "next", "but", "as  well as", "a", "an"])(
    "reads nothing where a name would open with %s",
    (word) => {
      expect(readLabLine(`${word} zorbium 7`)).toBeNull();
    },
  );

  it("never takes a mark before the value into the name, nor loses what it says", () => {
    expect(readLabLine("eGFR > 60, zorbium < 5")).toEqual([
      { name: "eGFR", text: "> 60" },
      { name: "zorbium", text: "< 5" },
    ]);
    for (const mark of [" - ", " -> ", " = ", " – ", " : "])
      expect(readLabLine(`sodium${mark}131, zorbium${mark}7`)).toEqual([
        { name: "sodium", value: 131 },
        { name: "zorbium", value: 7 },
      ]);
    expect(readLabLine("base excess -2")).toEqual([{ name: "base excess", value: -2 }]);
  });

  it("leaves a linking word out of an unlisted name too", () => {
    expect(readLabLine("zorbium count was 8")).toEqual([{ name: "zorbium count", value: 8 }]);
  });

  it("keeps a unit and a flag, in either order, and a result that is no number as words", () => {
    expect(readLabLine("sodium 131 mmol/L L, potassium 5.9 high mEq/L, hematocrit 41%")).toEqual([
      { name: "sodium", value: 131, unit: "mmol/L", flag: "low" },
      { name: "potassium", value: 5.9, unit: "mEq/L", flag: "high" },
      { name: "hematocrit", value: 41, unit: "%" },
    ]);
    expect(readLabLine("CRP <5 mg/L, nitrite negative, ANA titer 1:80, ketones 2+")).toEqual([
      { name: "CRP", text: "<5", unit: "mg/L" },
      { name: "nitrite", text: "negative" },
      { name: "ANA titer", text: "1:80" },
      { name: "ketones", text: "2+" },
    ]);
  });

  it.each([
    ["a thousands mark", "platelets 250,000"],
    ["a decimal comma", "potassium 4,1"],
    ["a test said twice", "sodium 131, Sodium 132"],
    ["a test said twice by two names", "sodium 131, Na 132"],
    ["a name with no value", "sodium 131, potassium"],
    ["a listed name's own number for its value", "CA 125"],
    ["a value with no name", "sodium 131, 4.1"],
    ["more than a unit and a flag", "sodium 131 at the clinic"],
    ["words that are no result", "sodium came back fine"],
    ["a date for a value", "sodium 12/5"],
    ["a day before the name", "yesterday sodium 131"],
    ["a date before the name", "11/18 sodium 131"],
    ["whose it is before the name", "my sodium was 131"],
    ["an earlier value told beside it", "a1c 7.1, up from 6.8"],
    ["an article before the name", "sodium 131, a calcium of 9"],
    ["an article before a bracket", "sodium 131, a (corrected) calcium of 9"],
    ["a vital in it", "sodium 131, weight 150"],
    ["nothing", "  "],
  ])("reads nothing of a line with %s", (_, line) => {
    expect(readLabLine(line)).toBeNull();
  });
});
