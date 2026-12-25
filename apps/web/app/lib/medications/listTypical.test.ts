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

  describe("a discharge sheet's parts, headed in the big chart's own words", () => {
    const SAME = "CONTINUE these medications which have NOT CHANGED";
    const START = "START taking these medications";
    const STOP = "STOP taking these medications";
    const KEPT = [
      "apixaban 5 mg tablet",
      "Take 1 tablet by mouth 2 times daily.",
      "furosemide 20 mg tablet",
      "Take 1 tablet by mouth every morning.",
    ];
    const NEW = ["pantoprazole 40 mg tablet", "Take 1 tablet by mouth every morning before breakfast."];
    const GONE = [
      "naproxen 500 mg tablet",
      "Take 1 tablet by mouth 2 times daily.",
      "glipizide 5 mg tablet",
      "Take 1 tablet by mouth daily.",
    ];
    const told = (page: readonly string[]) =>
      read(target, page).map(({ reading, doubt }) => `${reading.values.name}: ${doubt ?? "sure"}`);
    const STOPPED = ["Naproxen: stopped", "Glipizide: stopped"];
    const none = (page: readonly string[]) =>
      expect(told(page).filter((row) => row.endsWith(": sure"))).toEqual([]);

    it("ticks the rows to go on with and the new ones, and never a stopped one", () => {
      expect(told([SAME, ...KEPT, START, ...NEW, STOP, ...GONE])).toEqual([
        "Apixaban: sure",
        "Furosemide: sure",
        "Pantoprazole: sure",
        ...STOPPED,
      ]);
      expect(told([STOP, ...GONE, "CONTINUE taking these medications", ...KEPT])).toEqual([
        ...STOPPED,
        "Apixaban: sure",
        "Furosemide: sure",
      ]);
    });

    it("lets a stopped part name its medicines only", () => {
      expect(told([SAME, ...KEPT, STOP, "naproxen 500 mg tablet", "glipizide 5 mg tablet"])).toEqual([
        "Apixaban: sure",
        "Furosemide: sure",
        ...STOPPED,
      ]);
      // In any other part a medicine with no line of directions still leaves the page's order in doubt.
      none([SAME, KEPT[0]!, KEPT[2]!, KEPT[3]!, STOP, ...GONE]);
    });

    it("holds the rows of a part that says they changed", () => {
      for (const changed of [
        "CHANGE how you take these medications",
        "CONTINUE these medications which have CHANGED",
      ])
        expect(told([SAME, ...KEPT, changed, ...NEW, STOP, ...GONE])).toEqual([
          "Apixaban: sure",
          "Furosemide: sure",
          "Pantoprazole: unsure",
          ...STOPPED,
        ]);
    });

    it.each([
      "STOP taking these medications today",
      "STOP taking these medications:",
      "STOP taking these",
      "Stop these",
      "STOP taking these medications (see below)",
      "~~STOP taking these medications~~",
    ])("holds the whole page where a heading is not one of them word for word: %s", (heading) => {
      none([SAME, ...KEPT, heading, ...GONE]);
    });

    it("holds the whole page where a medicine stands over its first heading", () => {
      none([...KEPT, STOP, ...GONE]);
      none([...NEW, SAME, ...KEPT, STOP, ...GONE]);
    });

    // A fresh reader's pages (2026-12-25): each ended a stopped part unseen, or carried directions across a heading.
    it.each([
      [
        "a title in the stopped part",
        [SAME, ...KEPT, STOP, ...GONE.slice(0, 2), "Medication List", ...GONE.slice(2)],
      ],
      [
        "a title at a page's turn",
        [SAME, ...KEPT, STOP, ...GONE.slice(0, 2), "Page 1 of 2", "Current medications", ...GONE.slice(2)],
      ],
      ["a title straight under the heading", [SAME, ...KEPT, STOP, "Medications", ...GONE]],
      ["a heading that lost its first word", [SAME, ...KEPT, "taking these medications", ...GONE]],
      ["a heading that lost its end", [SAME, ...KEPT, "CONTINUE these medications", ...GONE]],
      [
        "a table's top under the heading",
        [
          SAME,
          ...KEPT,
          STOP,
          "Medication   Dose   Directions",
          "naproxen   500 mg   Take 1 tablet by mouth 2 times daily",
        ],
      ],
      [
        "directions straight under the heading",
        [SAME, "apixaban 5 mg tablet", STOP, "Take 1 tablet by mouth weekly.", "methotrexate 2.5 mg tablet"],
      ],
      [
        "directions under the next heading",
        [
          START,
          "methotrexate 2.5 mg tablet",
          STOP,
          "Take 2 tablets by mouth daily.",
          "naproxen 500 mg tablet",
        ],
      ],
    ])("holds the whole page for %s", (_, page) => {
      none(page);
    });

    it("holds the whole page where a table's top stands under a heading, cell by cell", () => {
      const part = (heading: string, top: number, name: string, strength: string): Boxed[] => [
        [heading, 100, top, 600],
        ["Medication", 100, top + 40, 250],
        ["Dose", 400, top + 40, 150],
        ["Directions", 600, top + 40, 500],
        [name, 100, top + 80, 250],
        [strength, 400, top + 80, 150],
        ["Take 1 tablet by mouth 2 times daily", 600, top + 80, 500],
      ];
      const page = [...part(SAME, 200, "apixaban", "5 mg"), ...part(STOP, 400, "naproxen", "500 mg")];
      expect(readBoxed(target, page).filter(({ doubt }) => !doubt)).toEqual([]);
    });

    it("holds the whole page where anything else on it speaks of state", () => {
      none([SAME, ...KEPT, "The furosemide was stopped on Tuesday", STOP, ...GONE]);
      none([SAME, ...KEPT, STOP, ...GONE, "Stopped medications", "aspirin 81 mg tablet"]);
    });

    it("keeps a stopped part stopped to the page's end, past a foot", () => {
      expect(told([SAME, ...KEPT, STOP, ...GONE.slice(0, 2), "Page 1 of 2", ...GONE.slice(2)])).toEqual(
        expect.arrayContaining(STOPPED),
      );
    });

    it("holds the whole page where a line stands level with a heading, or the page's order is not its height's", () => {
      const line = (text: string, i: number, left = 100): Boxed => [text, left, 200 + i * 40, 500];
      const level = [SAME, ...KEPT, STOP, ...GONE].map((text, i) => line(text, i));
      const sure = (page: readonly Boxed[]) => readBoxed(target, page).filter(({ doubt }) => !doubt);
      expect(sure(level)).toHaveLength(2);
      // The first stopped medicine's line printed level with the heading, to its right.
      const beside = level.map((cell, i): Boxed => (i === 6 ? [cell[0], 700, 200 + 5 * 40 + 4, 300] : cell));
      expect(sure(beside)).toEqual([]);
    });
  });
});
