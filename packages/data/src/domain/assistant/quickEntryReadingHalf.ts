import type { QuickEntryPart, QuickEntryReading } from "../../db/schema/assistant/quickEntry";
import type { VitalType } from "../../db/schema/timeline/vitals";

import { AFTER_AMOUNT } from "./quickEntryFractions";
import { findTime } from "./quickEntryTime";
import { IMPLYING_UNITS, MEASURE_OF, UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// A half right after a reading's number ("172 1/2", "172½", "172 and a half pounds"), which the parser leaves out
// of the value: the reading's own card asks which was meant, 172.5 or 172, and Save waits. The line and its other
// parts stay as they were read. Any other half is left alone. Pure and English only.

const GAP = "[^\\S\\n]";
const HALF =
  `(?:${GAP}*½|${GAP}+1[/⁄]2(?![\\d/⁄])|,?${GAP}+(?:and|&)${GAP}+` +
  `(?:½|1[/⁄]2(?![\\d/⁄])|(?:(?:a|one)${GAP}+)?half\\b))`;
/** A whole number, perhaps its unit, then a half. */
const NUMBER_AND_HALF = new RegExp(`(?<![\\d.,:/⁄-])(\\d+)(${GAP}*[a-z°%]+(?:/[a-z]+)?)??(${HALF})`, "gi");
const VITAL = `(?:${VITAL_WORDS.map(([words]) => words.join("\\s+")).join("|")})`;
/** Words that end in a vital's name, and at most a few small ones: "she weighs", "her temp today is". */
const NAMES_VITAL = new RegExp(
  `(?<![\\p{L}\\p{N}])${VITAL}` +
    `(?:\\s+(?:is|was|of|at|now|today|tonight|about|around|${Object.keys(UNIT_WORDS).join("|")}))*\\s*[:=]?\\s*$`,
  "iu",
);
/** The next reading, begun with no mark before it: "… hr 72", "… her O2 sat is 97". */
const NEXT_READING = new RegExp(
  `^\\s+(?:(?:her|his|their|the)\\s+)?${VITAL}(?:\\s+(?:is|was|of|at))*\\s*[:=]?\\s*\\d`,
  "i",
);

/** Words that a half may be of, or a clock's: never a reading's own. */
const NOT_AFTER = new Set(["of", "de", "too", "more", "extra", "mas", "más"]);
const TELLS_WHEN = new Set(
  (
    "fasting resting standing sitting lying before after during since until from this at am pm noon midnight " +
    "but or up down without barefoot dressed undressed"
  ).split(" "),
);

const isUnit = (word: string) => Object.hasOwn(UNIT_WORDS, word.toLowerCase());
/** Whether a unit is one the vital is measured in: "99 1/2 hour after meds" is a time, not a temperature. */
const measures = (word: string, type: VitalType) => {
  const unit = UNIT_WORDS[word.toLowerCase()]!;
  return "fixed" in unit ? unit.fixed.includes(type) : unit.measure === MEASURE_OF[type];
};
/** The unit right after a half, unless it opens the next reading ("172 1/2 hr 72"). */
const unitAfter = (rest: string) => {
  const word = NEXT_READING.test(rest) ? "" : (/^\s*([^\s,;.]+)/.exec(rest)?.[1] ?? "");
  return isUnit(word) ? word : "";
};
/** Whether words open with a time: "@0830", "8am", "yesterday". "An hour ago" may be half of one. */
const opensWithTime = (rest: string) => {
  const words = rest.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 4);
  if (/^(?:an?|past|to|til|till)$/.test(words[0] ?? "")) return false;
  return !!findTime(words.map((word) => word.replace(/[,;.!?)]+$/, "")))?.used.has(0);
};

/** Whether what follows a half goes on after a reading: nothing, a mark, its unit, or a word on when or why. */
const goesOn = (rest: string, hasUnit: boolean): boolean => {
  const next = /^\s*\(?([^\s,;.]+)/.exec(rest)?.[1]?.toLowerCase();
  if (!next || /^\s*[,;.!?)]/.test(rest)) return true;
  // "half and half": what goes in the coffee.
  if (/^\s+(?:and|&)\s+half\b/i.test(rest)) return false;
  if (NEXT_READING.test(rest)) return true;
  if (isUnit(next)) return !hasUnit && goesOn(rest.replace(/^\s*[^\s,;.]+/, ""), true);
  return !NOT_AFTER.has(next) && (AFTER_AMOUNT.has(next) || TELLS_WHEN.has(next) || opensWithTime(rest));
};

