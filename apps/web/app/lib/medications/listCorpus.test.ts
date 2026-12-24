import type { PageScore } from "@caretook/data/scan-corpus";

import { matchDrug, nearDrug, nearestDrugs } from "@caretook/data/domain";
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
  // A form's word taken for a verb beside directions with none ("nasal spray", "1 spray in one nostril").
  F10EmergencyRx: 15,
  // A letter's sentences: "I have stopped her …", "I have started … 12.5 mg daily" give no row.
  F11SpecialistLetter: 16,
  // Names no list has and no strength beside them, and a name ending in digits ("CoQ10") before its directions.
  F15SupplementsShots: 31,
  // A word cut in two by the line's end ("DAI" / "LY").
  F20FaultsPasted: 23,
};

describe("the medication list corpus, read with the app's names", () => {
  if (process.env.CORPUS_TABLE === "1") process.stderr.write(`\n${scoreTable(scores, true)}\n`);

  it.each(scores.map((score) => [score.id, score] as const))(
    "reads page %s no worse than before",
    (id, score) => {
      expect(score.right).toBeGreaterThanOrEqual(SHORT[id] ?? score.of);
    },
  );

  it("names in its list of short pages only pages that are short", () => {
    const short = Object.fromEntries(
      scores.filter((score) => score.right < score.of).map((score) => [score.id, score.right]),
    );
    expect(SHORT).toEqual(short);
  });
});
