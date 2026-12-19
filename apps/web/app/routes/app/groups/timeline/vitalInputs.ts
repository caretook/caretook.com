import type { Words } from "@caretook/data/i18n";
import type { UnitChoices, VitalFieldSpec } from "@caretook/data/schema";

import { ENGLISH, labelWords, timelineForms } from "@caretook/data/i18n";
import { bristol } from "@caretook/data/labels/vitals";
import { BRISTOL_TYPES, fromDisplay, isUnusual, toDisplay } from "@caretook/data/schema";

// How one vital field's input behaves: what it shows, what it offers, when it warns.

/**
 * The Bristol type is a choice from a scale, not a measurement: its options,
 * worded in `words`. `short` is the number its box shows, `text` what the type
 * looks like, `label` both in full.
 */
export const bristolChoices = (words: Words = ENGLISH) =>
  Object.keys(BRISTOL_TYPES).map((n) => {
    const text = labelWords({ bristol }, n as keyof typeof bristol, words);
    return { value: n, short: n, text, label: words.of(timelineForms)("vital.bristol", { n, text }) };
  });

/** The Bristol scale's options in English. */
export const bristolOptions = bristolChoices();

/** Is this field a choice from a scale rather than a number? */
export const isChoiceField = (field: VitalFieldSpec) => field.key === "bristol";

/** A stored (canonical) value as the input shows it, in the user's units; "" for none. */
export const inputValue = (field: VitalFieldSpec, value: unknown, units: UnitChoices) =>
  typeof value === "number" ? String(toDisplay(field, value, units)) : "";

/** Is what's typed (a number in the user's units, NaN when blank) outside the typical range? */
export const isUnusualInput = (field: VitalFieldSpec, typed: number, units: UnitChoices) =>
  !Number.isNaN(typed) && isUnusual(field, fromDisplay(field, typed, units));
