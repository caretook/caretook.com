import type { CalendarDate } from "@internationalized/date";
import type { ReactNode } from "react";

import { useState } from "react";
import { DateFieldFrame } from "./DateFieldFrame";
import { dayOf } from "./dayOf";
import { useKitText } from "../kitWords";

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
  className,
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
  /** Classes for the outer element. */
  className?: string;
}) {
  const words = useKitText();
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
      unfinishedMessage={words.dayUnfinished}
      className={className}
    />
  );
}
