import type { CalendarDate } from "@internationalized/date";
import type { ReactNode } from "react";

import { parseDate } from "@internationalized/date";
import { useState } from "react";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { DateFieldFrame } from "./DateFieldFrame";

/** No day for text that isn't one (a link's prefill can be anything). */
const dayOf = (text: string | null | undefined) => {
  try {
    return text ? parseDate(text) : null;
  } catch {
    return null;
  }
};

/**
 * A calendar day in a form ("YYYY-MM-DD", or "" for none): `DateTimeField`'s
 * segments and calendar, with no time and no time zone. It opens empty without
 * a `defaultValue`, and a Clear button empties it unless it's `required`.
 *
 * While only some parts are filled the value stays the last complete day, so a
 * form calls `unfinishedDay` before it saves; the field then asks for the rest
 * until the day is finished or cleared.
 *
 * Uncontrolled: give it a new `key` to start over. `onChange` hears finished
 * and cleared days, never a half-typed one. Inside a browser `<dialog>`
 * (`ConfirmDialog`), wrap it in `InlineCalendars`.
 */
export function DayField({
  label,
  name,
  defaultValue,
  help,
  error,
  min,
  required,
  onChange,
}: {
  label: ReactNode;
  name: string;
  defaultValue?: string | null;
  help?: ReactNode;
  /** The form's own message; a half-typed day's comes first. */
  error?: string;
  /** "YYYY-MM-DD": the first day it takes. */
  min?: string;
  /** It must be set: a `*` after the label, and no Clear button. */
  required?: boolean;
  onChange?: (day: string) => void;
}) {
  const t = useText(common);
  const [value, setValue] = useState<CalendarDate | null>(() => dayOf(defaultValue));
  return (
    <DateFieldFrame<CalendarDate>
      day
      granularity="day"
      name={name}
      label={label}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next?.toString() ?? "");
      }}
      minValue={dayOf(min) ?? undefined}
      required={required}
      help={help}
      error={error}
      unfinishedMessage={t("kit.dayUnfinished")}
    />
  );
}
