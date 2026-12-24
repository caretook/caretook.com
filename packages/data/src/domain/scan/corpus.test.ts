import { describe, expect, it } from "vitest";
import { CORPUS } from "./corpus.fixture";
import { scorePage, scoreTable } from "./corpusScore";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS } from "./pages.fixture";
import { level } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const scores = CORPUS.map((page) =>
  scorePage(page, target.readRows({ lines: level(page.lines), barcodes: [] })),
);

/**
 * The points each page has now, short of all of them. A change to the rules may raise a number here (then
 * raise it here too, or take the page out when it has them all), and may lower none: a page not named has
 * every point. `CORPUS_TABLE=1` prints the table.
 */
const SHORT: Record<string, number> = {};

describe("the medication list corpus", () => {
  if (process.env.CORPUS_TABLE) process.stderr.write(`\n${scoreTable(scores)}\n`);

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
