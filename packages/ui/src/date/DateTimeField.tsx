import type { ZonedDateTime } from "@internationalized/date";
import type { SegmentStep } from "./DateFieldFrame";

import { getLocalTimeZone, now, parseAbsolute } from "@internationalized/date";
import { useState, useSyncExternalStore } from "react";
import { useKitText } from "../kitWords";
import { steppedMinute } from "../timeOfDay";
import { DateFieldFrame } from "./DateFieldFrame";

const neverChanges = () => () => undefined;
/** The device's zone, or null on a server and while the browser takes its page over: neither knows the other's. */
const useDeviceZone = () => useSyncExternalStore(neverChanges, getLocalTimeZone, () => null);

/**
 * Date and time, typed segment by segment (keyboard and screen-reader
 * friendly, from React Aria), with a "Pick a date" button that opens a
 * month calendar. Picking a day keeps the time. Submits as `name`, a zoned
 * value such as "2026-11-17T15:30:00-08:00[America/Los_Angeles]",
 * for the app to parse. Outside a form, `onChange` gets each complete value
 * as ISO 8601 (UTC). The calendar opens in its own popover, except inside
 * `InlineCalendars` (another popover's fields, the entry page's time chip),
 * where it opens inline below the field, the panel's width, one at a time.
 * `error` shows under the field (it describes the segments, which
 * are marked invalid), styled like the field primitive's. `max` (ISO 8601)
 * is the latest time it takes: later days can't be picked in the calendar,
 * and a later typed time is invalid (the form won't submit). `granularity`
 * "day" shows the date alone (an all-day item). `dayPickTime` sets the time
 * the first time the day changes (an appointment whose day is picked first
 * starts at 9:00); after that, picking a day keeps the time as usual.
 * `calendarOpen` opens the calendar as the field mounts. `onCalendarPick`
 * is called after a day is picked in the calendar (not typed), once
 * `onChange` has the new value. `timeZone` shows
 * and edits the time in that zone instead of the device's, and then the zone
 * shows after the time. `minuteStep` makes the minute segment's step keys move on that
 * grid (:10 goes to :15 or :00); a typed or saved minute stays as it is.
 * The hour segment's arrow keys move through the day's 24 hours (11 AM up is
 * 12 PM) and never change the date (11 PM up is 12 AM that day); PageUp and
 * PageDown do the same, two hours at a time (10 AM up is 12 PM).
 * While a part is blank, `onChange` is silent and the value stays the last
 * complete one, so a form calls `unfinishedDay` before it saves: the field
 * then asks for the rest (before any `error`) until every part is filled.
 * `required` puts a `*` after the label and marks the segments
 * `aria-required` (React Aria keeps the browser's popup away).
 */
export function DateTimeField({
  name,
  label,
  defaultValue,
  onChange,
  error,
  required,
  max,
  granularity = "minute",
  dayPickTime,
  calendarOpen,
  onCalendarPick,
  timeZone,
  minuteStep,
}: {
  name?: string;
  label: string;
  /** ISO 8601; defaults to now. */
  defaultValue?: string;
  onChange?: (iso: string) => void;
  error?: string;
  /** It must be set: a `*` after the label, `aria-required` on the segments. */
  required?: boolean;
  /** ISO 8601: the latest time allowed. */
  max?: string;
  granularity?: "minute" | "day";
  /** The time the first change of day sets. */
  dayPickTime?: { hour: number; minute: number };
  /** Open the calendar on mount. */
  calendarOpen?: boolean;
  /** A day was picked in the calendar (after `onChange`). */
  onCalendarPick?: () => void;
  /** The IANA zone the time is shown and typed in; the device's by default. A field rendered on a server needs it. */
  timeZone?: string;
  /** The minutes the step keys move by. */
  minuteStep?: number;
}) {
  const zone = timeZone ?? getLocalTimeZone();
  const deviceZone = useDeviceZone();
  const [value, setValue] = useState<ZonedDateTime>(() =>
    defaultValue ? parseAbsolute(defaultValue, zone) : now(zone).set({ second: 0, millisecond: 0 }),
  );
  // Every part blank: the field shows no value, and `value` is what it fills in from.
  const [cleared, setCleared] = useState(false);
  const [timeSet, setTimeSet] = useState(!dayPickTime);
  const words = useKitText();

  const change = (next: ZonedDateTime | null) => {
    setCleared(!next);
    if (!next) return;
    let picked = next;
    if (!timeSet && next.toString().slice(0, 10) !== value.toString().slice(0, 10)) {
      setTimeSet(true);
      picked = next.set({ ...dayPickTime, second: 0, millisecond: 0 });
    }
    setValue(picked);
    onChange?.(picked.toAbsoluteString());
  };

  const step = (part: string | undefined, { sign, page }: SegmentStep) => {
    if (part === "minute" && minuteStep)
      return value.set({ minute: steppedMinute(value.minute, sign, minuteStep) });
    // React Aria's 12-hour segment wraps inside AM or PM (11 AM up is 12 AM).
    // Take only the steps across that edge, a page (2 hours) as well as one, so
    // they move through the day's 24 hours on the same date (B-585, B-605);
    // every other step, and its typing buffer, stays React Aria's.
    if (part === "hour") {
      const amount = sign * (page ? 2 : 1);
      const inHalfDay = (value.hour % 12) + amount;
      return inHalfDay >= 0 && inHalfDay < 12 ? null : value.cycle("hour", amount);
    }
    return null;
  };

  return (
    <DateFieldFrame<ZonedDateTime>
      name={name}
      label={label}
      value={cleared ? null : value}
      onChange={change}
      // Keeps the zone (and the time, for a day picked) while every part is blank.
      placeholderValue={value}
      granularity={granularity}
      // The zone shows only when it isn't the device's own.
      hideTimeZone={timeZone === undefined || timeZone === deviceZone}
      maxValue={max ? parseAbsolute(max, zone) : undefined}
      required={required}
      error={error}
      unfinishedMessage={granularity === "day" ? words.dateUnfinished : words.dateTimeUnfinished}
      onStep={step}
      calendarOpen={calendarOpen}
      onCalendarPick={onCalendarPick}
    />
  );
}
