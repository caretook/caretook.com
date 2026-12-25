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
/** A page whose lines carry where they stand: [text, left, top, width]. */
type Boxed = readonly [string, number, number, number];
const readBoxed = (target: Target, page: readonly Boxed[]) =>
  target.readRows({
    lines: page.map(([text, x, y, width]) => ({
      text,
      box: { x, y, width, height: 24 },
      tilt: 0,
      confidence: 1,
    })),
    barcodes: [],
  });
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

  describe("a pharmacy's profile: the directions on a line of their own under each row", () => {
    const TOP: Boxed[] = [
      ["Medication", 100, 200, 110],
      ["Prescriber", 600, 200, 100],
      ["Qty", 780, 200, 40],
      ["Last Filled", 860, 200, 100],
    ];
    const FIRST: Boxed[] = [
      ["SERTRALINE 50 MG TABLET", 100, 230, 280],
      ["A. Sample MD", 600, 230, 130],
      ["60", 780, 230, 30],
      ["10/05/2026", 860, 230, 110],
      ["TAKE 1 TABLET BY MOUTH EVERY MORNING", 100, 260, 400],
    ];
    /** A second row whose line of directions is long enough to run under "Prescriber". */
    const second = (under: string, left = 100): Boxed[] => [
      ["GLIPIZIDE 5 MG TABLET", 100, 300, 300],
      ["A. Sample MD", 600, 300, 130],
      ["11/09/2026", 860, 300, 110],
      [under, left, 330, 620],
    ];
    const sure = (under: string, left?: number) =>
      readBoxed(target, [...TOP, ...FIRST, ...second(under, left)])
        .filter(({ doubt }) => !doubt)
        .map(({ reading }) => reading.values.name);

    it("reads a long line of directions as the medicine's, though it runs under the next column", () => {
      expect(sure("TAKE 1 TABLET BY MOUTH TWICE DAILY BEFORE MEALS")).toEqual(["Sertraline", "Glipizide"]);
    });

    it.each([
      "TAKE 1 TABLET BY MOUTH TWICE DAILY BEFORE MEALS STOPPED 11/09",
      "TAKE 1 TABLET BY MOUTH TWICE DAILY Dr. Sample says hold",
      "before meals for blood sugar and kidneys",
      "TAKE 2 TABLETS NOW INSTEAD OF THE SERTRALINE",
    ])("still holds the medicine where the line says more: %s", (under) => {
      expect(sure(under)).not.toContain("Glipizide");
    });

    it("still holds it where the line starts past the name's column", () => {
      expect(sure("TAKE 1 TABLET BY MOUTH TWICE DAILY BEFORE MEALS", 450)).not.toContain("Glipizide");
    });
  });

  describe("a pharmacy's receipt: a number, the medicine, its directions and what was paid, again and again", () => {
    const entry = (number: string, name: string, directions: string, paid: string) => [
      `Rx# ${number}`,
      name,
      directions,
      paid,
    ];
    const PAGE = [
      "EXAMPLE DRUG",
      "PICKUP RECEIPT 12/09/2026",
      ...entry(
        "5530410",
        "TRAZODONE 50 MG TABLET",
        "TAKE 1 TABLET BY MOUTH AT BEDTIME",
        "QTY: 30 REFILLS: 2 COPAY: $4.10",
      ),
      ...entry(
        "5530412",
        "NAPROXEN 500 MG TABLET",
        "TAKE 1 TABLET BY MOUTH TWICE DAILY WITH FOOD",
        "QTY: 60 REFILLS: 0 COPAY: $2.25",
      ),
    ];

    it("takes its dated top line for no medicine", () => {
      expect(read(target, PAGE).map(({ reading }) => reading.values.name ?? reading.values.nameRead)).toEqual(
        ["Trazodone", "Naproxen"],
      );
    });

    it("still takes a line shaped as the medicines around it for one, in doubt", () => {
      const page = [
        "Trazodone 50 mg 1 tablet at bedtime",
        "Joint Support Complex 2 tablets daily",
        "Naproxen 500 mg 1 tablet twice daily",
      ];
      expect(rows(target, page)[1]).toMatch(/^\? Joint Support Complex/);
    });
  });
});
