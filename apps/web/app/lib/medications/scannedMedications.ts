import type { ListedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationContentInput } from "@caretook/data/schema";
import type { Here } from "../scan/reviewRows";

import { MEDICATION_FORMS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { fold } from "../providers/providerDirectory";

// A scanned list's rows on their way to the group's medications: which are here
// already, what a typed value may be, and what one is saved as. Pure.

type Listed = Partial<Record<ListedField, string>>;

const nameKey = (name: string | null | undefined) =>
  fold(name ?? "")
    .replace(/\s+/g, " ")
    .trim();
/**
 * A strength by what it says, however it is spaced: "10mg" is "10 MG", "1,000 mcg" is "1000 mcg". A comma before
 * one or two digits is a decimal's, as Spanish writes it: "2,5 mg" is "2.5 mg", never "25 mg".
 */
export const strengthKey = (strength: string | null | undefined) =>
  fold(strength ?? "")
    // "1,000" is a thousand; "0,125" is a decimal, for no number of thousands starts with a nought.
    .replace(/(?<![\d.,])([1-9]\d{0,2}),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/[\s,]+/g, "");

/**
 * Whether the group has this medicine among its current ones: `here` by the same name and strength (or where
 * one of the two says no strength, so nothing tells them apart), `other` by the same name at another strength.
 */
export function isMedicationHere(
  values: Listed,
  current: readonly { name: string; strength: string | null }[],
): Here {
  const name = nameKey(values.name);
  if (!name) return false;
  const named = current.filter((one) => nameKey(one.name) === name);
  if (!named.length) return false;
  const strength = strengthKey(values.strength);
  return !strength || named.some((one) => !one.strength || strengthKey(one.strength) === strength)
    ? "here"
    : "other";
}

/** What two rows of one medicine share: its name and strength. */
export const sameMedication = (values: Listed) =>
  nameKey(values.name) && `${nameKey(values.name)}|${strengthKey(values.strength)}`;

const LONGEST: Partial<Record<ListedField, number>> = {
  name: MEDICATION_LIMITS.name,
  strength: MEDICATION_LIMITS.strength,
  directions: MEDICATION_LIMITS.directions,
  reason: MEDICATION_LIMITS.reason,
};

/**
 * The rows as the review may hold them: a value longer than its field takes is left out and its field unsure,
 * for one cut short would say something else.
 */
export const fitListed = (found: readonly ScanRow<ListedField>[]): ScanRow<ListedField>[] =>
  found.map((row) => {
    const long = (Object.keys(row.reading.values) as ListedField[]).filter(
      (key) => (row.reading.values[key]?.length ?? 0) > (LONGEST[key] ?? Infinity),
    );
    if (!long.length) return row;
    const values = { ...row.reading.values };
    for (const key of long) delete values[key];
    return { ...row, reading: { values, unsure: [...new Set([...row.reading.unsure, ...long])] } };
  });

/** A value typed into a row, as it is kept: no longer than its field, and a form only if it is one. */
export const acceptListed = (key: ListedField, value: string) =>
  key === "form"
    ? (MEDICATION_FORMS as readonly string[]).includes(value)
      ? value
      : ""
    : value.slice(0, LONGEST[key] ?? Infinity);

/**
 * What a list's row is saved as. It has no type: a list says none, and none is claimed (its form asks for one
 * the first time it is edited). Its schedule is the one its directions plainly say,
 * else unknown. `stopped`: the page says it isn't taken now, so it is saved as stopped, for a reason and since
 * a day nobody read, and with no schedule to follow.
 */
export const listedMedicationInput = (scan: ScannedMedication, stopped: boolean): MedicationContentInput => ({
  name: scan.name,
  strength: scan.strength,
  form: scan.form,
  directions: scan.directions,
  ...(scan.reason && { reason: scan.reason }),
  type: null,
  schedule: (!stopped && scan.schedule) || { type: "unknown" },
  ...(stopped && { status: "discontinued" as const, stopReason: "other" as const }),
});
