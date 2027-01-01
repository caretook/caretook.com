import { useMemo, useState } from "react";
import { Field } from "./Field";
import { useKitLocale } from "./kit";
import { useKitText } from "./kitWords";
import { currentHourTime, deviceTimeZone, hourFormat, minuteOptions } from "./timeOfDay";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/**
 * A time of day as an hour select and a minute select (00, 15, 30, 45), native
 * so a phone shows its own picker. Submits as `name`, "HH:MM". A new required
 * time starts at the current hour in `timeZone` (the device's by default); an
 * `optional` one starts empty, with a "No time" hour. A saved off-grid time
 * such as 08:10 stays as it is and shows as an extra minute until changed.
 * Controlled with `value` and `onChange`, or uncontrolled with `defaultValue`.
 * While `disabled` it submits nothing, as a disabled input does. The minute
 * keeps its own width and the hour takes the rest: give it at least `w-48`, so
 * the longest hour ("12 p.m." in Spanish) shows whole (B-3090).
 */
export function TimeSelect({
  name,
  label,
  value,
  defaultValue,
  onChange,
  timeZone,
  optional = false,
  disabled = false,
  help,
  error,
  labelHidden,
  required,
  className,
}: {
  name?: string;
  label: string;
  /** "HH:MM", or "" for none. */
  value?: string;
  defaultValue?: string;
  onChange?: (time: string) => void;
  /** The IANA zone a new time's current hour is read in. */
  timeZone?: string;
  optional?: boolean;
  disabled?: boolean;
  help?: string;
  error?: string;
  labelHidden?: boolean;
  /** It must be set: a `*` after the label, `aria-required` on the hour. */
  required?: boolean;
  /** Classes for the field's wrapper. */
  className?: string;
}) {
  const words = useKitText();
  const locale = useKitLocale();
  const hourText = useMemo(() => hourFormat(locale), [locale]);
  const [own, setOwn] = useState(
    () => defaultValue || (optional ? "" : currentHourTime(timeZone ?? deviceTimeZone())),
  );
  const time = value ?? own;
  const hour = time.slice(0, 2);
  const minute = time.slice(3, 5);

  const change = (next: string) => {
    setOwn(next);
    onChange?.(next);
  };

  return (
    <Field
      kind="select"
      label={label}
      help={help}
      error={error}
      labelHidden={labelHidden}
      required={required}
      className={className}
    >
      {(control) => (
        <div className="flex gap-1" data-time-select>
          {name && <input type="hidden" name={name} value={time} disabled={disabled} />}
          <select
            {...control}
            aria-label={words.hourOf(label)}
            className={`${control.className} min-w-0 flex-1`}
            value={hour}
            disabled={disabled}
            onChange={(e) => {
              const picked = e.currentTarget.value;
              change(picked ? `${picked}:${minute || "00"}` : "");
            }}
          >
            {(optional || !hour) && <option value="">{words.noTime}</option>}
            {HOURS.map((h) => {
              const id = String(h).padStart(2, "0");
              return (
                <option key={id} value={id}>
                  {hourText(h)}
                </option>
              );
            })}
          </select>
          <select
            aria-label={words.minuteOf(label)}
            // Its own width, not the field's `w-full`: the hour takes the rest.
            className={`${(control.className ?? "").replace(/\bw-full\b/, "w-auto")} flex-none`}
            value={minute || "00"}
            disabled={disabled || !hour}
            onChange={(e) => change(`${hour}:${e.currentTarget.value}`)}
          >
            {minuteOptions(minute).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      )}
    </Field>
  );
}
