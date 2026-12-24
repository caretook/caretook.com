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

// A stopped medicine never opens ticked as current. Where a page's state is tied to one row (on that
// medicine's own lines, in a status column read whole, under a heading the rules know) the other rows keep
// their ticks; where it can't be tied to a row, none of the page's rows is sure.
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
  ])("leaves no row of the page sure for %s", (_, line) => {
    expect(sureOn(NAME, DIRECTIONS, line, ...REST)).toEqual([]);
  });

  it.each([
    ["a range of days with no spaces", "Started: 1/5/2026-3/4/2026"],
    ["a state after a prescriber", "PRESCRIBED BY: DR LARK COMPLETED"],
    ["an ending in its directions", "Take 1 tablet daily - completed 3/4"],
    ["what replaced it", "REPLACED BY LOSARTAN 50 MG DAILY"],
    ["a caution", "Do not stop taking without asking your doctor"],
  ])("leaves only its own row unsure for %s on a medicine's own lines", (_, line) => {
    expect(sureOn(NAME, DIRECTIONS, line, ...REST)).toEqual(["Metformin"]);
  });

  it("keeps the ticks of the rows a status column, read whole, says are current", () => {
    const table = [
      "Medication\tStrength\tDirections\tStatus",
      "Lisinopril\t10 mg\tTake 1 tablet daily\tActive",
      "Warfarin\t5 mg\tTake 1 tablet daily\tDiscontinued",
    ];
    expect(sureOn(...table, "Metformin\t500 mg\tTake 1 tablet twice daily\tActive")).toEqual([
      "Lisinopril",
      "Metformin",
    ]);
    // A cell the rules can't read, or an empty one, and the column ties nothing.
    expect(sureOn(...table, "Metformin\t500 mg\tTake 1 tablet twice daily\tsee note")).toEqual([]);
    expect(sureOn(...table, "Metformin\t500 mg\tTake 1 tablet twice daily\t")).toEqual([]);
  });

  it("takes past and old for a state only where they say one, and a struck line for its own", () => {
    expect(sureOn(NAME, DIRECTIONS, ...REST, "Take for the past week as needed")).toContain("Lisinopril");
    expect(sureOn("Past medications", NAME, DIRECTIONS, ...REST)).toEqual([]);
    expect(sureOn("~~Lisinopril 10 mg tablet~~", DIRECTIONS, ...REST)).toEqual(["Metformin"]);
  });
});
