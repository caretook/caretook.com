import { describe, expect, it } from "vitest";
import { foldSearchText } from "../search/search";
import { CORPUS } from "./corpus.fixture";
import { drugNames, matchDrug, nearDrug, genericOfDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS } from "./pages.fixture";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
/**
 * Words no list holds and no rule knows, as a page may print them: small, with a capital as a name has, all
 * capitals as a stamp has, a mark that is no letter, and a word of state the rules have no place for there.
 */
const UNREAD = ["zqxvkt", "Zqxvkt", "ZQXVKT", "▲", "completed"];

const NAME_SLOT = /\b(?:prescrib|ordered by|doctor|dr\b|physician|provider|pharmacy)/i;
/** A pasted table's last column, where its head says it holds a person's name. */
const NAME_COLUMN = /\t(?:md|dr|doctor|prescriber|provider|physician|pharmacy)\s*$/i;

// Unknown means unsure: a word nobody understands, put at the end of any printed line of any page, may go
// into a value (where the person sees it) or leave its row in doubt. It never leaves a row sure without it:
// not in a prescriber's cell, a quantity's line or after a start date either.
describe("a word no rule understands", () => {
  it.each(UNREAD)(
    "leaves no row sure as %s, on any line of any page of the corpus",
    { timeout: 60_000 },
    (word) => {
      const sure: string[] = [];
      for (const page of CORPUS)
        page.lines.forEach((line, at) => {
          // After a person's name a word with a capital is a part of the name, for all anyone can tell.
          if (/^\p{Lu}/u.test(word) && NAME_SLOT.test(line.text)) return;
          // So it is at the end of a pasted table's row whose last column is a person's.
          const named = page.lines.some((one) => NAME_COLUMN.test(one.text)) && line.text.includes("\t");
          if (/^\p{Lu}/u.test(word) && named) return;
          const lines = page.lines.map((one, i) =>
            i === at ? { ...one, text: `${one.text} ${word}` } : one,
          );
          for (const { reading, source, doubt } of target.readRows({ lines, barcodes: [] })) {
            if (!foldSearchText(source ?? "").includes(foldSearchText(word)) || doubt) continue;
            const took = Object.values(reading.values).some((value) =>
              foldSearchText(value ?? "").includes(foldSearchText(word)),
            );
            // A word of state is no part of how a medicine is taken: in a value it is still unread.
            if ((!took || word === "completed") && reading.values.name)
              sure.push(`${page.id}: ${line.text} -> ${reading.values.name}`);
          }
        });
      expect(sure).toEqual([]);
    },
  );
});
