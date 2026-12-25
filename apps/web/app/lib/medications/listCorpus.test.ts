import type { PageScore } from "@caretook/data/scan-corpus";

import {
  matchDrug,
  medicationListTarget,
  nearDrug,
  genericOfDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { CORPUS, FRESH, HELDOUT, scorePages, scoreTable } from "@caretook/data/scan-corpus";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// The medication list rules read the whole corpus with the names the app has: the short list and the long
// file. A change to the rules may raise a page's points and may lower none. `CORPUS_TABLE=1` prints the
// table with what is wrong on each page.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
};
const scores: PageScore[] = [
  ...scorePages(CORPUS, lists),
  ...scorePages(HELDOUT, lists),
  ...scorePages(FRESH, lists),
];

/** The points each page has now, short of all of them; a page not named has every point. */
const SHORT: Record<string, number> = {
  // Names the app's list lacks, so they are only read: Penicillin by itself, sennosides, glucose.
  DischargeWrapped: 11,
  DischargeStopWords: 15,
  H02VisitSummary: 19,
  H10Insulin: 19,
  // A state the rules read wrongly or not at all (`corpus.test.ts` says which); no row of these pages is sure.
  NoteStateHeadings: 10,
  CardsEndInSlot: 10,
  // A hold heading nobody wrote down, under a medicine: read of the line over it, and its page unticked.
  NoteHoldHeading: 13,
  // A reason beside the directions that reads as more of them: its row is left in doubt.
  TableReasonBeside: 15,
  // Sections under headings in words no list has: the stopped ones are not read as stopped, and no row is sure.
  NoteOwnWordSections: 14,
  // A state in words no list has, said of another row: the stopped ones are not read as stopped, a note that
  // names another medicine reads as directions, and no row of the page is sure.
  NoteUnknownWordsElsewhere: 13,
};

describe("the medication list corpus, read with the app's names", () => {
  if (process.env.CORPUS_TABLE === "1") process.stderr.write(`\n${scoreTable(scores, true)}\n`);

  it.each(scores.map((score) => [score.id, score] as const))(
    "reads page %s no worse than before",
    (id, score) => {
      expect(score.right).toBeGreaterThanOrEqual(SHORT[id] ?? score.of);
    },
  );

  it("reads no medicine a page says was stopped with no doubt: none would open ticked as current", () => {
    expect(scores.flatMap((score) => score.stoppedSure.map((name) => `${score.id}: ${name}`))).toEqual([]);
  });

  it("reads no row wrong and in no doubt: none would open ticked with a wrong value", () => {
    expect(scores.flatMap((score) => score.wrongSure.map((name) => `${score.id}: ${name}`))).toEqual([]);
  });

  it("names in its list of short pages only pages that are short", () => {
    const short = Object.fromEntries(
      scores.filter((score) => score.right < score.of).map((score) => [score.id, score.right]),
    );
    expect(SHORT).toEqual(short);
  });
});

