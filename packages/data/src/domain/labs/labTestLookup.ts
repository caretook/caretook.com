import type { LabTest } from "./labTestList";

import { foldText } from "../core/foldText";
import { LAB_TESTS } from "./labTestList";

// The one way to the list of common lab tests: which test a name is, the listed name a misread one can only be,
// a test's units, the tests a typed text finds, and which saved names have one history (`labHistoryKey`: a test's
// page, the booklet, visit prep, an assistant's list). It only helps: a name it doesn't know gives nothing, and is a
// test all the same. What is one test when saving, once per report, is `labTestKey`'s to say, never this list's.

export type { LabTest } from "./labTestList";

/**
 * A test's name as compared: lower case, no accents, marks and runs of spaces made one space. "%" stays, a word of
 * its own, for it tells two tests apart ("CD4" is a count, "CD4 %" a share).
 */
export const foldLabName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/%/g, " % ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();

/** Every name of a test, its own first. */
const namesOf = ({ name, es, others }: LabTest): string[] => [name, ...(es ? [es] : []), ...others];

type Listed = {
  test: LabTest;
  words: string[];
  /** The name in each listed spelling. */ spellings: string[];
};
type Index = {
  names: ReadonlyMap<string, Listed>;
  /** The names again, by their letters alone, whatever spaces part them. */
  closed: ReadonlyMap<string, Listed>;
  /** The names again, by how many words each has. */
  byWords: ReadonlyMap<number, readonly Listed[]>;
  /** What a urine panel prints for each of its tests, and the name that test is saved under. */
  urine: ReadonlyMap<string, { test: LabTest; name: string }>;
  /** The names with a history of their own (`apart`), and that history's key. */
  apart: ReadonlyMap<string, string>;
};

let built: Index | undefined;
/** A listed test's key: the line break keeps it from ever being a name's own (`labTestKey` has none). */
const listedKey = (test: LabTest) => `listed\n${test.name}`;

/** The list by its folded names, built once, on first use. */
const index = (): Index => {
  if (built) return built;
  const names = new Map<string, Listed>();
  const urine = new Map<string, { test: LabTest; name: string }>();
  const apart = new Map<string, string>();
  for (const test of LAB_TESTS) {
    for (const name of namesOf(test)) {
      const folded = foldLabName(name);
      const listed = names.get(folded) ?? { test, words: folded.split(" "), spellings: [] };
      listed.spellings.push(name);
      names.set(folded, listed);
    }
    for (const [i, group] of (test.apart ?? []).entries())
      for (const name of group) apart.set(foldLabName(name), `${listedKey(test)}\n${i}`);
    for (const bare of test.bareEs ?? []) urine.set(foldLabName(bare), { test, name: test.es ?? test.name });
    for (const bare of test.bare ?? []) urine.set(foldLabName(bare), { test, name: test.name });
  }
  const closed = new Map(
    [...names].reverse().map(([folded, listed]) => [folded.replaceAll(" ", ""), listed]),
  );
  const byWords = new Map<number, Listed[]>();
  for (const listed of names.values())
    byWords.set(listed.words.length, [...(byWords.get(listed.words.length) ?? []), listed]);
  return (built = { names, closed, byWords, urine, apart });
};

/** The test a name is, by any of its names. With `urine`, a bare name ("Glucose") is the urine test's first. */
export const labTestOf = (name: string, { urine = false } = {}): LabTest | undefined => {
  const folded = foldLabName(name);
  return (urine ? index().urine.get(folded)?.test : undefined) ?? index().names.get(folded)?.test;
};

/**
 * What makes two saved names one test in a history: the listed test both are ("Sodium", "Sodium, Serum", "Na"), but
 * for a name listed with a history of its own ("Glucose, Fasting"). A name the list doesn't hold goes by case and
 * spaces alone, as `labTestKey` does. Never for saving: a report may hold two of a test's names.
 */
export const labHistoryKey = (name: string): string => {
  const own = index().apart.get(foldLabName(name));
  if (own) return own;
  const test = labTestOf(name);
  return test ? listedKey(test) : foldText(name);
};

/**
 * The name of the urine test a urine panel's bare name stands for ("Glucose, Urine" for "Glucose", its Spanish name
 * for the Spanish one); undefined for a name that is no such one.
 */
export const urineLabName = (printed: string): string | undefined =>
  index().urine.get(foldLabName(printed))?.name;

/**
 * Whether a printed name is wholly one listed test's. One listed only with a "/" or ":" in it counts only where
 * the page prints that mark: "BUN Creatinine" without it may be two tests side by side.
 */
export const isListedLabName = (printed: string): boolean => {
  const listed = index().names.get(foldLabName(printed));
  return !!listed && (/[/:]/.test(printed) || listed.spellings.some((name) => !/[/:]/.test(name)));
};

/** One letter off: a letter changed, lost or added. */
const oneOff = (a: string, b: string) => {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.length === long.length
    ? short.slice(i + 1) === long.slice(i + 1)
    : short.slice(i) === long.slice(i + 1);
};
/** The fewest letters of a word that a letter off still tells: a shorter one ("AST", "ALT") is another test. */
const TELLING = 5;
const lettersIn = (word: string) => word.replace(/[^\p{L}]/gu, "").length;
const digitsIn = (word: string) => word.replace(/\P{N}/gu, "");
/** Whether two names differ by one letter of one long word, every digit the same ("B1" and "B12" are two tests). */
const isLetterOff = (mine: readonly string[], theirs: readonly string[]) => {
  const at = mine.findIndex((word, i) => word !== theirs[i]);
  const [one, other] = [mine[at], theirs[at]];
  return (
    mine.length === theirs.length &&
    !!one &&
    !!other &&
    oneOff(one, other) &&
    mine.slice(at + 1).every((word, i) => word === theirs[at + 1 + i]) &&
    Math.min(lettersIn(one), lettersIn(other)) >= TELLING &&
    digitsIn(one) === digitsIn(other)
  );
};

