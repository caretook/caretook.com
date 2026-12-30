import type { ListedField } from "@caretook/data/domain";
import type {
  MedicationIngredients,
  MedicationSchedule,
  MedicationUpdateInput,
  PassLike,
} from "@caretook/data/schema";
import type { ReviewRow } from "../scan/reviewRows";

import { hasNamedLines, scheduleWithPasses } from "@caretook/data/schema";
import { isOtherStrength, isSameName, sameText, strengthKey } from "./scannedMedications";

// A scanned list's row of a medication the group already has: which one it is, and what the page says anew of
// its strength, directions and (with new directions) dose times. Nothing else is ever written: not the name,
// the form, what it is for or the usual dose. Pure.

/** A current medication of the group, with what a list's row may change and what tells whether it would. */
export type ListedCurrent = {
  id: string;
  name: string;
  strength: string | null;
  /** Named ones keep their own strengths: a page's one strength is then no change. */
  ingredients?: MedicationIngredients | null;
  directions: string | null;
  schedule: MedicationSchedule;
  dose: string | null;
};

/** One thing the page says anew, with what the group has now. */
export type ListedChange =
  | { field: "strength" | "directions"; from: string | null; to: string }
  | { field: "schedule"; from: MedicationSchedule; to: MedicationSchedule };

type ListedPatch = Pick<MedicationUpdateInput, "strength" | "directions"> & { schedule?: MedicationSchedule };

export type ListedUpdate = {
  id: string;
  name: string;
  /** The medication's strength as the row was weighed against it: changed since, nothing is written. */
  strength: string | null;
  /** Empty: the page says nothing new. */
  changes: ListedChange[];
  /** What Update writes. */
  patch: ListedPatch;
  /** The same keys' values before, for Undo and to tell whether it changed since. */
  before: ListedPatch;
  /** The directions change and the dose times don't. */
  timesStay: boolean;
  /** The usual dose, which no update changes, where there is one and something else changes; else null. */
  doseStays: string | null;
};

type Row = Pick<ReviewRow<ListedField>, "id" | "values" | "doubt" | "told">;

/** How a medication is taken, as far as a page may change it. */
export type Dosing = Pick<ListedCurrent, "strength" | "ingredients" | "directions" | "schedule" | "dose">;
/** What a page says anew of a medication's dosing, and what taking it writes. */
export type DosingUpdate = Pick<ListedUpdate, "changes" | "patch" | "before" | "timesStay" | "doseStays">;

/**
 * How many doses a day a schedule asks for, read through its med times: set times by their number, every so
 * many hours as 24 over the hours, as needed 0. Null for an unknown one, which differs from every number.
 */
export const dosesADay = (
  schedule: MedicationSchedule,
  passes: readonly Pick<PassLike, "id" | "timing">[],
): number | null => {
  const read = scheduleWithPasses(schedule, passes);
  if (read.type === "scheduled") return read.slots.length;
  if (read.type === "interval") return (24 * 60) / read.everyMinutes;
  return read.type === "asNeeded" ? 0 : null;
};

/**
 * What a list's row would change in the one current medication of its name, or null where it isn't sure which
 * that is: a line offered as a row or a stopped one (`doubt`), a line that is no plain order (`told`), no
 * current medication or more than one of its name, or another row of the page that is the same medication (each
 * row weighed against the medication, not row against row).
 */
export function listedUpdate(
  row: Row,
  rows: readonly Row[],
  current: readonly ListedCurrent[],
  passes: readonly Pick<PassLike, "id" | "timing">[],
  schedule: MedicationSchedule | null,
): ListedUpdate | null {
  if (row.doubt === "stopped" || row.doubt === "missed") return null;
  const named = current.filter((one) => isSameName(one.name, row.values.name));
  const [match] = named;
  if (!match || named.length > 1) return null;
  if (rows.some((other) => other.id !== row.id && isSameName(match.name, other.values.name))) return null;
  const update = dosingUpdate(row.values, match, passes, schedule);
  // What is no plain order changes nothing: with nothing new it is only the one the group has.
  if (row.told && update.changes.length) return null;
  return { id: match.id, name: match.name, strength: match.strength, ...update };
}

/**
 * What an update writes once its row is ticked: its directions, and the dose times that follow from them, only
 * where the person said they are right. The medication's own stay otherwise.
 */
export const updateAsSaid = (
  update: ListedUpdate | null,
  { said }: Pick<ReviewRow<ListedField>, "said">,
): ListedUpdate | null => {
  if (!update || said) return update;
  const rest = ({ directions: _, schedule: _times, ...patch }: ListedPatch) => patch;
  return { ...update, patch: rest(update.patch), before: rest(update.before) };
};

/**
 * What a page's strength and directions would change in a medication: the one rule for a list's row and for a
 * paper's. A value the page lacks is never a change, nor is a strength for a medication that names its ingredients
 * (one text can't say which it is about). `schedule` is the one its directions give: the dose times
 * follow only new directions that plainly say a different number of doses a day.
 */
export function dosingUpdate(
  page: { strength?: string | null; directions?: string | null },
  match: Dosing,
  passes: readonly Pick<PassLike, "id" | "timing">[],
  schedule: MedicationSchedule | null,
): DosingUpdate {
  const changes: ListedChange[] = [];
  const patch: ListedPatch = {};
  const before: ListedPatch = {};
  const strength = page.strength?.trim();
  if (
    strength &&
    !hasNamedLines(match.ingredients) &&
    (!strengthKey(match.strength) || isOtherStrength(strength, match))
  ) {
    changes.push({ field: "strength", from: match.strength, to: strength });
    patch.strength = strength;
    before.strength = match.strength;
  }
  const directions = page.directions?.trim();
  const newDirections = !!directions && !sameText(directions, match.directions);
  if (directions && newDirections) {
    changes.push({ field: "directions", from: match.directions, to: directions });
    patch.directions = directions;
    before.directions = match.directions;
    const doses = schedule ? dosesADay(schedule, passes) : null;
    if (schedule && doses !== null && doses !== dosesADay(match.schedule, passes)) {
      changes.push({ field: "schedule", from: match.schedule, to: schedule });
      patch.schedule = schedule;
      before.schedule = match.schedule;
    }
  }
  return {
    changes,
    patch,
    before,
    timesStay: newDirections && !patch.schedule,
    doseStays: changes.length ? match.dose?.trim() || null : null,
  };
}
