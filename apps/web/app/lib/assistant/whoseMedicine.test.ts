import { drugNames } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { MEDICATION_NAMES } from "~/lib/medications/medicationNameList";
import { whoseMedicine } from "./whoseMedicine";

describe("whose a medicine heard is", () => {
  const whose = whoseMedicine(
    drugNames(MEDICATION_NAMES),
    ["Acetaminophen 500 mg", "Humalog", "Digoxin", "Zyrbolo"].map((name) => ({ name })),
  );

  test.each(["Tylenol", "acetaminophen", "lanoxin", "Lispro", "zyrbolo"])("the group's: %s", (name) => {
    expect(whose(name)).toBe("ours");
  });

  test("another the app knows, and a word no list has", () => {
    expect(whose("Benadryl")).toBe("other");
    expect(whose("headache")).toBeUndefined();
  });
});
