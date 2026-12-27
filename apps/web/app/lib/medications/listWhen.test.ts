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

// A heading that says when the medicines under it are taken ("PRN MEDICATIONS", "As needed:", "Weekly"). Where
// its part of the page ends no rule can prove: the next part's heading may read as the end of the medicine over
// it ("Eye drops", "Every day", "2 times a day:"). So nothing of it is written into a row: a row under it stands
// as printed and waits, the heading shown with its line, unless the row says so itself. A bare "As needed"
// under directions of two lines may be their end, and holds. Read with the names the app has. Every page is
// made up.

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
const targets = [
  ["as today", medicationListTarget(lists)],
  ["with the question", medicationListTarget({ ...lists, ask: true })],
] as const;
type Target = (typeof targets)[number][1];
const read = (target: Target, page: readonly string[]) =>
  target.readRows({ lines: page.map((text) => ({ text })), barcodes: [] });
/** Each row in a line: its name, its directions, and "sure" or what holds it. */
const said = (target: Target, page: readonly string[]) =>
  read(target, page).map(({ reading, doubt }) =>
    [reading.values.name ?? reading.values.nameRead, reading.values.directions ?? "", doubt ?? "sure"].join(
      " | ",
    ),
  );

describe.each(targets)("a heading that says when, %s", (_, target) => {
  const sure = (page: readonly string[]) => said(target, page).filter((row) => row.endsWith("| sure"));
  /** The rows after the first `skip`, as printed and waiting. */
  const waits = (page: readonly string[], skip: number, printed: readonly string[]) => {
    const rows = said(target, page).slice(skip);
    expect(rows.map((row) => row.split(" | ")[1])).toEqual(printed);
    for (const row of rows) expect(row).not.toMatch(/\| sure$/);
  };

  it("a part headed as needed, in a list of one line a medicine: its rows wait, as printed", () => {
    const page = [
      "SCHEDULED MEDICATIONS",
      "Lisinopril 10 mg tablet - Take 1 tablet by mouth daily",
      "PRN MEDICATIONS",
      "Lorazepam 0.5 mg tablet - Take 1 tablet by mouth every 6 hours",
      "Ondansetron 4 mg tablet - Take 1 tablet every 8 hours",
    ];
    expect(said(target, page)[0]).toBe("Lisinopril | Take 1 tablet by mouth daily | sure");
    waits(page, 1, ["Take 1 tablet by mouth every 6 hours", "Take 1 tablet every 8 hours"]);
  });

  it.each([
    ["a tab", "\t"],
    ["a gap", "    "],
  ])("a PRN column, parted by %s: a yes is as needed, and a no says nothing of stopped", (_, gap) => {
    const rows = read(target, [
      ["Medication", "Directions", "PRN"].join(gap),
      ["Lisinopril 10 mg", "Take 1 tablet every 4-6 hours", "Yes"].join(gap),
      ["Metformin 500 mg", "Take 1 tablet twice daily", "No"].join(gap),
    ]);
    expect(rows.map(({ reading, doubt }) => [reading.values.asNeeded, doubt])).toEqual([
      ["yes", undefined],
      [undefined, undefined],
    ]);
    expect(rows.map(({ reading }) => reading.values.directions)).toEqual([
      "Take 1 tablet every 4-6 hours",
      "Take 1 tablet twice daily",
    ]);
  });

  it("the heading is shown with each row's line", () => {
    const [, row] = read(target, [
      "Lisinopril 10 mg - 1 tablet daily",
      "PRN MEDICATIONS",
      "Lorazepam 0.5 mg - 1 tablet every 6 hours",
    ]);
    expect(row?.source).toContain("PRN MEDICATIONS");
    expect(row?.reading.values.asNeeded).toBe("yes");
    expect(row?.reading.unsure).toContain("directions");
  });

  it.each(["As needed:", "AS NEEDED:", "As needed medications", "PRN:", "PRN medications"])(
    "%s between medicines of two lines",
    (heading) => {
      const page = [
        "Current Medications",
        "lisinopril 10 mg tablet",
        "Take 1 tablet by mouth daily",
        heading,
        "tramadol 50 mg tablet",
        "Take 1 tablet by mouth every 6 hours",
      ];
      expect(said(target, page)[0]).toBe("Lisinopril | Take 1 tablet by mouth daily | sure");
      waits(page, 1, ["Take 1 tablet by mouth every 6 hours"]);
    },
  );

  it.each([
    "1 tablet every 6 hours as needed for pain",
    "1 tablet every 6 hours if needed",
    "1 tablet every 6 hours PRN",
  ])("a row that says it itself (%s) is whole as printed", (directions) => {
    expect(
      said(target, [
        "Lisinopril 10 mg - 1 tablet daily",
        "PRN MEDICATIONS",
        `Tramadol 50 mg - ${directions}`,
      ])[1],
    ).toBe(`Tramadol | ${directions} | sure`);
  });

  it("weekly, in a family's list of one line a medicine", () => {
    const page = [
      "Lisinopril 10 mg - 1 tablet in the morning",
      "Metformin 500 mg - 1 tablet at dinner",
      "Weekly:",
      "Methotrexate 2.5 mg - 6 tablets in the morning",
      "Alendronate 70 mg - 1 tablet weekly in the morning",
    ];
    expect(said(target, page)).toEqual([
      "Lisinopril | 1 tablet in the morning | sure",
      "Metformin | 1 tablet at dinner | sure",
      expect.stringMatching(/^Methotrexate \| 6 tablets in the morning \| (?!sure)/),
      "Alendronate | 1 tablet weekly in the morning | sure",
    ]);
  });

  it("a row under Weekly that says how often otherwise waits, as printed", () => {
    waits(
      ["Lisinopril 10 mg - 1 tablet in the morning", "WEEKLY:", "Methotrexate 2.5 mg - 1 tablet daily"],
      1,
      ["1 tablet daily"],
    );
  });

  it("the next heading ends it", () => {
    expect(
      said(target, [
        "PRN MEDICATIONS",
        "Lorazepam 0.5 mg tablet - Take 1 tablet every 6 hours as needed",
        "DAILY MEDICATIONS",
        "Lisinopril 10 mg tablet - Take 1 tablet daily",
      ]),
    ).toEqual([
      "Lorazepam | Take 1 tablet every 6 hours as needed | sure",
      "Lisinopril | Take 1 tablet daily | sure",
    ]);
  });

  // Whatever stands between the heading and a row, the row is never as needed or weekly for the heading's sake:
  // another part's heading the rules don't know, one read as the end of the medicine over it, one read as a
  // medicine of its own, one that itself says when or how, in words or in figures.
  it.each([
    "Supplements",
    "Vitamins",
    "Over the counter",
    "Heart",
    "Maintenance",
    "Everyday",
    "Eye drops",
    "Injections",
    "Inhalers",
    "Nasal sprays",
    "NASAL SPRAYS",
    "Eye drops and ointments",
    "For blood pressure",
    "For the eyes",
    "Every day",
    "At bedtime",
    "Twice daily:",
    "With meals",
    "2 times a day:",
    "3 times a day",
    "Every 12 hours",
    "Morning (8 AM)",
    "eye drops",
    "2. Eye drops",
  ])("another part's heading (%s) after the as-needed part: no row under it is as needed", (heading) => {
    for (const page of [
      [
        "Medication List",
        "As needed medications",
        "Acetaminophen 500 mg - 1 tablet every 6 hours",
        heading,
        "Metformin 500 mg - 1 tablet",
        "Carvedilol 6.25 mg - 1 tablet with food",
      ],
      [
        "Medication List",
        "As needed",
        "Acetaminophen 500 mg tablet",
        "Take 1 tablet every 6 hours for pain",
        heading,
        "Metformin 500 mg tablet",
        "Take 1 tablet",
        "Carvedilol 6.25 mg tablet",
        "Take 1 tablet with food",
      ],
    ]) {
      const rows = said(target, page);
      for (const row of rows) expect(row.split(" | ")[1]).not.toMatch(/as needed/i);
      // Whole as printed, or waiting: never ticked with words the page doesn't give it.
      for (const row of rows.slice(-2))
        expect(row).toMatch(/^(?:Metformin|Carvedilol) \| (?:Take )?1 tablet(?: with food)? \|/);
    }
  });

  it.each(["Every day", "2 times a day:", "As needed for pain:", "Vitamins", "Nasal sprays"])(
    "another part's heading (%s) after the weekly part: no row under it is weekly",
    (heading) => {
      for (const page of [
        ["My medicines", "Weekly", "Methotrexate 2.5 mg - 6 tablets", heading, "Metformin 500 mg - 1 tablet"],
        [
          "My medicines",
          "Weekly medications",
          "Alendronate 70 mg tablet",
          "Take 1 tablet",
          heading,
          "Acetaminophen 500 mg tablet",
          "Take 2 tablets",
        ],
      ])
        for (const row of said(target, page)) expect(row.split(" | ")[1]).not.toMatch(/weekly/i);
    },
  );

  it("a page's note under such a heading changes nothing", () => {
    waits(
      [
        "PRN Medications",
        "Acetaminophen 500 mg - 1 tablet every 6 hours",
        "Eye drops",
        "Page 1 of 2",
        "Latanoprost 0.005% - 1 drop in each eye at bedtime",
      ],
      1,
      ["1 drop in each eye at bedtime"],
    );
  });

  it("a bare As needed under directions of two lines may be their end: the page waits, nothing added", () => {
    const rows = said(target, [
      "lisinopril 10 mg tablet",
      "Take 1 tablet by mouth daily",
      "tramadol 50 mg tablet",
      "Take 1 tablet by mouth every 6 hours",
      "As needed",
      "metformin 500 mg tablet",
      "Take 1 tablet by mouth twice daily",
    ]);
    expect(rows.filter((row) => row.endsWith("sure"))).toEqual([]);
    expect(rows[2]).toMatch(/^Metformin \| Take 1 tablet by mouth twice daily \|/);
  });

  it("a row that gives its reason but not that it is as needed waits, as printed", () => {
    waits(
      [
        "Lisinopril 10 mg - 1 tablet daily",
        "PRN MEDICATIONS",
        "Acetaminophen 500 mg - 2 tablets every 6 hours for pain or fever",
        "Trazodone 50 mg - 1 tablet at bedtime for insomnia",
      ],
      1,
      ["2 tablets every 6 hours for pain or fever", "1 tablet at bedtime for insomnia"],
    );
  });

  it("a row whose own words bound the dose waits, as printed", () => {
    waits(
      [
        "Lisinopril 10 mg - 1 tablet daily",
        "AS NEEDED MEDICATIONS",
        "Loperamide 2 mg capsule - 2 capsules after first loose stool, then 1 after each, max 8 a day",
      ],
      1,
      ["2 capsules after first loose stool, then 1 after each, max 8 a day"],
    );
  });

  it("over a table's top, the table's rows wait", () => {
    const page = [
      "SCHEDULED MEDICATIONS",
      "Medication\tDose\tDirections",
      "Lisinopril\t10 mg\tTake 1 tablet daily",
      "PRN MEDICATIONS",
      "Medication\tDose\tDirections",
      "Tramadol\t50 mg\tTake 1 tablet every 6 hours",
      "Allergies",
      "Codeine",
    ];
    expect(sure(page).filter((row) => row.startsWith("Tramadol"))).toEqual([]);
  });

  it("a part that runs onto the next page under the page's title again: its rows wait", () => {
    const page = [
      "Medication List",
      "Lisinopril 10 mg - Take 1 tablet daily",
      "PRN MEDICATIONS",
      "Tramadol 50 mg - Take 1 tablet every 6 hours",
      "Page 1 of 2",
      "Medication List",
      "Ondansetron 4 mg - Take 1 tablet every 8 hours",
      "Page 2 of 2",
    ];
    expect(sure(page).filter((row) => row.startsWith("Ondansetron"))).toEqual([]);
  });

  it.each(["Take weekly", "Weekly", "Take as needed", "As needed", "AS NEEDED"])(
    "%s under a medicine of one line may be that medicine's: nothing is added, and the list waits",
    (line) => {
      const page = [
        "Lisinopril 10 mg - 1 tablet daily",
        "Alendronate 70 mg - 1 tablet in the morning",
        line,
        "Metformin 500 mg - 1 tablet at dinner",
      ];
      expect(sure(page)).toEqual([]);
      expect(said(target, page).at(-1)).toMatch(/^Metformin \| 1 tablet at dinner \|/);
    },
  );

  it("Daily medications holds nothing", () => {
    expect(said(target, ["Daily medications:", "Lisinopril 10 mg - 1 tablet in the morning"])[0]).toMatch(
      /^Lisinopril \| 1 tablet in the morning \|/,
    );
  });
});
