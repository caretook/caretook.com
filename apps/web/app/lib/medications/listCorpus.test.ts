import type { PageScore } from "@caretook/data/scan-corpus";

import { matchDrug, nearDrug, genericOfDrug, nearestDrugs } from "@caretook/data/domain";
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