// One medicine on two rows that say different things is never two ticks: what one place says may be meant of
// the other. The pair may be a brand and its generic, a salt or a release written out, a spelling the list
// can't place, or a part of a combination.
describe("one medicine on two rows that differ, read with the app's names", () => {
  const target = medicationListTarget({ ...lists, passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
  const sureOn = (...lines: string[]) =>
    target
      .readRows({ lines: lines.map((text) => ({ text })), barcodes: [] })
      .filter(({ doubt }) => !doubt)
      .map(({ reading }) => reading.values.name ?? reading.values.nameRead);

  it.each([
    ["a brand whose generic the list writes with its salt", "Metoprolol tartrate 25 mg", "Lopressor 50 mg"],
    ["a release written out", "Omeprazole delayed-release 20 mg", "Prilosec 40 mg"],
    ["a release written out in two words", "Omeprazole delayed release 20 mg", "Prilosec 40 mg"],
    ["a release no name holds", "Diltiazem long-acting 120 mg", "Cardizem 240 mg"],
    ["a coating", "Aspirin enteric-coated 81 mg", "Aspirin 325 mg"],
    ["a salt in Spanish", "Enalapril maleato 10 mg", "Vasotec 20 mg"],
    ["an iron brand", "Slow Fe 45 mg", "Ferrous sulfate 325 mg"],
    ["a combination's brand", "Zestoretic 20/25 mg", "Lisinopril-hydrochlorothiazide 20/12.5 mg"],
    ["a brand with a letter after a hyphen", "Urocit-K 10 mEq", "Potassium citrate 5 mEq"],
    ["a brand of a generic with its salt", "Zebeta 5 mg", "Bisoprolol fumarate 10 mg"],
    ["a combination in short beside its part", "Olmesartan-HCTZ 40/25 mg", "Olmesartan 20 mg"],
    ["an element with and without its salt", "Magnesium 250 mg", "Magnesium oxide 400 mg"],
    ["an element in Spanish, twice", "Magnesio 500 mg", "Gluconato de magnesio 250 mg"],
    ["a salt of two words", "Pradaxa 150 mg", "Dabigatran etexilate mesylate 75 mg"],
    ["a rarer salt", "Plavix 75 mg", "Clopidogrel bisulfate 300 mg"],
    ["a combination in short beside its brand", "Avalide 150/12.5 mg", "Irbesartan/HCTZ 300/12.5 mg"],
    // Brands only the long list has, each with its generic from RxNorm.
    ["a brand outside the short list", "Pristiq 100 mg", "Desvenlafaxine succinate ER 50 mg"],
    ["another, its generic with a salt", "Bystolic 5 mg", "Nebivolol hydrochloride 10 mg"],
    ["another, with its release", "Detrol LA 4 mg", "Tolterodine tartrate ER 2 mg"],
  ])("leaves neither sure: %s", (_, one, other) => {
    expect(
      sureOn(
        `${one} - 1 tablet daily`,
        "Atorvastatin 20 mg - 1 tablet at bedtime",
        `${other} - 1 tablet twice daily`,
        "Allopurinol 100 mg - 1 tablet daily",
      ),
    ).toEqual(["Atorvastatin", "Allopurinol"]);
  });

  it("leaves neither sure where the release is written out in Spanish", () => {
    expect(
      sureOn(
        "Metformina de liberación prolongada 500 mg - 1 tableta con la cena",
        "Glucophage 1000 mg - 1 tableta con la cena",
      ),
    ).toEqual([]);
  });

  it("keeps the ticks of medicines that only look alike, and of a name the list can't place by itself", () => {
    expect(
      sureOn(
        "Tramadol 50 mg - 1 tablet every 6 hours as needed",
        "Trazodone 50 mg - 1 tablet at bedtime",
        "Hydroxyzine 25 mg - 1 tablet at bedtime",
        "Hydralazine 25 mg - 1 tablet three times daily",
        "Metoprolol tartrate 25 mg - 1 tablet twice daily",
        "Omeprazole delayed-release 20 mg - 1 capsule before breakfast",
        // A combination's second part is often taken beside it.
        "Hydrocodone-acetaminophen 5-325 mg - 1 tablet every 6 hours as needed",
        "Acetaminophen 500 mg - 2 tablets every 8 hours as needed",
      ),
    ).toEqual([
      "Tramadol",
      "Trazodone",
      "Hydroxyzine",
      "Hydralazine",
      "Metoprolol tartrate",
      "Omeprazole delayed-release",
      "Hydrocodone-acetaminophen",
      "Acetaminophen",
    ]);
  });
});

// Ordinary lines of an English list: one that loses its directions held its whole page unticked.
describe("ordinary lines, read with the app's names", () => {
  const target = medicationListTarget({ ...lists, passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
  const read = (...lines: string[]) =>
    target
      .readRows({ lines: lines.map((text) => ({ text })), barcodes: [] })
      .map(({ reading: { values }, doubt }) =>
        [values.name ?? `(${values.nameRead})`, values.strength, values.directions, doubt ?? "sure"].join(
          " | ",
        ),
      );
  const OTHERS = ["Aspirin 81 mg 1 tablet daily", "Metformin 500 mg 1 tablet twice daily"];
  const others = [
    "Aspirin | 81 mg | 1 tablet daily | sure",
    "Metformin | 500 mg | 1 tablet twice daily | sure",
  ];

  it.each([
    [
      "where it goes and what for, with no mark",
      "Nitroglycerin 0.4 mg 1 tablet under the tongue as needed for chest pain",
      "Nitroglycerin | 0.4 mg | 1 tablet under the tongue as needed for chest pain | sure",
    ],
    [
      "a strength by the day",
      "Rivastigmine 4.6 mg/24 hr 1 patch daily",
      "Rivastigmine | 4.6 mg/24 hr | 1 patch daily | sure",
    ],
    [
      "a strength by the hour, after a mark",
      "Fentanyl 25 mcg/hr - 1 patch every 3 days",
      "Fentanyl | 25 mcg/hr | 1 patch every 3 days | sure",
    ],
    [
      "a strength by the puff",
      "Albuterol 90 mcg/actuation - 2 puffs every 4 hours as needed",
      "Albuterol | 90 mcg/actuation | 2 puffs every 4 hours as needed | sure",
    ],
    [
      "a name with no strength, then a verb",
      "MULTIVITAMIN TAKE 1 TABLET DAILY",
      "Multivitamin |  | TAKE 1 TABLET DAILY | sure",
    ],
    [
      "a combination written in short",
      "Lisinopril-HCTZ 20-12.5 mg - 1 tablet daily",
      "Lisinopril-hydrochlorothiazide | 20-12.5 mg | 1 tablet daily | sure",
    ],
  ])("reads %s, and its page keeps its ticks", (_, line, row) => {
    expect(read(OTHERS[0]!, line, OTHERS[1]!)).toEqual([others[0], row, others[1]]);
  });

  it("reads how much of a liquid under its strength, a cell each on a line", () => {
    expect(
      read(
        "Nystatin",
        "100,000 units/mL",
        "5 mL swish and swallow four times daily",
        "Aspirin",
        "81 mg",
        "1 tablet daily",
      ),
    ).toEqual([
      "Nystatin | 100,000 units/mL | 5 mL swish and swallow four times daily | sure",
      "Aspirin | 81 mg | 1 tablet daily | sure",
    ]);
  });

  // Words on a medicine's own line that no rule reads are said of it: its row waits, its page doesn't.
  it("leaves a row whose own line holds words nobody knows to wait alone", () => {
    const rows = read(OTHERS[0]!, "Lisinopril 10 mg 1 tablet for the kidneys per Dr Lark", OTHERS[1]!);
    expect(rows.filter((row) => row.endsWith("sure") && !row.endsWith("unsure"))).toEqual(others);
    expect(rows[1]).toMatch(/^Lisinopril .* unsure$/);
  });

  it.each([
    ["point at another row", "Lisinopril 10 mg 1 tablet daily in place of the one above"],
    ["name another medicine", "Lisinopril 10 mg 1 tablet when the furosemide runs out"],
    ["tell of a change", "Lisinopril 10 mg 2 tablets gave her a rash last week"],
    ["say it is no longer taken", "Lisinopril 10 mg 1 tablet daily not anymore"],
  ])("leaves no row of the page sure where those words %s", (_, line) => {
    expect(read(OTHERS[0]!, line, OTHERS[1]!).filter((row) => /\| sure$/.test(row))).toEqual([]);
  });

  it.each([
    ["with no mark", "Lisinopril 10 mg once daily not anymore"],
    ["after a mark", "Lisinopril 10 mg - 1 tablet daily not anymore"],
    ["after a mark, of something that happened", "Lisinopril 10 mg - 2 tablets gave her a rash last week"],
  ])("never takes directions that go on in words no rule knows as read: %s", (_, line) => {
    expect(read(OTHERS[0]!, line, OTHERS[1]!)[1]).toMatch(/unsure$/);
  });

  // A sentence that names a listed medicine says something of it, whatever its words: that row waits.
  it.each([
    ["moves when it is taken", "These days he takes the aspirin with his supper, not first thing."],
    ["says it is not started", "We are not starting the aspirin yet."],
  ])("leaves the medicine's own row for a look where a sentence %s", (_, sentence) => {
    const rows = read(...OTHERS, "Lisinopril 10 mg 1 tablet daily", sentence);
    expect(rows.find((row) => row.startsWith("Aspirin"))).toMatch(/unsure$/);
    expect(rows.filter((row) => /\| sure$/.test(row)).map((row) => row.split(" | ")[0])).not.toContain(
      "Aspirin",
    );
  });

  // What someone buys off the shelf, on a line shaped as the others: a row of its own that never ticks, and
  // that holds no other row.
  it.each([
    ["a name with its colon", "Refresh Tears: 1 drop in each eye as needed", "(Refresh Tears)"],
    ["a few words that end in as needed", "icy hot patch for shoulder prn", "(icy hot)"],
  ])("makes a row in doubt of %s, and its page keeps its ticks", (_, line, name) => {
    const rows = read(OTHERS[0]!, line, OTHERS[1]!, "Lisinopril 10 mg 1 tablet daily");
    expect(rows.filter((row) => /\| sure$/.test(row)).map((row) => row.split(" | ")[0])).toEqual([
      "Aspirin",
      "Metformin",
      "Lisinopril",
    ]);
    expect(rows.find((row) => row.startsWith(name))).toMatch(/unsure$/);
  });

  it.each([
    ["a field's label", "Started: 1 week ago"],
    ["a number to call", "Call me: 555-0142"],
  ])("makes no medicine of %s", (_, line) => {
    expect(read(...OTHERS, line).some((row) => row.startsWith("(Started") || row.startsWith("(Call"))).toBe(
      false,
    );
  });

  // The directions stay as printed; the time a row stands under is shown with its line, so it is never lost unseen.
  it("shows the time of day that heads a part of a page with each row under it, and holds no row for it", () => {
    const lines = [
      "BREAKFAST",
      "Aspirin 81 mg - one tablet",
      "Metformin 500 mg - one tablet",
      "BEDTIME",
      "Melatonin 5 mg - one gummy",
      "Lisinopril 10 mg - one tablet",
    ];
    expect(read(...lines)).toEqual([
      "Aspirin | 81 mg | one tablet | sure",
      "Metformin | 500 mg | one tablet | sure",
      "Melatonin | 5 mg | one gummy | sure",
      "Lisinopril | 10 mg | one tablet | sure",
    ]);
    expect(
      target.readRows({ lines: lines.map((text) => ({ text })), barcodes: [] }).map(({ source }) => source),
    ).toEqual([
      "BREAKFAST\nAspirin 81 mg - one tablet",
      "BREAKFAST\nMetformin 500 mg - one tablet",
      "BEDTIME\nMelatonin 5 mg - one gummy",
      "BEDTIME\nLisinopril 10 mg - one tablet",
    ]);
  });

  // What the time says is part of what the page says of a medicine: taken morning and night, it is two rows
  // that differ, and both wait.
  it("never makes one ticked row of a medicine listed under two times of day", () => {
    expect(
      read(
        "AM",
        "Metformin 500 mg 1 tablet",
        "Lisinopril 10 mg 1 tablet",
        "PM",
        "Metformin 500 mg 1 tablet",
        "Atorvastatin 20 mg 1 tablet",
      ),
    ).toEqual([
      "Metformin | 500 mg | 1 tablet | unsure",
      "Lisinopril | 10 mg | 1 tablet | sure",
      "Metformin | 500 mg | 1 tablet | unsure",
      "Atorvastatin | 20 mg | 1 tablet | sure",
    ]);
  });

  it("offers no wave for an unread line under times of day that it would not offer without them", () => {
    const rows = target.readRows({
      lines: [
        "MORNING",
        "Lisinopril 10 mg - 1 tablet",
        "Metformin 500 mg - 1 tablet",
        "NIGHT",
        "Simvastatin 40 mg - 1 tablet",
        "Call the nurse about what went 555-555-0142",
      ].map((text) => ({ text })),
      barcodes: [],
    });
    expect(rows.map((row) => row.why?.kind)).not.toContain("aside");
    expect(rows.filter((row) => !row.doubt)).toEqual([]);
  });

  it.each([
    [
      "a pharmacy's numbered lines",
      "Rx 1  Lisinopril 10 mg  one tablet daily",
      "Lisinopril | 10 mg | one tablet daily | sure",
    ],
    [
      "two dashes for a mark",
      "* Lisinopril 10 mg -- 1 at bedtime",
      "Lisinopril | 10 mg | 1 at bedtime | sure",
    ],
    [
      "capitals with how many were sent",
      "LISINOPRIL 10 MG TAB QTY 60 TAKE 1 TABLET EVERY 12 HOURS",
      "Lisinopril | 10 mg | TAKE 1 TABLET EVERY 12 HOURS | sure",
    ],
    [
      "a count by x",
      "timolol 0.5% 1 drop each eye 2x a day",
      "Timolol | 0.5% | 1 drop each eye 2x a day | sure",
    ],
    [
      "a pen's name after the medicine's",
      "Lantus SoloStar 100 units/mL 18 units at bedtime",
      "Lantus | 100 units/mL | 18 units at bedtime | sure",
    ],
    [
      "an inhaler's name after the medicine's",
      "Spiriva Respimat 2.5 mcg 2 puffs once daily",
      "Spiriva | 2.5 mcg | 2 puffs once daily | sure",
    ],
  ])("reads %s", (_, line, row) => {
    expect(read(OTHERS[0]!, line, OTHERS[1]!)).toEqual([others[0], row, others[1]]);
  });

  // What it comes as, in a word no label's form has, is no plain word of how it is taken.
  it("never takes a form's word before the mark for directions as read", () => {
    expect(read(OTHERS[0]!, "Vitamin D3 2000 IU softgel - 1 daily", OTHERS[1]!)[1]).toMatch(/unsure$/);
  });

  it("takes a column's name alone on its line for a heading, a cell to a line", () => {
    expect(
      read(
        "Medication",
        "Dose",
        "How to take",
        "Aspirin",
        "81 mg",
        "1 tablet daily",
        "Metformin",
        "500 mg",
        "1 tablet twice daily",
      ),
    ).toEqual(others);
  });

  it("holds no page for a title with a shop's number or a day of the month", () => {
    expect(read("ALDERWOOD RX #114", "Med sync list - pick up on the 5th", ...OTHERS)).toEqual(others);
  });
});