/**
 * The listed name, as listed, that a misread one can only be: the same letters with the spaces elsewhere ("Hemo
 * globin A1c"), or one letter off ("Potasium"). Undefined for a listed name itself, and where two tests are as near.
 */
export const nearLabName = (name: string): string | undefined => {
  const folded = foldLabName(name);
  const { names, closed, byWords } = index();
  if (!folded || names.has(folded)) return undefined;
  const parted = closed.get(folded.replaceAll(" ", ""));
  if (parted) return parted.spellings[0];
  const words = folded.split(" ");
  const near = (byWords.get(words.length) ?? []).filter((listed) => isLetterOff(words, listed.words));
  return new Set(near.map(({ test }) => test)).size === 1 ? near[0]!.spellings[0] : undefined;
};

/** The most units offered for a test: a tap each, on a phone. */
const MOST_UNITS = 3;
/** A unit as compared: case, spaces and the ways to write a millionth ("µg", "mcg", "ug") alike. */
const foldUnit = (unit: string) =>
  unit
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[µμ]|mc/g, "u");

/** The units to offer for a test: the usual one, then the others; none for one that has none by its nature. */
export const labUnitsOf = (test: LabTest | undefined): string[] => {
  if (!test || test.unit === null) return [];
  const units = [...(test.unit === "words" ? [] : [test.unit]), ...(test.units ?? [])];
  const seen = new Set<string>();
  return units.filter((unit) => !seen.has(foldUnit(unit)) && seen.add(foldUnit(unit))).slice(0, MOST_UNITS);
};

/** A unit's shape: something for each volume, amount, field or time a lab counts by, or a share. */
const UNIT_SHAPE =
  /^(?:%|sec(?:ond)?s?|index|ratio|(?:[a-zµμ%\d^*.()]*(?: feu| ddu)?)\/ ?(?:[dmuµμn]?l|mcl|mm3|mm|hpf|lpf|hr?|min|day|24 ?hr?|[kmu]?g|mmol|mol|100 wbc)(?:[ /][a-z\d./²]+)?)$/i;
let units: ReadonlySet<string> | undefined;
/** Whether a text is a unit a lab result is given in: a listed test's, or one by its shape. */
export const isLabUnit = (text: string): boolean => {
  units ??= new Set(LAB_TESTS.flatMap((test) => [test.unit ?? "", ...(test.units ?? [])]).map(foldUnit));
  const folded = foldUnit(text);
  return folded !== "words" && ((!!folded && units.has(folded)) || UNIT_SHAPE.test(text.trim()));
};

/** A result in a dipstick's words, where blood's test gives a number. */
export const DIPSTICK = /^(?:neg|trace|traza|small|moderate|large|\d ?\+|\++$)/i;

/**
 * Whose a row is that prints a name both blood's and urine's have, by what the row itself prints. Urine's: a count a
 * microscope's field ("/hpf"), or a dipstick's words ("Negative" for glucose). Blood's: cells counted by the thousand
 * or million ("x10E3/uL"), or a normal range that starts above zero for what urine should have none of (glucose
 * 70 to 99). Undefined for none of these, or signs of both: the person is asked. Keep it this short: a sign that needs
 * an exception goes.
 */
export const plainSpecimen = (
  printed: string,
  { unit = "", low, result = "" }: { unit?: string; low?: string; result?: string },
): "urine" | "blood" | undefined => {
  const urine = index().urine.get(foldLabName(printed))?.test;
  if (!urine) return undefined;
  const words = urine.unit === "words";
  const urines = /^\/[hl]pf$/.test(foldUnit(unit)) || (words && DIPSTICK.test(result.trim()));
  const bloods =
    (urine.unit === "/hpf" && /10\D{0,2}\d|^[kmt]\//.test(foldUnit(unit))) || (words && Number(low) > 0);
  return urines === bloods ? undefined : urines ? "urine" : "blood";
};

/** How well a typed text finds a name, best first: typed in full, the name starts with it, a later word does. */
type LabNameRank = 0 | 1 | 2;

/** How a typed text finds a name: every typed word must start a word of it. Null where it doesn't, or is empty. */
export const labNameRank = (query: string, name: string): LabNameRank | null => {
  const [typed, folded] = [foldLabName(query), foldLabName(name)];
  if (!typed) return null;
  if (typed === folded) return 0;
  if (folded.startsWith(typed)) return 1;
  const words = folded.split(" ");
  return typed.split(" ").every((word) => words.some((one) => one.startsWith(word))) ? 2 : null;
};

/** A test a typed text finds, by the best of its names. */
type LabTestFound = { test: LabTest; name: string; rank: LabNameRank };

/**
 * The tests a typed text finds by any of their names, the best found first, each once. A test's main Spanish name
 * (`es`) finds it only where no other name does, unless the reader's own language is Spanish (`spanish`).
 */
export const searchLabTests = (query: string, { spanish = false } = {}): LabTestFound[] => {
  if (!foldLabName(query)) return [];
  const bestOf = (test: LabTest, names: readonly string[]) => {
    let best: LabTestFound | undefined;
    for (const name of names) {
      const rank = labNameRank(query, name);
      if (rank !== null && (!best || rank < best.rank)) best = { test, name, rank };
    }
    return best;
  };
  const found = LAB_TESTS.flatMap((test) => {
    const best = spanish
      ? bestOf(test, namesOf(test))
      : (bestOf(test, [test.name, ...test.others]) ?? bestOf(test, test.es ? [test.es] : []));
    return best ? [best] : [];
  });
  return found.sort((a, b) => a.rank - b.rank);
};
