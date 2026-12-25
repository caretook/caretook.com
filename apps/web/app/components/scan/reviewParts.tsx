import type { ReviewField } from "./ScanReview";

// What both forms of the review are built from: a page's rows (`ScanReview`) and one record's check
// (`ScanReviewOne`).

/** A label's column and its value's: one width down a row, so the values line up. */
export const LINE = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2";
/** A value as a line to tap: the whole line is the button. */
export const TAP =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 px-2 py-2.5 text-start";

/** A field's value as it is said: a choice by its label, else as the field says it (`ReviewField.say`). */
export const saidIn = <Key extends string>(field: ReviewField<Key>, values: Partial<Record<Key, string>>) => {
  const value = values[field.key] ?? "";
  return field.options?.find((option) => option.value === value)?.label ?? field.say?.(value) ?? value;
};
