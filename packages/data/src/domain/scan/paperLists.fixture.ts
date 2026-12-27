import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { PAPER_DRUGS } from "./papers.fixture";

/** The lists made-up papers are read with: a short list of names, no med times, a fixed now. */
export const paperListsOf = (drugs: readonly string[]) => {
  const names = drugNames(drugs);
  return {
    matchName: (text: string) => matchDrug(text, names),
    nearestNames: (text: string) => nearestDrugs(text, names),
    genericOf: (name: string) => genericOfDrug(name, names),
    nearName: (text: string) => nearDrug(text, names),
    passes: [],
    now: () => new Date("2027-12-23T18:00:00Z"),
  };
};

export const PAPER_LISTS = paperListsOf(PAPER_DRUGS);