const SAYS_HALF = /½|1[/⁄]2|\bhalf\b/i;
type Read = (text: string) => QuickEntryPart;

const vitalOf = (reading: QuickEntryReading | undefined) => {
  const [action, ...more] = reading?.actions ?? [];
  return !more.length && action?.type === "logVital" ? action : null;
};

/** The matches of a number and its half, each written by `write`, the rest of the text as it is. */
const written = (
  text: string,
  halves: readonly RegExpExecArray[],
  write: (match: RegExpExecArray) => string,
) => {
  let at = 0;
  let out = "";
  for (const match of halves) {
    out += text.slice(at, match.index) + write(match);
    at = match.index + match[0].length;
  }
  return out + text.slice(at);
};
const unitOf = (text: string, match: RegExpExecArray) =>
  match[2]?.trim() || unitAfter(text.slice(match.index + match[0].length));
/** The half's own words: "a half", "1/2". */
const halfOf = (said: string) => said.replace(/^[\s,]*(?:(?:and|&)\s+)?/i, "");

/**
 * The two ways a text with these halves reads, or null where they aren't all a reading's. The two may differ only in
 * as many readings' values: a half of a time, or one that makes no reading, isn't asked about.
 */
const bothWays = (text: string, halves: readonly RegExpExecArray[], read: Read) => {
  const withHalf = read(written(text, halves, ([, number, unit = ""]) => `${number}.5${unit}`)).readings[0];
  const whole = read(written(text, halves, ([, number, unit = ""]) => `${number}${unit}`)).readings[0];
  const [a, b] = [vitalOf(withHalf), vitalOf(whole)];
  if (!withHalf || !whole || !a || !b || a.occurredAt !== b.occurredAt || a.note !== b.note) return null;
  if (withHalf.warnings.some((w) => w.blocking) || a.readings.length !== b.readings.length) return null;
  if (a.readings.some((one, i) => one.type !== b.readings[i]!.type)) return null;
  const changed = a.readings.filter((one, i) => JSON.stringify(one) !== JSON.stringify(b.readings[i]));
  if (changed.length !== halves.length) return null;
  const units = halves.map((match) => unitOf(text, match));
  if (units.some((unit) => unit && !changed.some(({ type }) => measures(unit, type)))) return null;
  return { withHalf, whole, halves, units, vital: b };
};

/**
 * A text asked about, where a half stands right after a reading's number; null where none surely does. Several halves
 * in one part are one question. `keepsHalf`: the half is in no other part, so the number alone keeps it as its note
 * ("1/2" may have been a date, or something else's).
 */
const asked = (text: string, readings: readonly QuickEntryReading[], read: Read, keepsHalf = true) => {
  if (readings.some((one) => one.kind === "dose")) return null;
  const halves = [...text.matchAll(NUMBER_AND_HALF)].filter(
    (match) =>
      (!match[2] || isUnit(match[2].trim())) && goesOn(text.slice(match.index + match[0].length), !!match[2]),
  );
  if (!halves.length) return null;
  const ways =
    bothWays(text, halves, read) ??
    (halves.length > 1 ? halves.map((one) => bothWays(text, [one], read)).find((one) => !!one) : null);
  if (!ways) return null;
  const { withHalf, units, vital } = ways;
  const note =
    [...(keepsHalf ? ways.halves.map((match) => halfOf(match[3] ?? "")) : []), vital.note]
      .filter(Boolean)
      .join(", ") || null;
  const whole: QuickEntryReading = { ...ways.whole, actions: [{ ...vital, note }] };
  const named = (half: string) =>
    ways.halves.map((match, i) => [match[1]! + half, units[i]].filter(Boolean).join(" ")).join(" and ");
  const [more, less] = [named(".5"), named("")];
  const heard = ways.halves.map(([all]) => all.trim()).join(", ");
  const message = `Choose the reading: “${heard}” can be ${more} or ${less}.`;
  return {
    text,
    readings: [
      { ...whole, warnings: [...whole.warnings, { message, blocking: true }], asksAmount: true },
      { ...withHalf, amountChoice: more },
      { ...whole, amountChoice: less },
      ...readings.filter((one) => one.kind !== "vital"),
    ],
  } satisfies QuickEntryPart;
};

