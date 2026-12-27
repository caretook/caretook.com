import type { ReviewField } from "./ScanReview";

// What the review's rows and one record's check are built from (`ScanReview`).

/** A label's column and its value's: one width down a row, so the values line up. */
export const LINE = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2";
/** A value as a line to tap: the whole line is the button. */
export const TAP =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 px-2 py-2.5 text-start";

/** A number a device showed, on its line in a card. */
export const NUMBER = "text-end text-[1.625rem] font-semibold tabular-nums";
/** That line as one button, as wide as the card's others. */
export const NUMBER_TAP =
  "rounded-field motion-colors hover:bg-base-300 flex min-h-13 w-full items-center gap-2 pe-1 text-start";

/** A field's value as it is said: a choice by its label, else as the field says it (`ReviewField.say`). */
export const saidIn = <Key extends string>(field: ReviewField<Key>, values: Partial<Record<Key, string>>) => {
  const value = values[field.key] ?? "";
  return field.options?.find((option) => option.value === value)?.label ?? field.say?.(value) ?? value;
};
