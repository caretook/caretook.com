import type { LabResult } from "../../db/schema/timeline/labValues";

import { foldText } from "../core/foldText";
import { isLabUnit, labTestOf } from "./labTestLookup";

// A typed line of lab results ("sodium 131, potassium 4.1 H, vitamin B12 450") read into them. Pure. It never
// guesses: one piece it can't read whole, and it reads nothing, for half a report saved is worse than none.

/** The most words a listed name has, with room to spare. */
const NAME_WORDS = 10;
/** A number as typed: a point for decimals, no thousands mark, and nothing of a longer one after it. */
const NUMBER = String.raw`[-−]?(?:\d+(?:\.\d+)?|\.\d+)(?![\d.,/:]*\d)`;
const NUMBER_FIRST = new RegExp(String.raw`^${NUMBER}`);
/** A result with a number in it that is no number: a bound, a grade, a titer, a few to many. */
const SAID_NUMBER = new RegExp(
  String.raw`^(?:(?:<=|>=|[<>≤≥])\s?${NUMBER}|[1-4]\+|1:\d+|\d+\s?[-–]\s?\d+(?![\d.,/:-]))(?!\p{L})`,
  "u",
);
/** A result in words. */
const SAID_WORDS =
  /^(?:(?:not |none |un)detected|none seen|none|non[- ]?reactive|non[- ]?immune|no growth|negative|positive|neg|pos|detected|reactive|immune|equivocal|indeterminate|inconclusive|borderline|normal|abnormal|trace|small|moderate|large|rare|few|occasional|many|clear|cloudy|hazy|turbid|(?:dark |light |pale )?(?:yellow|straw|amber|orange|red|brown)|colorless|(?:a|b|ab|o) ?(?:positive|negative|pos|neg|[+-]))(?![\p{L}\p{N}])/iu;
const FLAG = /^\(?(high|low|h|l)\)?$/i;
/** Words between a test and its value that say nothing: "sodium was 131", "sodium: 131". */
const LINK = /^\s*(?:[:=→]|[-–]+>|[-–—](?=\s)|(?:is|was|of)(?=\s))\s*/i;
/** A word said after a listed name that belongs to it: "vitamin D level 28", "ANA titer 1:80". */
const SORT_WORD = /^\s+(?:level|count|titer|test)(?=[\s:=]|$)/i;
/** What joins two results, so it opens no name either. */
const JOIN = String.raw`(?:and|&|then|also|plus|next|but|as\s+well\s+as)`;
const JOINS_ON = new RegExp(String.raw`^${JOIN}(?![\p{L}\p{N}])`, "iu");
/** What else opens a piece that isn't its test's name: a small word, whose it is, or when ("my sodium", "yesterday sodium", "11/18 sodium"). */
const NOT_A_NAME =
  /^(?:an?(?=\s)|(?:with|or|up|down|now|was|is|than|about|before|after|prior|previous(?:ly)?|my|his|her|their|our|mom|dad|mom's|dad's|the|from|on|at|in|this|last|today'?s?|yesterday'?s?|tonight|drawn|taken|collected|results?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d+)(?![\p{L}\p{N}])|\d{1,4}[/-]\d)/iu;
/** What ends an unlisted name that is none: "up from 6.8". */
const NO_END = /\s(?:from|to|at|in|by|for|than|about|with|and|or)$/i;
/** What a lab line may say beside its results that is no lab's: a vital, a rating, a number of something. */
const NO_LAB =
  /^(?:weight|wt|height|bp|blood pressure|pulse|hr|heart rate|temp|temperature|pain|age|room|page|phone|number|order(?: number)?|cost)$/i;
/** A name ends on a letter, a number, a bracket or its own point or plus: a mark apart is its value's ("eGFR > 60"). */
const WHOLE_NAME = /(?:[\p{L}\p{N}%)]|(?<=\S)[.+])$/u;
/** What parts two results: a mark, a joining word, or a mark and such words after it; a comma inside a number parts nothing. */
const PARTS = new RegExp(
  String.raw`\s*(?:(?:(?<!\d),|,(?!\d)|[;\n])(?:\s*${JOIN}(?=\s))*|(?:\s${JOIN}(?=\s))+)\s*`,
  "iy",
);
const atPart = (text: string, at: number) => {
  PARTS.lastIndex = at;
  return PARTS.exec(text)?.[0].length ?? 0;
};

