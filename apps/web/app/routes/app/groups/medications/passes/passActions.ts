import type { IntervalAnchor, PassTiming } from "@caretook/data/schema";

import { formString } from "../../../../../lib/core/form";
import { FIELD } from "../../../../../lib/medications/medicationFormData";

// The Passes screen's posts, read from the form: add, edit (rename or
// retime), delete. Pure; web:unit tests it.

export const PASS_FIELD = {
  intent: "intent",
  passId: "passId",
  name: "name",
  time: "time",
  /** When it's given: one of `PASS_TIMINGS`. */
  timing: "timing",
} as const;

/** The "When" choices: at a clock time, or every few hours. */
export const PASS_TIMINGS = ["clock", "interval"] as const;
export type PassTimingChoice = (typeof PASS_TIMINGS)[number];

/** What the form says of when a pass is given; a key it has no field for is left out. */
type PassWhen = { time?: string; timing?: PassTiming };

export type PassAction =
  | ({ intent: "create"; name: string } & PassWhen)
  | ({ intent: "update"; passId: string; name: string } & PassWhen)
  | { intent: "remove"; passId: string };

/**
 * The posted time, and the timing chosen (null at a clock time). An interval
 * comes without a time, and a post with no choice without a timing, so a save
 * keeps the one stored. Nothing is refused here: the shared schema judges it.
 */
const whenFromForm = (form: FormData): PassWhen => {
  const choice = formString(form, PASS_FIELD.timing);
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
  if (intent === "update") return { intent, passId, name, ...whenFromForm(form) };
  if (intent === "remove") return { intent, passId };
  return null;
};
