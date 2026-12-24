import { describe, expect, it } from "vitest";
import { foldSearchText } from "../search/search";
import { CORPUS } from "./corpus.fixture";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS } from "./pages.fixture";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
/** A word no list holds and no rule knows. */
const NONSENSE = "zqxvkt";

// Unknown means unsure: a word nobody understands, put at the end of any printed line of any page, may go
// into a value (where the person sees it) or leave its row in doubt. It never leaves a row sure without it:
// not in a prescriber's cell, a quantity's line or after a start date either.
describe("a word no rule understands", () => {
  const sure: string[] = [];
  for (const page of CORPUS)
    page.lines.forEach((line, at) => {
      const lines = page.lines.map((one, i) =>
        i === at ? { ...one, text: `${one.text} ${NONSENSE}` } : one,
      );
      for (const { reading, source, doubt } of target.readRows({ lines, barcodes: [] })) {
        if (!foldSearchText(source ?? "").includes(NONSENSE) || doubt) continue;
        const took = Object.values(reading.values).some((value) =>
          foldSearchText(value ?? "").includes(NONSENSE),
        );
        if (!took && reading.values.name) sure.push(`${line.text} -> ${reading.values.name}`);
      }
    });

  it("leaves no row sure, on any line of any page of the corpus", () => {
    expect(sure).toEqual([]);
  });
});
