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
  ingredientsText,
  medicationCardText,
  passMovedText,
  shortMedicationName,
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
 * ingredients listed elsewhere (`shortMedicationName`); "Removed medication" once it's deleted; "Medication" when it isn't on the device.
 */
export const medicationLabel = (
  medication:
    { name: string; ingredients: MedicationIngredients | null; deletedAt?: string | null } | null | undefined,
  words: Words = activeWords(),
) =>
  !medication
    ? words.of(medications)("entry.medication")
    : medication.deletedAt
      ? words.of(medications)("card.removed")
      : shortMedicationName({ name: medication.name, ingredients: medication.ingredients });

type Choosable = Pick<EntryMedication, "id" | "name" | "ingredients"> & { deletedAt?: string | null };

/**
 * What tells apart the medications of a list to choose from, by id: what is
 * in one (as its card says), or each ingredient with its strength where two
 * would read the same. None for one whose name says it all.
 */
export const medicationsWithin = (
  medications: readonly (Choosable | null | undefined)[],
  words: Words,
): ReadonlyMap<string, string> => {
  const byId = new Map(medications.flatMap((m) => (m && !m.deletedAt ? [[m.id, m] as const] : [])));
  const said = [...byId.values()].map((m) => {
    const { name, within } = medicationCardText(m, words);
    return { m, within, key: JSON.stringify([name.toLowerCase(), within]) };
  });
  return new Map(
    said.flatMap(({ m, within, key }) => {
      const alike = said.some((other) => other.m !== m && other.key === key);
      const text = alike ? (ingredientsText(m, words) ?? within) : within;
      return text ? [[m.id, text] as const] : [];
    }),
  );
};

/**
 * Each medication's name in a list with one line a choice (a select, the Dose
 * sheet's), by id: its short name, and only where another's is the same, what
 * is in it too (`medicationsWithin`), so nobody logs the wrong one of two
 * strengths: "Daytime Cold (Acetaminophen 325 mg)".
 */
export const choiceNames = (
  medications: readonly Choosable[],
  words: Words = activeWords(),
): ReadonlyMap<string, string> => {
  const within = medicationsWithin(medications, words);
  const named = medications.map((m) => ({ id: m.id, name: medicationLabel(m, words) }));
  const isShared = ({ id, name }: (typeof named)[number]) =>
    named.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase());
  return new Map(
    named.map((one) => {
      const text = isShared(one) ? within.get(one.id) : undefined;
      return [one.id, text ? `${one.name} (${text})` : one.name];
    }),
  );
};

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
