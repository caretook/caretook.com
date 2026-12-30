import type {
  AsNeededRound,
  DoseStatus,
  DoseSlot,
  DueDoses,
  DueDosesInput,
  DuePass,
  GivenAllWrite,
  MedicationType,
  PassLike,
  PassTiming,
  PlannedDose,
  SlotTap,
} from "@caretook/data/schema";
import type { DoseChoice } from "../../../../lib/medications/medicationTimeline.sync";
import type { Words } from "@caretook/data/i18n";
import type {
  DoseInput,
  DosePatch,
  NewMedicationDose,
  QuickAddMedication,
} from "../../../../lib/medications/medications.sync";

import {
  asNeededRounds,
  currentRound,
  DOSE_STATUSES,
  doseWarnings,
  doseWarningText,
  dueDoses,
  duePasses,
  dueSlotLabel,
  givenAllWrites,
  isDueNow,
  isNamedPass,
  isOpen,
  isPassDueNow,
  passKeyOf,
  shortMedicationName,
  slotMomentOf,
  slotTap,
} from "@caretook/data/schema";
import { ENGLISH, labelWords, timelineForms } from "@caretook/data/i18n";
import { doseStatus } from "@caretook/data/labels/medications";
import { formString } from "../../../../lib/core/form";
import { choiceNames } from "../../../../lib/medications/medicationEntries";
import { parseOccurredAt } from "./entryFormData";

// What the Dose sheet posts, as the medications module's writes take it.
// Pure, so web:unit tests it.

const optional = (value: string) => value.trim() || null;

/** The posted status; an unknown one is left for the write's validation to refuse. */
const statusOf = (form: FormData) => formString(form, "status") as DoseStatus;

/** The Dose sheet's choices, in order, labelled in `words`. */
export const doseStatusOptions = (words: Words = ENGLISH) =>
  DOSE_STATUSES.map((value) => ({ value, label: labelWords({ doseStatus }, value, words) }));

/** The Dose sheet's choices in English. */
export const DOSE_STATUS_OPTIONS = doseStatusOptions();

/**
 * A new dose: the medication and the slot it answers (with an interval
 * slot's moment, `slotAt`), status, amount, the note and when (ISO 8601, or
 * "" when unreadable).
 */
export const doseFromForm = (form: FormData): DoseInput & { occurredAt: string } => {
  // The choice is a medication, or a medication's slot ("<id>@08:00", an interval's with its moment).
  const choice = parseDoseOption(formString(form, "medicationId"));
  const slotAt = choice.slot ? optional(formString(form, "slotAt")) : null;
  return {
    medicationId: choice.medicationId,
    status: statusOf(form),
    amount: optional(formString(form, "amount")),
    scheduledFor: choice.slot ?? optional(formString(form, "scheduledFor")),
    // Only with a slot: the pass that slot is in.
    passId: choice.slot ? optional(formString(form, "passId")) : null,
    note: optional(formString(form, "note")),
    occurredAt: parseOccurredAt(formString(form, "occurredAt")),
    ...(slotAt && { slotAt }),
  };
};

/** What the Dose sheet's Save writes: the dose, with the slot it's for when that is another day's; or why nothing. */
export type SheetDose =
  | { ok: true; dose: ReturnType<typeof doseFromForm>; other: DoseSlot | null }
  | { ok: false; tap: Exclude<SlotTap, { type: "log" }>; slot: DoseSlot };

/**
 * The form's dose, read as a tap on its slot's card is (`slotTap`), at the
 * form's time (`input.now`): tonight's 20:00 chosen at 00:45 is last night's,
 * in last night's round (`other`). That one answered already: a given dose is
 * still written, as the sheet asked first (`doseSheetWarnings`), while a skip
 * or refusal of any slot answered already writes nothing. With no slot last night (added since), a given
 * dose is written as it came. A dose with no slot, or none of today's, is as it came.
 */
