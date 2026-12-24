import { describe, expect, it } from "vitest";
import { CORPUS } from "./corpus.fixture";
import { scorePages } from "./corpusScore";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { FRESH } from "./fresh.fixture";
import { HELDOUT } from "./heldout.fixture";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS, typed } from "./pages.fixture";
import { level } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const lists = {
  matchName: (text: string) => matchDrug(text, NAMES),
  nearestNames: (text: string) => nearestDrugs(text, NAMES),
  nearName: (text: string) => nearDrug(text, NAMES),
};
const target = medicationListTarget({ ...lists, passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
const sureOn = (...lines: string[]) =>
  target
    .readRows({ lines: level(typed(...lines)), barcodes: [] })
    .filter(({ doubt }) => !doubt)
    .map(({ reading }) => reading.values.name ?? reading.values.nameRead);

// A stopped medicine never opens ticked as current. Which row a word of state is meant of is beyond the rules,
// so a page that has one anywhere has no sure row; only a status column, every cell of it read, keeps the ticks
// of the rows it says are current.
describe("a page that speaks of state", () => {
  it("reads no stopped medicine of any made-up page as sure", () => {
    const sure = scorePages([...CORPUS, ...FRESH, ...HELDOUT], lists).flatMap((page) =>
      page.stoppedSure.map((name) => `${page.id}: ${name}`),
    );
    expect(sure).toEqual([]);
  });

  const [NAME, DIRECTIONS, ...REST] = [
    "Lisinopril 10 mg tablet",
    "Take 1 tablet daily",
    "Metformin 500 mg tablet",
    "Take 1 tablet twice daily",
  ] as const;
  it.each([
    ["a state alone between entries", "Discontinued"],
    ["a heading nobody wrote down", "DC meds"],
    ["an order as a heading", "Do not take these medications"],
    ["a cross in a slot", "Refills: 0 ✗"],
    ["a word of an old list", "Old:"],
    ["a long heading under a medicine", "On hold until your surgeon says to restart:"],
    ["a range of days with no spaces", "Started: 1/5/2026-3/4/2026"],
    ["a state after a prescriber", "PRESCRIBED BY: DR LARK COMPLETED"],
    ["an ending in the directions", "Take 1 tablet daily - completed 3/4"],
    ["what replaced it", "REPLACED BY LOSARTAN 50 MG DAILY"],
    ["a sentence about the rows over it", "The first of these was stopped in March"],
    ["a line struck through", "~~Warfarin 5 mg tablet~~"],
  ])("leaves no row of the page sure for %s", (_, line) => {
    expect(sureOn(NAME, DIRECTIONS, line, ...REST)).toEqual([]);
    // The same page without the line: both rows are sure.
    expect(sureOn(NAME, DIRECTIONS, ...REST)).toHaveLength(2);
  });

  it("keeps the ticks of the rows a status column says are current, only where every cell of it was read", () => {
    const table = [
      "Medication\tStrength\tDirections\tStatus",
      "Lisinopril\t10 mg\tTake 1 tablet daily\tActive",
      "Warfarin\t5 mg\tTake 1 tablet daily\tDiscontinued",
    ];
    const last = "Metformin\t500 mg\tTake 1 tablet twice daily\t";
    expect(sureOn(...table, `${last}Active`)).toEqual(["Lisinopril", "Metformin"]);
    expect(sureOn(...table, `${last}see note`)).toEqual([]);
    expect(sureOn(...table, last)).toEqual([]);
    // A word of state anywhere else on the page, and the column ties nothing.
    expect(sureOn(...table, `${last}Active`, "Old list, updated in March")).toEqual([]);
  });

  it("keeps a caution that names no state from unticking the page", () => {
    expect(
      sureOn(NAME, `${DIRECTIONS}. Do not take with potassium supplements unless told to`, ...REST),
    ).toContain("Metformin");
  });
});
