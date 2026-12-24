import { describe, expect, it } from "vitest";
import { CORPUS } from "./corpus.fixture";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { FRESH } from "./fresh.fixture";
import { HELDOUT } from "./heldout.fixture";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS, typed } from "./pages.fixture";
import { level } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const sureOn = (lines: Parameters<typeof level>[0]) =>
  target
    .readRows({ lines: level(lines), barcodes: [] })
    .filter(({ doubt }) => !doubt)
    .map(({ reading }) => reading.values.name ?? reading.values.nameRead);

// A page that speaks of state anywhere has no sure row: a stopped medicine never opens ticked as current
// because the rules read the word of the wrong line, or didn't know it. The words here are the test's own,
// not the rules'.
const STATE = /\b(?:stop|hold|held|discontinu|complet|inactiv|past|old|chang|replac|finish|d\/c|dc|status)/i;

describe("a page that speaks of state", () => {
  const pages = [...CORPUS, ...FRESH, ...HELDOUT].filter((page) =>
    page.lines.some((line) => STATE.test(line.text)),
  );

  it.each(pages.map((page) => [page.id, page] as const))("leaves no row of %s sure", (_, page) => {
    expect(sureOn(page.lines)).toEqual([]);
  });

  it.each([
    ["a state alone between entries", "Discontinued"],
    ["a heading nobody wrote down", "DC meds"],
    ["an order as a heading", "Do not take these medications"],
    ["a range of days with no spaces", "Started: 1/5/2026-3/4/2026"],
    ["a state after a prescriber", "PRESCRIBED BY: DR LARK COMPLETED"],
    ["a cross in a slot", "Refills: 0 ✗"],
    ["a word of an old list", "Old:"],
  ])("leaves no row sure for %s", (_, line) => {
    const rest = ["Metformin 500 mg tablet", "Take 1 tablet twice daily"];
    expect(sureOn(typed("Lisinopril 10 mg tablet", "Take 1 tablet daily", line, ...rest))).toEqual([]);
    // The same page without the line: both rows are sure.
    expect(sureOn(typed("Lisinopril 10 mg tablet", "Take 1 tablet daily", ...rest))).toHaveLength(2);
  });

  it("keeps a caution in the directions from unticking the page", () => {
    expect(
      sureOn(
        typed(
          "Lisinopril 10 mg tablet",
          "Take 1 tablet daily. Do not take with potassium supplements unless told to",
          "Metformin 500 mg tablet",
          "Take 1 tablet twice daily",
        ),
      ),
    ).toContain("Metformin");
  });
});
