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

// A heading that says when the medicines under it are taken ("PRN MEDICATIONS", "As needed:", "Weekly"): its
// words are each row's, added to the directions as printed, until the next heading. Only where the line is
// surely a heading; a bare "As needed" under directions of two lines may be their end, and holds. Read with the
// names the app has. Every page is made up.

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

describe.each(targets)("a heading that says when, read into its rows, %s", (_, target) => {
  it("a part headed as needed, in a list of one line a medicine", () => {
    expect(
      said(target, [
        "SCHEDULED MEDICATIONS",
        "Lisinopril 10 mg tablet - Take 1 tablet by mouth daily",
        "PRN MEDICATIONS",
        "Lorazepam 0.5 mg tablet - Take 1 tablet by mouth every 6 hours",
        "Ondansetron 4 mg tablet - Take 1 tablet every 8 hours",
      ]),
    ).toEqual([
      "Lisinopril | Take 1 tablet by mouth daily | sure",
      "Lorazepam | Take 1 tablet by mouth every 6 hours as needed | sure",
      "Ondansetron | Take 1 tablet every 8 hours as needed | sure",
    ]);
  });

  it.each(["As needed:", "AS NEEDED:", "As needed medications", "PRN:", "PRN medications"])(
    "%s between medicines of two lines",
    (heading) => {
      expect(
        said(target, [
          "Current Medications",
          "lisinopril 10 mg tablet",
          "Take 1 tablet by mouth daily",
          heading,
          "tramadol 50 mg tablet",
          "Take 1 tablet by mouth every 6 hours",
        ]),
      ).toEqual([
        "Lisinopril | Take 1 tablet by mouth daily | sure",
        "Tramadol | Take 1 tablet by mouth every 6 hours as needed | sure",
      ]);
    },
  );

  it("a row that says it itself is left as printed", () => {
    expect(
      said(target, [
        "Lisinopril 10 mg - 1 tablet daily",
        "PRN MEDICATIONS",
        "Tramadol 50 mg - 1 tablet every 6 hours as needed for pain",
      ])[1],
    ).toBe("Tramadol | 1 tablet every 6 hours as needed for pain | sure");
  });

  it("weekly, in a family's list of one line a medicine", () => {
    expect(
      said(target, [
        "Lisinopril 10 mg - 1 tablet in the morning",
        "Metformin 500 mg - 1 tablet at dinner",
        "Weekly:",
        "Methotrexate 2.5 mg - 6 tablets in the morning",
        "Alendronate 70 mg - 1 tablet in the morning",
      ]),
    ).toEqual([
      "Lisinopril | 1 tablet in the morning | sure",
      "Metformin | 1 tablet at dinner | sure",
      "Methotrexate | 6 tablets in the morning weekly | sure",
      "Alendronate | 1 tablet in the morning weekly | sure",
    ]);
  });

  it("a row under Weekly that says how often itself waits, as printed", () => {
    const [, row] = said(target, [
      "Lisinopril 10 mg - 1 tablet in the morning",
      "WEEKLY:",
      "Methotrexate 2.5 mg - 1 tablet daily",
    ]);
    expect(row).toMatch(/^Methotrexate \| 1 tablet daily \| (?!sure)/);
  });

  it("the next heading ends it", () => {
    expect(
      said(target, [
        "PRN MEDICATIONS",
        "Lorazepam 0.5 mg tablet - Take 1 tablet every 6 hours",
        "DAILY MEDICATIONS",
        "Lisinopril 10 mg tablet - Take 1 tablet daily",
      ]).map((row) => row.split(" | ")[1]),
    ).toEqual(["Take 1 tablet every 6 hours as needed", "Take 1 tablet daily"]);
  });

  // Any other part's heading ends it, known to the rules or not: under "Eye drops" or "Supplements" nothing
  // is as needed for standing after the as-needed part.
  it.each(["Supplements", "Vitamins", "Over the counter", "Heart", "Maintenance", "Everyday"])(
    "a heading the rules don't know (%s) ends it: the rows under it stand as printed",
    (heading) => {
      const rows = said(target, [
        "Medication List",
        "PRN Medications",
        "Acetaminophen 500 mg - 1 tablet every 6 hours",
        heading,
        "Folic acid 1 mg - 1 tablet daily",
        "Lisinopril 10 mg - 1 tablet daily",
      ]).map((row) => row.split(" | ")[1]);
      expect(rows).toEqual(["1 tablet every 6 hours as needed", "1 tablet daily", "1 tablet daily"]);
    },
  );

  it("Weekly medications, then another part: nothing under that one is weekly", () => {
    const rows = said(target, [
      "Weekly medications",
      "Alendronate 70 mg - 1 tablet in the morning",
      "Vitamins",
      "Metformin 500 mg - take 1 tablet",
    ]).map((row) => row.split(" | ")[1]);
    expect(rows).toEqual(["1 tablet in the morning weekly", "take 1 tablet"]);
  });

  // A heading made of a form's words ("Eye drops", "Injections") reads as the end of the medicine over it. The
  // rules can't tell, so nothing is added to the rows after it and each waits for a look, as printed.
  it.each([
    ["Eye drops", "Latanoprost 0.005% - 1 drop in each eye at bedtime", "1 drop in each eye at bedtime"],
    ["Injections", "Enoxaparin 40 mg - inject once daily", "inject once daily"],
    ["Inhalers", "Lisinopril 10 mg - 1 tablet daily", "1 tablet daily"],
  ])(
    "a heading of a form's words (%s) under the as-needed part: the rows after it wait, as printed",
    (heading, line, directions) => {
      const rows = said(target, [
        "Medication List",
        "As needed medications",
        "Acetaminophen 500 mg - 1 tablet every 6 hours",
        "Ondansetron 4 mg - 1 tablet every 8 hours",
        heading,
        line,
        "Metformin 500 mg - 1 tablet at dinner",
      ]);
      expect(rows[0]).toBe("Acetaminophen | 1 tablet every 6 hours as needed | sure");
      expect(rows.slice(2).map((row) => row.split(" | ")[1])).toEqual([directions, "1 tablet at dinner"]);
      for (const row of rows.slice(2)) expect(row).not.toMatch(/\| sure$/);
    },
  );

  // The reach is proved only over an unbroken run of plain rows: whatever raises a doubt under the heading (a
  // heading read as a medicine of its own, a line that holds the page, a line that may head another part)
  // breaks it, and no row after it is as needed for the heading's sake.
  it.each(["Nasal sprays", "Nasal spray", "Nasal Sprays:", "NASAL SPRAYS"])(
    "a heading read as a medicine of its own (%s) breaks it: the rows after it are as printed",
    (heading) => {
      const rows = said(target, [
        "Medication List",
        "Scheduled Medications",
        "Lisinopril 10 mg - 1 tablet daily",
        "PRN Medications",
        "Acetaminophen 500 mg - 1 tablet every 6 hours",
        heading,
        "Fluticasone 50 mcg - 1 spray in each nostril daily",
        "Azelastine 137 mcg - 2 sprays in each nostril twice daily",
      ]);
      expect(rows.slice(-2).map((row) => row.split(" | ")[1])).toEqual([
        "1 spray in each nostril daily",
        "2 sprays in each nostril twice daily",
      ]);
      for (const row of rows.slice(-2)) expect(row).not.toMatch(/\| sure$/);
    },
  );

  it.each([
    [
      "Eye drops and ointments",
      "Latanoprost 0.005% - 1 drop in each eye at bedtime",
      "1 drop in each eye at bedtime",
    ],
    ["For blood pressure", "Lisinopril 10 mg - 1 tablet daily", "1 tablet daily"],
    ["For the eyes", "Timolol 0.5% - 1 drop in each eye twice daily", "1 drop in each eye twice daily"],
  ])("a longer heading, or one that opens as a reason does (%s), breaks it", (heading, line, directions) => {
    const rows = said(target, [
      "PRN Medications",
      "Acetaminophen 500 mg - 1 tablet every 6 hours",
      heading,
      line,
      "Metformin 500 mg - 1 tablet at dinner",
    ]);
    expect(rows.slice(-2).map((row) => row.split(" | ")[1])).toEqual([directions, "1 tablet at dinner"]);
    for (const row of rows.slice(-2)) expect(row).not.toMatch(/\| sure$/);
  });

  // On a list of two lines a medicine, the next part's heading may itself say when or how ("Every day", "At
  // bedtime", "With meals") and read as the end of the directions over it. No word tells which: it breaks.
  it.each([
    "Every day",
    "EVERY DAY",
    "Every day:",
    "At bedtime",
    "Every morning",
    "Once daily",
    "Twice daily:",
    "With meals",
    "By mouth",
    "By injection",
  ])("a heading that reads as directions (%s) on a list of two lines a medicine breaks it", (heading) => {
    const weekly = said(target, [
      "My medicines",
      "Weekly",
      "Methotrexate 2.5 mg tablet",
      "Take 6 tablets",
      heading,
      "Folic acid 1 mg tablet",
      "Take 1 tablet in the morning",
      "Lisinopril 10 mg tablet",
      "Take 1 tablet",
    ]);
    expect(weekly.slice(-2).map((row) => row.split(" | ")[1])).toEqual([
      "Take 1 tablet in the morning",
      "Take 1 tablet",
    ]);
    for (const row of weekly.slice(-2)) expect(row).not.toMatch(/\| sure$/);
    const needed = said(target, [
      "Medication List",
      "As needed",
      "Acetaminophen 500 mg tablet",
      "Take 1 tablet every 6 hours for pain",
      heading,
      "Lisinopril 10 mg tablet",
      "Take 1 tablet in the morning",
      "Metformin 500 mg tablet",
      "Take 1 tablet twice daily",
    ]);
    expect(needed.slice(-2).map((row) => row.split(" | ")[1])).toEqual([
      "Take 1 tablet in the morning",
      "Take 1 tablet twice daily",
    ]);
    for (const row of needed.slice(-2)) expect(row).not.toMatch(/\| sure$/);
  });

  it("a page's note under such a heading hides it from nobody", () => {
    const rows = said(target, [
      "PRN Medications",
      "Acetaminophen 500 mg - 1 tablet every 6 hours",
      "Eye drops",
      "Page 1 of 2",
      "Latanoprost 0.005% - 1 drop in each eye at bedtime",
    ]);
    expect(rows.at(-1)).toMatch(/^Latanoprost \| 1 drop in each eye at bedtime \| (?!sure)/);
  });

  it("a row that waits for the heading's own sake breaks nothing", () => {
    expect(
      said(target, [
        "PRN MEDICATIONS",
        "Tramadol 50 mg tablet - Take 1 tablet every 6 hours, max 4 a day",
        "Ondansetron 4 mg tablet - Take 1 tablet every 8 hours",
      ]).at(-1),
    ).toBe("Ondansetron | Take 1 tablet every 8 hours as needed | sure");
  });

  it("directions that go on a second line under the as-needed part end nothing", () => {
    expect(
      said(target, [
        "PRN MEDICATIONS",
        "Lorazepam 0.5 mg tablet",
        "Take 1 tablet every 6 hours",
        "With food",
        "Do not crush",
        "Ondansetron 4 mg tablet",
        "Take 1 tablet every 8 hours",
      ]).at(-1),
    ).toBe("Ondansetron | Take 1 tablet every 8 hours as needed | sure");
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
});

describe.each(targets)("what a heading that says when must not do, %s", (_, target) => {
  const sure = (page: readonly string[]) => said(target, page).filter((row) => row.endsWith("| sure"));

  it("a row that gives its reason is as needed all the same", () => {
    expect(
      said(target, [
        "Lisinopril 10 mg - 1 tablet daily",
        "PRN MEDICATIONS",
        "Acetaminophen 500 mg - 2 tablets every 6 hours for pain or fever",
        "Trazodone 50 mg - 1 tablet at bedtime for insomnia",
      ]).slice(1),
    ).toEqual([
      "Acetaminophen | 2 tablets every 6 hours for pain or fever as needed | sure",
      "Trazodone | 1 tablet at bedtime for insomnia as needed | sure",
    ]);
  });

  it("a row whose own words bound the dose waits, as printed", () => {
    expect(
      said(target, [
        "Lisinopril 10 mg - 1 tablet daily",
        "AS NEEDED MEDICATIONS",
        "Loperamide 2 mg capsule - 2 capsules after first loose stool, then 1 after each, max 8 a day",
      ])[1],
    ).toMatch(
      /^Loperamide \| 2 capsules after first loose stool, then 1 after each, max 8 a day \| (?!sure)/,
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

  it("Daily medications adds nothing", () => {
    expect(said(target, ["Daily medications:", "Lisinopril 10 mg - 1 tablet in the morning"])[0]).toMatch(
      /^Lisinopril \| 1 tablet in the morning \|/,
    );
  });
});

describe("the schedule proposed under such a heading", () => {
  const [, target] = targets[0];
  const drafts = (page: readonly string[]) =>
    read(target, page).map(({ reading }) => target.toDraft(reading).schedule);

  it("a reason after a fixed interval is still as needed", () => {
    const [, schedule] = drafts([
      "Lisinopril 10 mg - 1 tablet daily",
      "PRN MEDICATIONS",
      "Acetaminophen 500 mg - 2 tablets every 6 hours for pain or fever",
    ]);
    expect(schedule?.type === "interval" || schedule?.type === "scheduled").toBe(false);
  });

  it("as needed is as needed, never every six hours", () => {
    const [, schedule] = drafts([
      "Lisinopril 10 mg - 1 tablet daily",
      "PRN MEDICATIONS",
      "Lorazepam 0.5 mg tablet - Take 1 tablet by mouth every 6 hours",
    ]);
    expect(schedule?.type).toBe("asNeeded");
  });

  it("weekly is never a time every day", () => {
    const [, schedule] = drafts([
      "Lisinopril 10 mg - 1 tablet daily",
      "WEEKLY:",
      "Methotrexate 2.5 mg - 6 tablets in the morning",
    ]);
    expect(schedule?.type === "scheduled" || schedule?.type === "interval").toBe(false);
  });
});
