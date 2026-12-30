import type { QuickEntryPart, QuickEntryReading } from "../../db/schema/assistant/quickEntry";

import { AFTER_AMOUNT } from "./quickEntryFractions";
import { IMPLYING_UNITS, UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// A half right after a reading's number ("172 1/2", "172½", "172 and a half pounds"), which the parser leaves out
// of the value: the reading's own card asks which was meant, 172.5 or 172, and Save waits. The line and its other
// parts stay as they were read. Any other half is left alone. Pure and English only.

const GAP = "[^\\S\\n]";
const HALF =
  `(?:${GAP}*½|${GAP}+1[/⁄]2(?![\\d/⁄])|,?${GAP}+(?:and|&)${GAP}+` +
  `(?:½|1[/⁄]2(?![\\d/⁄])|(?:(?:a|one)${GAP}+)?half\\b))`;
/** A whole number, perhaps its unit, then a half. */
const NUMBER_AND_HALF = new RegExp(`(?<![\\d.,:/⁄-])(\\d+)(${GAP}*[a-z°%]+(?:/[a-z]+)?)??(${HALF})`, "gi");
/** Words that end in a vital's name, and at most a few small ones: "she weighs", "her temp today is". */
const NAMES_VITAL = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${VITAL_WORDS.map(([words]) => words.join("\\s+")).join("|")})` +
    `(?:\\s+(?:is|was|of|at|now|today|tonight|about|around|${Object.keys(UNIT_WORDS).join("|")}))*\\s*[:=]?\\s*$`,
  "iu",
);

/** Words that a half may be of, or a clock's: never a reading's own. */
const NOT_AFTER = new Set(["of", "de", "too", "more", "extra", "mas", "más"]);
const TELLS_WHEN = new Set("fasting before after during since until this at am pm noon midnight".split(" "));

const isUnit = (word: string) => Object.hasOwn(UNIT_WORDS, word.toLowerCase());

/** Whether what follows a half goes on after a reading: nothing, a mark, its unit, or a word on when or why. */
const goesOn = (rest: string, hasUnit: boolean): boolean => {
  const next = /^\s*\(?([^\s,;.]+)/.exec(rest)?.[1]?.toLowerCase();
  if (!next || /^\s*[,;.!?)]/.test(rest)) return true;
  // "half and half": what goes in the coffee.
  if (/^\s+(?:and|&)\s+half\b/i.test(rest)) return false;
  if (isUnit(next)) return !hasUnit && goesOn(rest.replace(/^\s*[^\s,;.]+/, ""), true);
  return !NOT_AFTER.has(next) && (AFTER_AMOUNT.has(next) || TELLS_WHEN.has(next));
};

const vitalOf = (reading: QuickEntryReading | undefined) => {
  const [action, ...more] = reading?.actions ?? [];
  return !more.length && action?.type === "logVital" ? action : null;
};

/** The part asked about, when its one half is a reading's; null leaves it as it was read. */
const asked = (part: QuickEntryPart, read: (text: string) => QuickEntryPart): QuickEntryPart | null => {
  const { text } = part;
  const [match, ...others] = [...text.matchAll(NUMBER_AND_HALF)];
  if (!match || others.length) return null;
  const [all, number = "", unit = "", half = ""] = match;
  if (unit && !isUnit(unit.trim())) return null;
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + all.length);
  if (!goesOn(after, !!unit)) return null;

  if (part.readings.some((r) => r.kind === "dose")) return null;
  const withHalf = read(`${before}${number}.5${unit}${after}`).readings[0];
  const without = read(`${before}${number}${unit}${after}`).readings[0];
  const [a, b] = [vitalOf(withHalf), vitalOf(without)];
  // The two may differ in one reading's value alone: a half of a time, or one that makes no reading, isn't asked about.
  if (!withHalf || !without || !a || !b || a.occurredAt !== b.occurredAt || a.note !== b.note) return null;
  if (withHalf.warnings.some((w) => w.blocking) || a.readings.length !== b.readings.length) return null;
  const changed = a.readings.filter((r, i) => JSON.stringify(r) !== JSON.stringify(b.readings[i]));
  if (changed.length !== 1 || a.readings.some((r, i) => r.type !== b.readings[i]!.type)) return null;

  // "1/2" may have been a date or something else's: the number alone keeps it, as the reading's note.
  const said = half.replace(/^[\s,]*(?:(?:and|&)\s+)?/i, "");
  const whole = { ...without, actions: [{ ...b, note: [said, b.note].filter(Boolean).join(", ") }] };
  const own = unit.trim() || (/^\s*([^\s,;.]+)/.exec(after)?.[1] ?? "");
  const named = (value: string) => (isUnit(own) ? `${value} ${own}` : value);
  const [more, less] = [named(`${number}.5`), named(number)];
  const message = `Choose the reading: “${all.trim()}” can be ${more} or ${less}.`;
  return {
    text,
    readings: [
      { ...whole, warnings: [...whole.warnings, { message, blocking: true }], asksAmount: true },
      { ...withHalf, amountChoice: more },
      { ...whole, amountChoice: less },
      ...part.readings.filter((r) => r.kind !== "vital"),
    ],
  };
};

/**
 * Where a chunk says a vital's number "and a half", from the number to the half's end: the "and" there never parts
 * the line. `names`: whether words open with a known medication, whose half one after a comma may be ("weight 172,
 * and a half, metformin").
 */
export const readingHalfSpans = (chunk: string, names: (rest: string) => boolean) =>
  [...chunk.matchAll(NUMBER_AND_HALF)].flatMap((match) => {
    const [all, , unit = "", half = ""] = match;
    if (!/^,?\s+(?:and|&)\s/i.test(half) || (unit && !isUnit(unit.trim()))) return [];
    const end = match.index + all.length;
    const rest = chunk.slice(end);
    const after = /^\s*([^\s,;.]+)/.exec(rest)?.[1] ?? "";
    const isVitals =
      NAMES_VITAL.test(chunk.slice(0, match.index)) ||
      [unit.trim(), after].some((word) => Object.hasOwn(IMPLYING_UNITS, word.toLowerCase()));
    const isOthers = /^\s*,/.test(rest) && names(rest.replace(/^[\s,]+/, ""));
    return isVitals && !isOthers && goesOn(rest, !!unit) ? [{ start: match.index, end }] : [];
  });

/**
 * A part as read, or, where a half stands right after its reading's number, asking which was meant. `read` reads one
 * part by itself.
 */
export const askReadingHalf = (
  part: QuickEntryPart,
  read: (text: string) => QuickEntryPart,
): QuickEntryPart => {
  if (!/½|1[/⁄]2|\bhalf\b/i.test(part.text)) return part;
  const best = part.readings[0];
  // A note read for certain is one the line asked for ("n: weight 172 1/2").
  if (best?.kind !== "vital" && (best?.kind !== "note" || best.confidence === 1)) return part;
  return asked(part, read) ?? part;
};
