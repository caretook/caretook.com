import { drugNames, supplementList } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { MEDICATION_NAMES } from "~/lib/medications/medicationNameList";
import { isListedMedicine, whoseMedicine } from "./whoseMedicine";

const lists = { names: drugNames(MEDICATION_NAMES), supplements: supplementList() };
const whoseIn = (...saved: string[]) =>
  whoseMedicine(
    lists,
    saved.map((name) => ({ name })),
  );

describe("whose a medicine heard is", () => {
  test.each([
    ["Tylenol", "Acetaminophen 500 mg"],
    ["Tylenol", "Acetaminophen Extra Strength"],
    ["acetaminophen", "Tylenol 8 Hour"],
    ["lanoxin", "Digoxin"],
    ["Lispro", "Humalog"],
    ["insulin lispro", "Humalog KwikPen"],
    ["insulin glargine", "Lantus SoloStar"],
    ["lisinopril", "Lisinopril-hydrochlorothiazide"],
    ["metformin", "Metformin tablet"],
    ["zyrbolo", "Zyrbolo"],
  ])("the group's: %s, saved as %s", (said, saved) => {
    expect(whoseIn("Atorvastatin", saved)(said)).toBe("ours");
  });

  test("another the app knows, a supplement too, and a word no list has", () => {
    const whose = whoseIn("Humalog", "Digoxin");
    expect(whose("Benadryl")).toBe("other");
    expect(whose("Vitamin C")).toBe("other");
    expect(whose("headache")).toBeUndefined();
  });

  test("none is another's where one of theirs is under a name no list has, which it may be", () => {
    expect(whoseIn("Digoxin", "Madeupamol")("Tylenol")).toBeUndefined();
  });

  test("an everyday word of a saved name is no medicine of theirs", () => {
    const whose = whoseIn("Metformin tablet", "Evening primrose oil");
    expect(whose("tablet")).toBeUndefined();
    expect(whose("evening")).toBeUndefined();
    expect(whose("primrose")).toBe("ours");
  });
});

test("a listed name is a medicine's or a supplement's, never an everyday word", () => {
  expect(["Tylenol", "lisinopril", "vitamin C", "lunch"].map(isListedMedicine(lists))).toEqual([
    true,
    true,
    true,
    false,
  ]);
});