export const sheetDose = (
  dose: ReturnType<typeof doseFromForm>,
  input: DueDosesInput,
  passes: readonly Pick<PassLike, "id" | "name">[],
): SheetDose => {
  const { medicationId, scheduledFor, passId, slotAt, status, note } = dose;
  const slot =
    scheduledFor && !slotAt
      ? dueDoses(input).slots.find(
          (s) => s.medication.id === medicationId && s.time === scheduledFor && s.passId === (passId ?? null),
        )
      : null;
  if (!slot) return { ok: true, dose, other: null };
  const tap = slotTap(input, passes, slot, status, { note });
  if (tap.type === "answered" && status === "given") return { ok: true, dose, other: tap.slot };
  // No slot last night either (added since): given is given, so it's written and answers what it can.
  if (tap.type === "tooEarly" && status === "given") return { ok: true, dose, other: null };
  if (tap.type !== "log") return { ok: false, tap, slot };
  if (!tap.other && slot.dose && status !== "given")
    return { ok: false, tap: { type: "answered", slot, status: slot.dose.details.status }, slot };
  if (!tap.other) return { ok: true, dose, other: null };
  const { scheduledFor: time, passId: pass, passLogId } = tap.dose;
  return { ok: true, dose: { ...dose, scheduledFor: time, passId: pass, passLogId }, other: tap.other };
};

/**
 * The Dose sheet's last choice, "+ New medication": a reserved value (never
 * a medication's id, which is a UUID) that shows the quick add's name, dose
 * and type.
 */
export const NEW_MEDICATION_OPTION = "new";

/** The quick add's fields, as the form posts them (the dose's are `doseFromForm`'s). */
export const QUICK_ADD_FIELD = { name: "name", dose: "dose", type: "type" } as const;

/**
 * A dose of a medication added with it ("+ New medication"): the
 * medication's name, dose and type, and the dose as `doseFromForm` reads it;
 * null when the choice is a medication already on the list.
 */
export const quickAddFromForm = (
  form: FormData,
): { medication: QuickAddMedication; dose: NewMedicationDose & { occurredAt: string } } | null => {
  if (formString(form, "medicationId") !== NEW_MEDICATION_OPTION) return null;
  const { medicationId: _, ...dose } = doseFromForm(form);
  return {
    medication: {
      name: formString(form, QUICK_ADD_FIELD.name),
      dose: optional(formString(form, QUICK_ADD_FIELD.dose)),
      type: optional(formString(form, QUICK_ADD_FIELD.type)),
    },
    dose,
  };
};

/** An edit to a logged dose: everything but its medication and slot. A blank amount or note clears it. */
export const dosePatchFromForm = (form: FormData): DosePatch => ({
  status: statusOf(form),
  amount: optional(formString(form, "amount")),
  note: optional(formString(form, "note")),
  occurredAt: parseOccurredAt(formString(form, "occurredAt")),
});

/** One choice in the Dose sheet: a medication, a medication's slot ("08:00"), or "+ New medication". */
export type DoseOption = {
  value: string;
  label: string;
  medicationId: string;
  slot: string | null;
  /** The pass the slot is in, when it's in one. */
  passId: string | null;
  /** An interval slot's moment (ISO 8601, `slotMomentOf`), so its dose keys by it. */
  slotAt: string | null;
  /** What's given: the slot's amount, else the medication's dose. */
  dose: string | null;
  /** The medication's type, for its icon; null for an untyped one and for what isn't one medication. */
  type: MedicationType | null;
};

/** "+ New medication", always last: with no current medications, the only choice. */
const newMedicationChoice = (words: Words): DoseOption => ({
  value: NEW_MEDICATION_OPTION,
  label: words.of(timelineForms)("dose.newMedication"),
  medicationId: "",
  slot: null,
  passId: null,
  slotAt: null,
  // The quick add's typed dose stands in for it (`DoseForm`).
  dose: null,
  type: null,
});

/** A choice's value. An interval slot's has its moment too, so two at one clock time are two choices. */
const optionValue = (medicationId: string, slot: string | null, slotAt: string | null = null) =>
  [medicationId, slot, slot && slotAt].filter(Boolean).join("@");

/** A choice's value back as its medication and slot (its moment is the option's `slotAt`). */
export const parseDoseOption = (value: string) => {
  const [medicationId = "", slot = null] = value.split("@");
  return { medicationId, slot };
};

/** A round the Dose sheet offers: a slot pass's, or an as-needed Med time's (`asNeededRounds`). */
export type DoseSheetRound = DuePass | AsNeededRound;

