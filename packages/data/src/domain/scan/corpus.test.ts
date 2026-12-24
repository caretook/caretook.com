import { describe, expect, it } from "vitest";
import { CORPUS } from "./corpus.fixture";
import { scorePages, scoreTable } from "./corpusScore";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { PAGE_DRUGS } from "./pages.fixture";

const NAMES = drugNames(PAGE_DRUGS);
const scores = scorePages(CORPUS, {
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
});

/**
 * The points each page has now, short of all of them. A change to the rules may raise a number here (then
 * raise it here too, or take the page out when it has them all), and may lower none: a page not named has
 * every point. `CORPUS_TABLE=1` prints the table. These pages are read with the fixtures' short
 * list of names; `listCorpus.test.ts` (apps/web) reads them, and the pages that were held out, with the app's.
 */
const SHORT: Record<string, number> = {
  // Read as current under a heading of state nobody wrote down ("Medications on hold", "Finished medications").
  NoteStateHeadings: 10,
  // An "On hold" column's yes and no are read the wrong way round.
  TableHoldColumn: 9,
  // An end hidden in a slot ("Started: 1/5/2026-3/4/2026", "Prescribed by: Dr. Lark COMPLETED") isn't read as one.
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

describe("the medication list corpus", () => {
  if (process.env.CORPUS_TABLE === "1") process.stderr.write(`\n${scoreTable(scores, true)}\n`);

  it("has pages of every kind of paper, none twice", () => {
    expect(new Set(CORPUS.map((page) => page.id)).size).toBe(CORPUS.length);
    expect(new Set(CORPUS.map((page) => page.paper)).size).toBe(6);
    expect(CORPUS.length).toBeGreaterThanOrEqual(25);
  });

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
