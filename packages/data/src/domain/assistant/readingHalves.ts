import type { QuickEntryPart } from "../../db/schema/assistant/quickEntry";

import { AMOUNT_UNITS } from "./quickEntryDoseWords";
import { AFTER_AMOUNT, GLYPHS } from "./quickEntryFractions";
import { UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// A half or another fraction right after a reading ("172 and a half", "172 1/2", "172¼"), which the parser leaves
// out of it: asked about before the line is saved, never read by itself. Pure and English only.

export type ReadingHalf = {
  /** The number and its half as they stand in the text, from `start` up to `end`. */
  heard: string;
  start: number;
  end: number;
  /** The number alone, as it stands. */
  number: string;
  /** What takes their place where the half is the reading's, its unit kept: "172.5 pounds". */
  half: string;
  /**
   * And where it isn't: "172 pounds". Where words that may be what the fraction is of stand after it, it stays with
   * them, a comma between: "172, a half sandwich".
   */
  whole: string;
};

type Read = (line: string) => readonly QuickEntryPart[];

const GLYPH = `[${Object.keys(GLYPHS).join("")}]`;
const SLASHED = "[1-7][/⁄][2348](?![\\d/⁄])";
const SAID = "(?:(?:(?:a|one)\\s+)?half|(?:a|one)\\s+quarter|three\\s+quarters)\\b";
/** A whole number, perhaps its unit, then a fraction as people type one and as dictation writes it. */
const HALF = new RegExp(
  `(?<![\\d.,:/])(\\d+)(\\s*[a-z°%]+(?:/[a-z]+)?)??` +
    `(?:\\s*(${GLYPH})|\\s+(${SLASHED})|,?\\s+(?:and|&)\\s+(${GLYPH}|${SLASHED}|${SAID}))`,
  "gi",
);
/** What a fraction is, below one: "½", "3/8", "a half", "three quarters". */
const valueOf = (fraction: string) => {
  const [over = 0, under = 1] = fraction.split(/[/⁄]/).map(Number);
  if (/^\d/.test(fraction)) return over < under ? over / under : null;
  return GLYPHS[fraction] ?? (/half$/i.test(fraction) ? 1 / 2 : /^three/i.test(fraction) ? 3 / 4 : 1 / 4);
};
/** Its decimals: ".5", ".333". */
const decimals = (value: number) => String(Math.round(value * 1000) / 1000).slice(1);

/** Words that go on after a reading, beside those after any amount (`AFTER_AMOUNT`): its units, the next one's name. */
const AFTER_READING = new Set([
  ...Object.keys(UNIT_WORDS),
  ...VITAL_WORDS.map(([words]) => words[0]!),
  ...(
    "fasting resting standing sitting lying over under during since until from without no not barefoot dressed " +
    "undressed is was but or up down right both mom dad gave took ate had"
  ).split(" "),
]);
/** What a fraction of is no reading's: a dose, or a measure of food or drink. */
const THING =
  /^(?:meds?|medicines?|medications?|syringes?|vials?|cups?|glass|glasses|bottles?|bowls?|cans?|plates?|slices?|pieces?|portions?|servings?|spoons?|spoonfuls?|sandwich|sandwiches|miles?|blocks?)$/;
/** Words a named thing never runs past, beside those after any amount: the line goes on with something else. */
const GOES_ON = /^(?:but|gave|given|give|took|ate|had|drank|without|no|not|during|since|until|from)$/;
/** "a quarter past 8", "half past six": a clock's; "after 8 hours" is how long. */
const CLOCK =
  /^\s+(?:to|til|till|after|before|past)\s+(?:noon\b|midnight\b|\d{1,2}\b(?!\s*(?:hours?|hrs?|h|min|minutes?|days?)\b))/i;
const WHOSE = /^(?:her|his|their|my)$/;
/** How long after or before something: "72 1/2 hour after her walk". */
const SPAN = /^\s+(?:an?\s+)?(?:hours?|hrs?)\s+(?:after|before|ago|later|into)\b/i;
/** A dose's strength next: "and a half 500 mg tablet". */
const STRENGTH = /^\s+\d[\d.,]*\s*(?:mg|mcg|milligrams?|micrograms?|units?)\b(?!\s*(?:\/|per\b))/i;

/** Whether a fraction is surely of something named after it: "half her pill", "1/2 cup of water", "a half of it". */
const isOfNext = (fraction: string, rest: string) => {
  if (STRENGTH.test(rest) || SPAN.test(rest)) return true;
  if (/quarters?$/i.test(fraction) ? CLOCK.test(rest) : /half$/i.test(fraction) && /^\s+past\b/i.test(rest))
    return true;
  const said = (/^[^,;.]*/.exec(rest)?.[0] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const [next = ""] = said;
  // "half her lunch", "half a banana", with no "a" before it: what it is of comes next.
  if (next === "of" || (/^half$/i.test(fraction) && (WHOSE.test(next) || /^(?:an?|the|mom|dad)$/.test(next))))
    return true;
  // "72 1/2 ml": the reading's own unit, or the dose's, which the two readings of the line tell apart.
  if (Object.hasOwn(UNIT_WORDS, next)) return false;
  for (const [i, word] of said.slice(0, 6).entries()) {
    // "her 500 mg tablet": a strength is part of the thing's name; any other number starts something else.
    if (/\d/.test(word))
      return /\d(?:mg|mcg|g)$/.test(word) || /^(?:mg|mcg|g|units?)$/.test(said[i + 1] ?? "");
    if (GOES_ON.test(word) || AFTER_AMOUNT.has(word)) return false;
    if (THING.test(word) || AMOUNT_UNITS.test(word)) return true;
  }
  return false;
};
/** Whether the words after may still be what the fraction is of: none that go on after a reading. */
const mayBeOfNext = (rest: string) => {
  const next = /^\s+(\p{L}[\p{L}\p{N}]*)/u.exec(rest)?.[1]?.toLowerCase();
  return !!next && !AFTER_AMOUNT.has(next) && !AFTER_READING.has(next);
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
    const fraction = match[3] ?? match[4] ?? match[5]!;
    const start = match.index;
    const end = start + heard.length;
    const rest = line.slice(end);
    const value = valueOf(fraction);
    if (!value || isOfNext(fraction, rest)) return [];
    const half = number + decimals(value) + unit;
    // An eighth may be a day too ("3/8").
    const isKept = mayBeOfNext(rest) || /[/⁄]8$/.test(fraction);
    const whole = number + unit + (isKept ? `, ${fraction}` : "");
    return [{ heard, start, end, number, half, whole }];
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
    // None gives a reading more: each is a dose's or another thing's.
    if (halves.length === 1 || !more) return [];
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
