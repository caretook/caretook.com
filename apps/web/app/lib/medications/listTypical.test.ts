import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// The kinds of ordinary list a phone's photo gave that left right rows waiting (2026-12-25), each as a made-up
// page of its kind: read with the names the app has, with the list's one question off and on.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
};
const TARGETS = [
  ["the question off", medicationListTarget(lists)],
  ["the question on", medicationListTarget({ ...lists, ask: true })],
] as const;
type Target = (typeof TARGETS)[number][1];
const read = (target: Target, page: readonly string[]) =>
  target.readRows({ lines: page.map((text) => ({ text })), barcodes: [] });
/** Each row as "name | strength | directions", with a "?" before it where it waits for a look. */
const rows = (target: Target, page: readonly string[]) =>
  read(target, page).map(
    ({ reading: { values }, doubt }) =>
      `${doubt ? "? " : ""}${values.name ?? values.nameRead} | ${values.strength ?? ""} | ${values.directions ?? ""}`,
  );

describe.each(TARGETS)("with %s", (_, target) => {
  describe("a table whose first column is headed 'Name of medicine'", () => {
    it("reads each row whole", () => {
      expect(
        rows(target, [
          "Name of medicine\tStrength\tTake\tWhen",
          "Lisinopril\t20 mg\t1 tablet\tevery morning",
          "Gabapentin\t300 mg\t1 capsule\tthree times a day",
        ]),
      ).toEqual([
        "Lisinopril | 20 mg | 1 tablet every morning",
        "Gabapentin | 300 mg | 1 capsule three times a day",
      ]);
    });
  });

  describe("who prescribed it, on a line under each medicine with no colon", () => {
    const A = ["losartan 50 mg tablet", "Take 1 tablet (50 mg) by mouth once daily."];
    const B = ["rosuvastatin 10 mg tablet", "Take 1 tablet (10 mg) by mouth at bedtime."];
    const BY = "Prescribed by Ines Example, MD";
    const sure = (page: readonly string[]) => rows(target, page).filter((row) => !row.startsWith("? "));

    it.each([
      BY,
      "Ordered by Ines Example NP",
      "PRESCRIBED BY INES EXAMPLE MD",
      "Prescribed by Dr. I. Example, MD.",
    ])("is the prescriber's slot, whole: %s", (line) => {
      expect(sure([...A, line, ...B, BY])).toHaveLength(2);
    });

    it.each([
      "Prescribed by Dr. Example Stopped",
      "Prescribed by Ines Example, MD - discontinued",
      "Prescribed by Ines Example, MD take 2 now",
      "Prescribed by Mistake",
      "Prescribed by Dr Hold MD",
      "Prescribed by Stopped Taking MD",
      "Prescribed by Not Taking PA",
      "Prescribed by Warfarin Instead MD",
      "Prescribed by Ines Example",
      "Prescribed by Ines Example, MD but never taken",
    ])("lets no other words by: %s", (line) => {
      expect(sure([...A, line, ...B, BY])).toEqual([]);
    });
  });
});
