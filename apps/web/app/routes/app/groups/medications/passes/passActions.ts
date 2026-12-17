import type { IntervalAnchor, PassTiming } from "@caretook/data/schema";
import type { PassMedicationsChange } from "../../../../../lib/medications/medicationPasses.sync";

import { formString } from "../../../../../lib/core/form";
import { FIELD, instantFromInput } from "../../../../../lib/medications/medicationFormData";

// The Passes screen's posts, read from the form: add, edit (rename or
// retime), delete. Pure; web:unit tests it.

export const PASS_FIELD = {
  intent: "intent",
  passId: "passId",
  name: "name",
  time: "time",
  /** When it's given: one of `PASS_TIMINGS`. */
  timing: "timing",
  /** A medication to put in the pass (one per medication). */
  addMedication: "addMedication",
  /** A medication to take out of it (one per medication). */
  removeMedication: "removeMedication",
} as const;

/** The "When" choices: at a clock time, every few hours, or as needed. */
export const PASS_TIMINGS = ["clock", "interval", "asNeeded"] as const;
export type PassTimingChoice = (typeof PASS_TIMINGS)[number];

/** What the form says of when a pass is given; a key it has no field for is left out. */
type PassWhen = { time?: string; timing?: PassTiming };

export type PassAction =
  | ({ intent: "create"; name: string } & PassWhen)
  | ({ intent: "update"; passId: string; name?: string; medications?: PassMedicationsChange } & PassWhen)
  | { intent: "remove"; passId: string };

/** A number field as typed: null when empty, NaN when not a number (the schema refuses it). */
const numberIn = (form: FormData, field: string) => {
  const typed = formString(form, field).trim();
  return typed ? Number(typed) : null;
};

/**
 * The posted time, and the timing chosen (null at a clock time). An interval
 * comes without a time, and a post with no choice without a timing, so a save
 * keeps the one stored; so it does a time, or an edit's name, left out (`changedForm`).
 * As needed keeps a typed time (its place in the day) and leaves an empty one
 * out, so a change from an interval keeps the stored one. Nothing is refused
 * here: the shared schema judges it.
 */
const whenFromForm = (form: FormData): PassWhen => {
  const choice = formString(form, PASS_FIELD.timing);
  if (choice === "asNeeded") {
    const time = formString(form, PASS_FIELD.time).trim();
    const maxPerDay = numberIn(form, FIELD.maxPerDay);
    const minHours = numberIn(form, FIELD.minHours);
    return {
      ...(time && { time }),
      timing: {
        type: "asNeeded",
        ...(maxPerDay !== null && { maxPerDay }),
        // A fraction of an hour is the schema's to refuse.
        ...(minHours !== null && { minMinutes: minHours * 60 }),
      },
    };
  }
  if (choice === "interval") {
    const hours = formString(form, FIELD.everyHours).trim();
    return {
      timing: {
        type: "interval",
        // None typed is NaN, so the schema asks for the hours.
        everyMinutes: hours ? Number(hours) * 60 : Number.NaN,
        from: formString(form, FIELD.intervalFrom) as IntervalAnchor,
        startsAt: formString(form, FIELD.startsAt),
      },
    };
  }
  return {
    ...(form.has(PASS_FIELD.time) && { time: formString(form, PASS_FIELD.time).trim() }),
    ...(choice === "clock" && { timing: null }),
  };
};

/** What a post asks for, or null when it's not one of the screen's. */
export const passActionFromForm = (form: FormData): PassAction | null => {
  const intent = formString(form, PASS_FIELD.intent);
  const passId = formString(form, PASS_FIELD.passId);
  const name = formString(form, PASS_FIELD.name);
  if (intent === "create") return { intent, name, ...whenFromForm(form) };
  if (!passId) return null;
  if (intent === "update") {
    const add = form.getAll(PASS_FIELD.addMedication).map(String);
    const remove = form.getAll(PASS_FIELD.removeMedication).map(String);
    return {
      intent,
      passId,
      ...(form.has(PASS_FIELD.name) && { name }),
      ...whenFromForm(form),
      ...((add.length > 0 || remove.length > 0) && { medications: { add, remove } }),
    };
  }
  if (intent === "remove") return { intent, passId };
  return null;
};

/**
 * What an edit's form shows, compared by value: its name, and its choice with
 * that choice's fields. Next dose at is read in `timeZone` as a moment (what's
 * shown, not `startsAt`, an untouched interval's first dose).
 */
export const shownInForm = (form: FormData, timeZone: string) => {
  const read = (field: string) => formString(form, field).trim();
  const choice = read(PASS_FIELD.timing);
  const when =
    choice === "interval"
      ? [
          Number(read(FIELD.everyHours)),
          read(FIELD.intervalFrom),
          instantFromInput(read(FIELD.nextDoseAt), timeZone),
        ]
      : choice === "asNeeded"
        ? [read(FIELD.maxPerDay), read(FIELD.minHours)]
        : [read(PASS_FIELD.time)];
  return { name: read(PASS_FIELD.name), when: [choice, ...when].join() };
};

/**
 * An edit's post without what still reads as it did when the form opened (`opened`), so the
 * save keeps the row's own, which another device may have changed since: the
 * name, or the time and timing together.
 */
export const changedForm = (form: FormData, opened: ReturnType<typeof shownInForm>, timeZone: string) => {
  const now = shownInForm(form, timeZone);
  if (now.name === opened.name) form.delete(PASS_FIELD.name);
  if (now.when === opened.when) {
    form.delete(PASS_FIELD.time);
    form.delete(PASS_FIELD.timing);
  }
  return form;
};
