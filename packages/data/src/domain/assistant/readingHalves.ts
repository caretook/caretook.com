import type { QuickEntryPart } from "../../db/schema/assistant/quickEntry";

import { AFTER_AMOUNT } from "./quickEntryFractions";
import { UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// A half right after a reading ("172 and a half", "172 1/2", "172½"), which the parser leaves out of it: asked
// about before the line is saved, never read by itself. Pure and English only.

export type ReadingHalf = {
  /** The number and its half as they stand in the text, from `start` up to `end`. */
  heard: string;
  start: number;
  end: number;
  /** The number alone, as it stands. */
  number: string;
  /** What takes their place where the half is the reading's, its unit kept: "172.5 pounds". */
  half: string;
  /** And where it isn't: "172 pounds". */
  whole: string;
};

type Read = (line: string) => readonly QuickEntryPart[];

/** A whole number, perhaps its unit, then a half as people type one and as dictation writes it. */
const HALF =
  /(?<![\d.,:/])(\d+)(\s*[a-z°%]+(?:\/[a-z]+)?)??(?:\s*½|\s+(?:and\s+)?1[/⁄]2(?![\d/⁄])|,?\s+and\s+(?:(?:a|one)\s+)?half\b)/gi;

/** Words that go on after a reading, beside those after any amount (`AFTER_AMOUNT`): its units, the next one's name. */
const AFTER_READING = new Set([
  ...Object.keys(UNIT_WORDS),
  ...VITAL_WORDS.map(([words]) => words[0]!),
  ...(
    "fasting resting standing sitting lying over under during since until from without is was but or up down " +
    "right both her his their mom dad"
  ).split(" "),
]);
/** Whose the thing named next is, after a half with no "a": "and half her pill". */
const WHOSE = new Set(["her", "his", "their", "my", "mom", "dad"]);
/** A dose's strength next: "and a half 500 mg tablet". */
const STRENGTH = /^\s+\d[\d.,]*\s*(?:mg|mcg|milligrams?|micrograms?|units?)\b(?!\s*(?:\/|per\b))/i;

/** Whether a half is said of something named after it: a cup of water, a sandwich, a pill. */
const isOfNext = (heard: string, rest: string) => {
  if (STRENGTH.test(rest)) return true;
  const next = /^\s+(\p{L}[\p{L}\p{N}]*)/u.exec(rest)?.[1]?.toLowerCase();
  if (!next) return false;
  if (next === "of" || (/and\s+half$/i.test(heard) && WHOSE.has(next))) return true;
  return !(AFTER_AMOUNT.has(next) || AFTER_READING.has(next));
};

/** The readings and the dose amounts a line is read as, each as one string to compare. */
const valuesOf = (parts: readonly QuickEntryPart[]) => {
  const actions = parts.flatMap((part) => part.readings[0]?.actions ?? []);
  return {
    vitals: actions.flatMap((action) =>
      action.type === "logVital" ? action.readings.map((reading) => JSON.stringify(reading)) : [],
    ),
    doses: actions.flatMap((action) => (action.type === "logDose" ? [action.amount ?? ""] : [])).join("|"),
  };
};
/** How many readings `after` has that `before` hasn't, counted: two of one line may be the same. */
const gained = (before: readonly string[], after: readonly string[]) => {
  const left = [...before];
  return after.filter((vital) => {
    const at = left.indexOf(vital);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  }).length;
};

const lineHalves = (line: string, read: Read): ReadingHalf[] => {
  const found = [...line.matchAll(HALF)].flatMap((match): ReadingHalf[] => {
    const [heard, number = "", unit = ""] = match;
    if (unit && !Object.hasOwn(UNIT_WORDS, unit.trim().toLowerCase())) return [];
    const start = match.index;
    const end = start + heard.length;
    if (isOfNext(heard, line.slice(end))) return [];
    return [{ heard, start, end, number, half: `${number}.5${unit}`, whole: number + unit }];
  });
  if (!found.length) return [];
  const before = valuesOf(read(line));
  /** A half its own comma ends is the reading's, though the parser gives it to the dose after. */
  const isEnded = ({ end }: ReadingHalf) => /^\s*[,;.]/.test(line.slice(end));
  // All at once first, then by halves of them: the line is read again as few times as the answer allows.
  const lost = (halves: readonly ReadingHalf[]): ReadingHalf[] => {
    let written = "";
    let at = 0;
    for (const one of halves) {
      written += line.slice(at, one.start) + one.half;
      at = one.end;
    }
    const after = valuesOf(read(written + line.slice(at)));
    const more = gained(before.vitals, after.vitals);
    const isDoses = after.doses !== before.doses && !halves.every(isEnded);
    if (!isDoses && more >= halves.length) return [...halves];
    if (halves.length === 1) return [];
    const middle = Math.ceil(halves.length / 2);
    return [...lost(halves.slice(0, middle)), ...lost(halves.slice(middle))];
  };
  return lost(found);
};

/**
 * The halves said after a reading that the line, read as it stands, leaves out: those with which ".5" written into
 * the number gives a reading the line doesn't. A half that is a dose's own ("172 and a half tablet of metformin")
 * changes the dose too, and isn't the reading's. `read` is the parser's reading of one line; each line is an entry
 * of its own.
 */
export const readingHalves = (text: string, read: Read): ReadingHalf[] => {
  let at = 0;
  return text.split("\n").flatMap((line) => {
    const start = at;
    at += line.length + 1;
    return lineHalves(line, read).map((one) => ({ ...one, start: one.start + start, end: one.end + start }));
  });
};