/** Where the piece that starts at `from` ends: at the next mark that parts results, else the text's end. */
const endOf = (text: string, from: number) => {
  for (let at = from; at < text.length; at++) if (atPart(text, at)) return at;
  return text.length;
};

/**
 * Where a test's name that starts at `from` ends: the longest listed one there, whatever commas it holds ("Glucose,
 * Urine", "CA 125"), else the words before the piece's first number. Null where there is no name.
 */
const nameEnd = (text: string, from: number): number | null => {
  const words = [...text.slice(from).matchAll(/[^\s,;:=]+/g)].slice(0, NAME_WORDS);
  for (const word of words.reverse()) {
    const end = from + word.index + word[0].length;
    const name = text.slice(from, end);
    if (!/[;\n]/.test(name) && WHOLE_NAME.test(name) && labTestOf(name))
      return end + (SORT_WORD.exec(text.slice(end))?.[0].length ?? 0);
  }
  const piece = text.slice(from, endOf(text, from));
  if (JOINS_ON.test(piece) || NOT_A_NAME.test(piece)) return null;
  const number = /\s(?=[<>≤≥]?=?\s?[-−]?\.?\d)/.exec(piece.replace(/[:=]/g, " "));
  const name = piece.slice(0, number?.index ?? 0).replace(/\s+(?:is|was|of)$/i, "");
  const whole = name.replace(/\s+[^\p{L}\p{N}%)]*$/u, "");
  if (!/\p{L}/u.test(whole) || !WHOLE_NAME.test(whole) || NO_END.test(whole) || NO_LAB.test(whole))
    return null;
  return from + whole.length;
};

/** What stands after a test's name: its value, then its unit and flag, if any, in either order. Null if more does. */
const readValue = (said: string): Omit<LabResult, "name"> | null => {
  const text = said.replace(LINK, "").trim();
  const words = SAID_NUMBER.exec(text)?.[0] ?? SAID_WORDS.exec(text)?.[0];
  const number = words ? undefined : NUMBER_FIRST.exec(text)?.[0];
  if (!words && !number) return null;
  const rest = text
    .slice((words ?? number)!.length)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const at = [0, rest.length - 1].find((i) => FLAG.test(rest[i] ?? ""));
  const flag = at === undefined ? undefined : FLAG.exec(rest.splice(at, 1)[0]!)![1]!;
  const unit = rest.join(" ");
  if (unit && !isLabUnit(unit)) return null;
  return {
    ...(words ? { text: words } : { value: Number(number!.replace("−", "-")) }),
    ...(unit && { unit }),
    ...(flag && { flag: /^h/i.test(flag) ? ("high" as const) : ("low" as const) }),
  };
};

/**
 * The results a typed line says, in its order, or null when any piece of it can't be read: a name with no value,
 * more after the value than a unit and a flag, a number with a thousands mark ("250,000"), or a test said twice.
 * Names, units and words are kept as typed.
 */
export const readLabLine = (typed: string): LabResult[] | null => {
  const text = typed.trim().replace(/(?<![,;.\s])[,;.\s]+$/, "");
  const results: LabResult[] = [];
  const said = new Set<string>();
  for (let at = 0; at < text.length;) {
    const named = nameEnd(text, at);
    if (named === null) return null;
    const name = text.slice(at, named).trim();
    const end = endOf(text, named);
    const value = readValue(text.slice(named, end));
    const test = labTestOf(name)?.name ?? foldText(name);
    if (!value || said.has(test)) return null;
    said.add(test);
    results.push({ name, ...value });
    at = end + atPart(text, end);
  }
  return results.length ? results : null;
};

/**
 * Where the name being typed at a lab line's end may start: after its last whole result, then after each mark since
 * then, for a listed name can hold a comma ("vitamin d, 25").
 */
export const labNameStarts = (text: string): number[] => {
  const starts: number[] = [];
  for (let at = 0; ;) {
    const named = nameEnd(text, at) ?? at;
    const end = endOf(text, named);
    if (end < text.length && readValue(text.slice(named, end))) starts.length = 0;
    else starts.push(at);
    if (end >= text.length) return starts;
    at = end + atPart(text, end);
  }
};