/**
 * The rounds the Dose sheet offers: today's round of the Med time it was
 * opened for that matters now (`currentRound`, any state; never tomorrow's),
 * then the other named rounds due now, in the day's order, then each
 * as-needed Med time (`asNeededRounds`, in `passes` order). An as-needed Med
 * time asked for comes first. A slot pass's round is a card above the form;
 * an as-needed one is a choice in it (`doseSheetOptions`).
 */
export function doseSheetRounds(
  due: DueDoses,
  passes: readonly (Pick<PassLike, "id" | "name" | "deletedAt"> & { timing?: PassTiming })[],
  passId: string | null,
): DoseSheetRound[] {
  const asNeeded = asNeededRounds(due, passes);
  const askedAsNeeded = asNeeded.filter((r) => r.passId === passId);
  const round =
    passId && !askedAsNeeded.length ? currentRound({ slots: due.slots, tomorrow: [] }, passes, passId) : null;
  const asked = round && isNamedPass(round) ? [round] : [];
  const others = duePasses(due, passes).filter(
    (p) => isNamedPass(p) && isPassDueNow(p) && p.key !== asked[0]?.key,
  );
  return [...askedAsNeeded, ...asked, ...others, ...asNeeded.filter((r) => r.passId !== passId)];
}

const AS_NEEDED_PREFIX = "pass:";

/** An as-needed Med time's choice value: never a medication's (a UUID) or "+ New medication"'s. */
export const asNeededOptionValue = (passId: string) => `${AS_NEEDED_PREFIX}${passId}`;

/** The as-needed Med time a choice value gives, or null for any other choice. */
export const asNeededPassOf = (value: string) =>
  value.startsWith(AS_NEEDED_PREFIX) ? value.slice(AS_NEEDED_PREFIX.length) || null : null;

/** An as-needed Med time as a choice: its name and its medications; each gives its own amount. */
const asNeededOption = (round: AsNeededRound, words: Words): DoseOption => ({
  value: asNeededOptionValue(round.passId),
  label: words.of(timelineForms)("dose.roundOption", {
    name: round.name,
    medications: round.medications.map((a) => shortMedicationName(a.medication)).join(", "),
  }),
  medicationId: "",
  slot: null,
  passId: round.passId,
  slotAt: null,
  dose: null,
  type: null,
});

/**
 * The doses the form logs when its choice is an as-needed Med time: one of
 * each of its medications at the form's time, sharing one round
 * (`givenAllWrites`), each with its own amount, the chosen status and the
 * note (a skipped or refused one has no amount). Null for any other choice;
 * none when the Med time is no longer one of `rounds`. An unreadable time is
 * left empty, for the write's validation to refuse.
 */
export const asNeededDosesFromForm = (
  form: FormData,
  rounds: readonly AsNeededRound[],
): GivenAllWrite[] | null => {
  const passId = asNeededPassOf(formString(form, "medicationId"));
  if (!passId) return null;
  const round = rounds.find((r) => r.passId === passId);
  if (!round) return [];
  const occurredAt = parseOccurredAt(formString(form, "occurredAt"));
  const status = statusOf(form);
  const note = optional(formString(form, "note"));
  return givenAllWrites(round, occurredAt ? new Date(occurredAt) : new Date()).map((write) => ({
    ...write,
    status,
    amount: status === "given" ? write.amount : null,
    note,
    ...(!occurredAt && { occurredAt: "" }),
  }));
};

/**
 * Why the dose the form is about to log may be a mistake, in words: an
 * as-needed Med time's round warns as its medications do (`warnings`: over
 * the maximum, too soon), each worded once; any other choice, `doseWarnings`.
 */
export function doseSheetWarnings(
  due: DueDoses,
  rounds: readonly AsNeededRound[],
  planned: PlannedDose,
  now: Date,
  words: Words = ENGLISH,
): string[] {
  const passId = asNeededPassOf(planned.medicationId);
  if (!passId) return doseWarnings(due, planned, now).map((w) => doseWarningText(w, due.timeZone, words));
  const round = rounds.find((r) => r.passId === passId);
  if (!round || planned.status !== "given") return [];
  const at = planned.occurredAt ? new Date(planned.occurredAt) : now;
  const texts = round
    .warnings(Number.isNaN(at.getTime()) ? now : at)
    .map((w) => doseWarningText(w, due.timeZone, words));
  return [...new Set(texts)];
}