/**
 * Where a chunk says a vital's number "and a half", from the number to the half's end: the "and" there never parts
 * the line. Not before a medication (`names`): the line is parted there as ever, so no dose is read otherwise for
 * the half, and the reading's part asks (`askReadingHalves`).
 */
export const readingHalfSpans = (chunk: string, names: (text: string) => boolean) =>
  [...chunk.matchAll(NUMBER_AND_HALF)].flatMap((match) => {
    const [all, , unit = "", half = ""] = match;
    if (!/^,?\s+(?:and|&)\s/i.test(half) || (unit && !isUnit(unit.trim()))) return [];
    const end = match.index + all.length;
    const rest = chunk.slice(end);
    const isVitals =
      NAMES_VITAL.test(chunk.slice(0, match.index)) ||
      [unit.trim(), unitAfter(rest)].some((word) => Object.hasOwn(IMPLYING_UNITS, word.toLowerCase()));
    return isVitals && goesOn(rest, !!unit) && !names(rest) ? [{ start: match.index, end }] : [];
  });

/** A half and what parts it from the number before it, where a line was parted at its "and". */
const PARTED_HALF = new RegExp(
  `^,?${GAP}+(?:and|&)${GAP}+(?:½|1[/⁄]2(?![\\d/⁄])|(?:(?:a|one)${GAP}+)?half\\b)`,
  "i",
);

/** A reading's part and the half the line says right after it; null where it says none. */
const withPartedHalf = (
  part: QuickEntryPart,
  next: QuickEntryPart | undefined,
  rest: string,
  read: Read,
  names: (text: string) => boolean,
) => {
  const half = PARTED_HALF.exec(rest)?.[0];
  if (!half || !vitalOf(part.readings[0])) return null;
  const said = halfOf(half);
  // A part that is the half and only what goes on after it is the reading's: the two are one.
  const goesWith = next?.readings[0]?.kind === "note" && next.text.startsWith(said) && !names(next.text);
  if (goesWith && !SAYS_HALF.test(next.text.slice(said.length))) {
    const both = part.text + half + next.text.slice(said.length);
    const one = asked(both, read(both).readings, read);
    if (one) return { part: one, isJoined: true };
  }
  // Else that part stays as it was read, a dose's half too, and the reading asks.
  const after = rest.slice(half.length);
  const unit = unitAfter(after);
  if (!goesOn(after, false)) return null;
  const alone = part.text + half + (unit ? ` ${unit}` : "");
  const one = asked(alone, part.readings, read, false);
  return one && { part: one, isJoined: false };
};

/**
 * A line's parts, each reading with a half right after its number asking which was meant; every other part as it was
 * read. `text` is the line they were read from, `read` reads one part by itself, `names` says whether words name a
 * known medication.
 */
export const askReadingHalves = (
  parts: readonly QuickEntryPart[],
  text: string,
  read: Read,
  names: (text: string) => boolean,
): QuickEntryPart[] => {
  if (!SAYS_HALF.test(text)) return [...parts];
  const out: QuickEntryPart[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    // The part's own place, past the parts before it that say the same.
    let end = 0;
    for (const { text: same } of parts.slice(0, i + 1)) {
      if (same !== part.text) continue;
      const start = text.indexOf(same, end);
      end = start < 0 ? text.length : start + same.length;
    }
    const joined = withPartedHalf(part, parts[i + 1], text.slice(end), read, names);
    if (joined) {
      out.push(joined.part);
      if (joined.isJoined) i++;
      continue;
    }
    const best = part.readings[0];
    // A note read for certain is one the line asked for ("n: weight 172 1/2").
    const isRead = best?.kind === "vital" || (best?.kind === "note" && best.confidence !== 1);
    out.push((isRead && SAYS_HALF.test(part.text) ? asked(part.text, part.readings, read) : null) ?? part);
  }
  return out;
};
