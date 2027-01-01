import type { Ref } from "react";
import type { ReviewField } from "./ScanReview";

import { scan as scanText } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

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

/** "Change" as a button, on an answered line, as `StripQuestion`'s says it. `open`: what it opens stands open. */
export function ChangeTap({
  says,
  open,
  disabled,
  onPress,
  ref,
}: {
  says: string;
  open?: boolean;
  disabled?: boolean;
  onPress: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const t = useText(scanText);
  return (
    <button
      ref={ref}
      type="button"
      className={`${CHANGE} rounded-field hover:bg-base-200 -my-1 min-h-11 px-1.5`}
      aria-label={`${t("kind.change")}: ${says}`}
      aria-expanded={open}
      disabled={disabled}
      data-scan-reopen=""
      onClick={onPress}
    >
      {t("kind.change")}
    </button>
  );
}

/**
 * A scanner's way to empty what it holds, quiet: on the line that counts it, no taller for it (a short phone's ten
 * fields need the room), or `beside` another button.
 */
export function StartOver({ beside = false, onPress }: { beside?: boolean; onPress: () => void }) {
  const t = useText(scanText);
  return (
    <Button
      variant="ghost"
      className={beside ? "bg-base-100" : "text-primary -my-2.5 ml-auto min-h-10"}
      data-scan-start-over=""
      onClick={onPress}
    >
      {t("startOver")}
    </Button>
  );
}