/**
 * The Dose sheet's choices: the slots due now first (overdue ones say so),
 * with the slot the sheet was opened for at the top when it isn't one of
 * them (every open one of that medication at that clock time, each an
 * interval's own moment); then each as-needed Med time of `asNeeded` (the one
 * asked for, `requested.passId`, at the very top, and the one to start on
 * unless a medication is asked for); then every current medication without a slot, as
 * `choices` orders them (most recently given first); last, "+ New
 * medication". `initial` is the choice to start on: what the sheet was opened
 * for (of several slots, the one due now, else the first), else the first
 * choice (with no medications, the new one). `asked` is only what it was
 * opened for, null when that's nothing in particular (easy mode starts there).
 * Slots of `shownRounds` (the keys, `DuePass.key`, of the rounds the sheet
 * shows above, with Given all and each medication) aren't repeated here,
 * unless asked for. Two medications of one short name say what is in each
 * (`choiceNames`).
 */
export function doseSheetOptions(
  choices: readonly DoseChoice[],
  due: Pick<DueDoses, "slots">,
  requested: { medicationId: string | null; slot: string | null; passId?: string | null },
  shownRounds: ReadonlySet<string> = new Set(),
  asNeeded: readonly AsNeededRound[] = [],
  words: Words = ENGLISH,
): { options: DoseOption[]; asked: string | null; initial: string | null } {
  const byId = new Map(choices.map((c) => [c.id, c]));
  const names = choiceNames(choices, words);
  const slotOptions: DoseOption[] = [];
  const seen = new Set<string>();
  const add = (
    slot: Pick<DoseSlot, "time" | "state"> &
      Partial<Pick<DoseSlot, "passId" | "amount">> & { medicationId: string; slotAt?: string },
  ) => {
    const choice = byId.get(slot.medicationId);
    const value = optionValue(slot.medicationId, slot.time, slot.slotAt);
    if (!choice || seen.has(value)) return;
    seen.add(value);
    slotOptions.push({
      value,
      label: dueSlotLabel(
        { medication: { name: names.get(choice.id) ?? choice.name }, time: slot.time, state: slot.state },
        words,
      ),
      medicationId: choice.id,
      slot: slot.time,
      passId: slot.passId ?? null,
      slotAt: slot.slotAt ?? null,
      dose: slot.amount !== undefined ? slot.amount : choice.dose,
      type: choice.type,
    });
  };
  const addSlot = (slot: DoseSlot) =>
    add({ ...slot, medicationId: slot.medication.id, ...slotMomentOf(slot) });
  const { medicationId, slot: time } = requested;
  let wanted = medicationId && byId.has(medicationId) ? optionValue(medicationId, time) : null;
  if (medicationId && time) {
    const asked = due.slots.filter((s) => s.medication.id === medicationId && s.time === time);
    const open = asked.filter(isOpen);
    // None open: the answered one, or a slot that isn't today's.
    const offered = open.length ? open : asked.slice(0, 1);
    offered.forEach(addSlot);
    if (!offered.length) add({ medicationId, time, state: "upcoming" });
    const start = offered.find(isDueNow) ?? offered[0];
    if (wanted && start) wanted = optionValue(medicationId, time, slotMomentOf(start).slotAt);
  }
  for (const slot of due.slots.filter(isDueNow)) if (!shownRounds.has(passKeyOf(slot))) addSlot(slot);

  const roundOptions = asNeeded.map((round) => asNeededOption(round, words));
  const askedRound = requested.passId ? roundOptions.find((o) => o.passId === requested.passId) : undefined;
  const options = [
    ...(askedRound ? [askedRound] : []),
    ...slotOptions,
    ...roundOptions.filter((o) => o !== askedRound),
    ...choices.map((c) => ({
      value: c.id,
      label: names.get(c.id) ?? c.name,
      medicationId: c.id,
      slot: null,
      passId: null,
      slotAt: null,
      dose: c.dose,
      type: c.type,
    })),
    newMedicationChoice(words),
  ];
  const asked = wanted ?? askedRound?.value ?? null;
  return { options, asked, initial: asked ?? options[0]?.value ?? null };
}
