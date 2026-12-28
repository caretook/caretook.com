import type { ReviewField } from "./ScanReview";

// What the review's rows and one record's check are built from (`ScanReview`).

/** A label's column and its value's: one width down a row, so the values line up. */
export const LINE = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2";
/** A value as a line to tap: the whole line is the button. */
export const TAP =
  "rounded-field motion-colors hover:bg-base-200 active:bg-base-300 -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-start gap-2 px-2 py-2.5 text-start";

/** The choices a field has in a row with these values, where it is a choice. */
export const optionsOf = <Key extends string>(
  { options }: ReviewField<Key>,
  values: Partial<Record<Key, string>>,
) => (typeof options === "function" ? options(values) : options);

/** A field's value as it is said: a choice by its label, else as the field says it (`ReviewField.say`). */
export const saidIn = <Key extends string>(field: ReviewField<Key>, values: Partial<Record<Key, string>>) => {
  const value = values[field.key] ?? "";
  return (
    optionsOf(field, values)?.find((option) => option.value === value)?.label ?? field.say?.(value) ?? value
  );
};

/** "Change" on an answered line: the one word that says an answer can be taken back. */
export const CHANGE = "text-primary shrink-0 text-sm font-semibold";
