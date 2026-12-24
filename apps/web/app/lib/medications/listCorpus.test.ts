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
      ),
    ).toEqual([
      "Tramadol",
      "Trazodone",
      "Hydroxyzine",
      "Hydralazine",
      "Metoprolol tartrate",
      "Omeprazole delayed-release",
    ]);
  });
});
