import type { Words } from "@caretook/data/i18n";
import type {
  MedicationIngredients,
  MedicationType,
  TimelineEntryDetails,
  TimelineEntryKind,
  SchedulePass,
} from "@caretook/data/schema";

import { medications } from "@caretook/data/i18n";
import {
  isDoseDetails,
  isMedicationChangeDetails,
  isPassMovedDetails,
  changeText,
  doseText,
  passMovedText,
  chosenMedicationName,
} from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";

// The dose, schedule and change wording is `medicationDisplay`'s, shared with
// the medication page; re-exported so the timeline imports one module.
export { changeText, doseText, passMovedText, scheduleText } from "@caretook/data/schema";

// What doses and medication changes say on the timeline: "Lisinopril 10 mg"
// beside "Given 1 tablet", or "Changed dose 1 tablet → 2 tablets". No React or
// database here; unit-tested in web:unit.

/** The medication a dose or change is about, as the timeline names it. */
export type EntryMedication = {
  id: string;
  name: string;
  /** What is in it: decides whether its strength is said beside the name. */
  ingredients: MedicationIngredients | null;
  /** Colors a dose's icon (`KindIcon`). */
  type?: MedicationType | null;
  /** ISO 8601, or null. A deleted medication is still named, but its page is gone. */
  deletedAt: string | null;
};

/**
 * A timeline entry, with its medication when it's a dose or a change, and the
 * group's passes on a change (which a schedule edit names) (`withMedication`).
 */
export type WithMedication = {
  medication?: EntryMedication | null;
  schedulePasses?: readonly SchedulePass[];
};

/**
 * "Lisinopril 10 mg", or just the name without a strength or with its
 * ingredients listed elsewhere (`chosenMedicationName`); "Removed medication" once it's deleted; "Medication" when it isn't on the device.
 */
export const medicationLabel = (
  medication:
    | {
        name: string;
        ingredients: MedicationIngredients | null;
        apart?: string | null;
        deletedAt?: string | null;
      }
    | null
    | undefined,
  words: Words = activeWords(),
) =>
  !medication
    ? words.of(medications)("entry.medication")
    : medication.deletedAt
      ? words.of(medications)("card.removed")
      : chosenMedicationName({
          name: medication.name,
          ingredients: medication.ingredients,
          apart: medication.apart,
        });

/** The medication a dose's or change's details name, or null for any other entry. */
export const medicationIdOf = (entry: {
  kind: TimelineEntryKind;
  details: TimelineEntryDetails | null;
}): string | null =>
  (entry.kind === "dose" && isDoseDetails(entry.details)) ||
  (entry.kind === "medicationChange" && isMedicationChangeDetails(entry.details))
    ? entry.details.medicationId
    : null;

/**
 * The entry with its medication looked up (`lookup` by id; null when it isn't
 * on the device, undefined while that isn't read yet), and a change with the group's `passes` (deleted ones too),
 * so a schedule edit reads by pass name. Any other entry comes back as it is.
 */
export const withMedication = <
  Entry extends { kind: TimelineEntryKind; details: TimelineEntryDetails | null },
>(
  entry: Entry,
  lookup: (medicationId: string) => EntryMedication | null | undefined,
  passes?: readonly SchedulePass[],
): Entry & WithMedication => {
  const id = medicationIdOf(entry);
  if (!id) return entry;
  const medication = lookup(id);
  return entry.kind === "medicationChange" && passes
    ? { ...entry, medication, schedulePasses: passes }
    : { ...entry, medication };
};

/** The medication `withMedication` attached: null when it isn't on the device, undefined while it isn't read yet. */
export const entryMedication = (entry: object): EntryMedication | null | undefined =>
  "medication" in entry ? (entry as WithMedication).medication : undefined;

/**
 * Whether an entry's medication may still arrive, so its row doesn't name it
 * yet: not read yet, or not on a device whose first sync isn't done.
 */
export const nameAwaited = (medication: EntryMedication | null | undefined, firstSyncDone: boolean) =>
  medication === undefined || (medication === null && !firstSyncDone);

/**
 * A dose's or change's two parts: what happened ("Given 1 tablet") and its
 * note (a dose's note, a stop's note), or null for any other entry. A pass's
 * move names no medication: its `what` is the whole line ("Morning moved
 * 8:00 → 8:30"), shown on its own (`standalone`). A deleted medication's
 * change lost its summary with the medication: the whole line is "Removed
 * medication changed" (`removed`).
 */
export const medicationEntryText = (
  entry: {
    kind: TimelineEntryKind;
    details: TimelineEntryDetails | null;
    /** ISO 8601: a refill's day in this entry's year reads without the year. */
    occurredAt?: string | Date | null;
  } & WithMedication,
  words: Words = activeWords(),
): { what: string; note: string | null; standalone?: true; removed?: true } | null => {
  if (entry.kind === "medicationChange" && isPassMovedDetails(entry.details))
    return { what: passMovedText(entry.details, words), note: null, standalone: true };
  if (entry.kind === "dose" && isDoseDetails(entry.details))
    return { what: doseText(entry.details, words), note: entry.details.note?.trim() || null };
  if (
    entry.kind === "medicationChange" &&
    isMedicationChangeDetails(entry.details) &&
    entry.medication?.deletedAt
  )
    return { what: words.of(medications)("entry.removedChanged"), note: null, removed: true };
  if (entry.kind === "medicationChange" && isMedicationChangeDetails(entry.details))
    return {
      what: changeText(
        entry.details,
        entry.schedulePasses,
        words,
        entry.occurredAt ? new Date(entry.occurredAt).toISOString() : undefined,
      ),
      note: entry.details.stopNote?.trim() || null,
    };
  return null;
};
