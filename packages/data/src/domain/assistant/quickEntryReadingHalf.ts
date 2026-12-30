import type { QuickEntryPart } from "../../db/schema/assistant/quickEntry";
import type { UnitChoices, VitalType } from "../../db/schema/timeline/vitals";

import { AFTER_AMOUNT } from "./quickEntryFractions";
import { UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// The half said after a reading ("She weighs 172 and a half", "temp 99 1/2"), written into its number, so the
// reading is saved whole. A dose's half ("one and a half tablets") is `quickEntryFractions`'. Pure; English only.

/** A whole number, perhaps its unit, then a half as typed or dictated: "172 and a half", "172 1/2", "172½". */
const HALF =
  /(?<![\d.,:/])(\d+)(\s+[a-z]+)??(?:\s*½|\s+(?:and\s+)?1[/⁄]2(?![\d/⁄])|,?\s+and\s+(?:(?:a|one)\s+)?half\b)/gi;

/** Words that go on after a reading, beside those after any amount (`AFTER_AMOUNT`) and its units. */
const AFTER_READING = new Set([
  ...Object.keys(UNIT_WORDS),
  // "temp 99 and a half pulse 72": another reading begins.
  ...VITAL_WORDS.map(([[first = ""]]) => first),
  ...[
    "fasting",
    "resting",
    "standing",
    "sitting",
    "lying",
    "over",
    "under",
    "during",
    "since",
    "until",
    "from",
  ],
  ...["is", "was", "but", "or", "up", "down", "right", "both", "her", "his", "their", "mom", "dad"],
]);

/** The reading each kind of unit is for. */
const MEASURED: Partial<Record<keyof UnitChoices, VitalType>> = {
  temperature: "temperature",
  weight: "weight",
  glucose: "bloodGlucose",
  volume: "urineOutput",
};
/** Whether the word after a half can be a reading's own unit: "172 and a half hour walk" is no weight's half. */
const isUnitOf = (type: VitalType, unit: string) => {
  const spec = UNIT_WORDS[unit];
  if (!spec) return true;
  return "fixed" in spec ? spec.fixed.includes(type) : MEASURED[spec.measure] === type;
};

/** The readings that can be saved and the dose amounts a line is read as, each as one string to compare. */
const valuesOf = (parts: readonly QuickEntryPart[]) => {
  const best = parts.flatMap((part) => part.readings[0] ?? []);
  return {
    vitals: best.flatMap(({ actions, warnings }) =>
      warnings.some((warning) => warning.blocking)
        ? []
        : actions.flatMap((action) =>
            action.type === "logVital"
              ? action.readings.map((reading) => ({ type: reading.type, said: JSON.stringify(reading) }))
              : [],
          ),
    ),
    doses: best
      .flatMap(({ actions }) =>
        actions.flatMap((action) => (action.type === "logDose" ? [action.amount ?? ""] : [])),
      )
      .join("|"),
  };
};

const lineWithHalves = (line: string, read: (line: string) => readonly QuickEntryPart[]) => {
  const halves = [...line.matchAll(HALF)].flatMap((match) => {
    const [said, number = "", unit = ""] = match;
    const end = match.index + said.length;
    const after = line.slice(end).toLowerCase();
    const next = /^\s+(\p{L}+)/u.exec(after)?.[1];
    if (unit && !Object.hasOwn(UNIT_WORDS, unit.trim().toLowerCase())) return [];
    // "weight 172, and a half cup of water": a half of something named is no part of the reading.
    if (next && (next === "of" || !(AFTER_AMOUNT.has(next) || AFTER_READING.has(next)))) return [];
    // "weight 172 and a half hr 72": a label with its own number, no hours.
    const ownUnit = next && !/^\s+hr\s*\d/.test(after) ? next : "";
    return [{ start: match.index, end, written: `${number}.5${unit}`, ownUnit }];
  });
  if (!halves.length) return line;
  type Half = (typeof halves)[number];
  const write = (which: readonly Half[]) =>
    which.reduceRight(
      (text, { start, end, written }) => text.slice(0, start) + written + text.slice(end),
      line,
    );
  const was = valuesOf(read(line));
  // Counted, as two readings of one line may be the same.
  const times = ({ vitals }: typeof was, said: string) => vitals.filter((v) => v.said === said).length;
  return write(
    halves.filter((half) => {
      const now = valuesOf(read(write([half])));
      // A half that is a dose's own ("172 and a half tablet of metformin") changes the dose too.
      if (now.doses !== was.doses) return false;
      return now.vitals.some(
        ({ type, said }) => times(now, said) > times(was, said) && isUnitOf(type, half.ownUnit),
      );
    }),
  );
};

/**
 * The text with each half said after a reading written into its number: only where the line with ".5" in it gives
 * a reading that can be saved and that it doesn't give as typed. `read`: the parser's reading of a line.
 */
export const withReadingHalves = (text: string, read: (line: string) => readonly QuickEntryPart[]) =>
  text
    .split("\n")
    .map((line) => lineWithHalves(line, read))
    .join("\n");
