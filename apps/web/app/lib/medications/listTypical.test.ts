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
});
