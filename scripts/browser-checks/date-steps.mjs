// Moving a date field by whole days with its segments' arrow keys. A segment wraps
// inside its own unit (1 December, day down: 31 December), so a move across a month's
// or a year's edge steps the year, then the month, then the day. Dates only, no
// clock and no zone: the caller reads the date from the field.

/** @typedef {{ year: number, month: number, day: number }} FieldDate */

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The shortest way round a segment of `size` values: positive is ArrowUp. */
const around = (from, to, size) => {
  const up = (((to - from) % size) + size) % size;
  return up > size / 2 ? up - size : up;
};

/**
 * The date `days` whole days from `date`, across any month's or year's edge.
 * @param {FieldDate} date
 * @param {number} days
 * @returns {FieldDate}
 */
export function addDays({ year, month, day }, days) {
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
}

/** `date` after one arrow press on `segment` (`by` 1 or -1), as the field steps it. */
const press = ({ year, month, day }, segment, by) => {
  const cycled = (value, size) => ((value - 1 + by + size) % size) + 1;
  if (segment === "day") return { year, month, day: cycled(day, daysInMonth(year, month)) };
  const next = { year, month, day, [segment]: segment === "year" ? year + by : cycled(month, 12) };
  return { ...next, day: Math.min(day, daysInMonth(next.year, next.month)) };
};

/**
 * The arrow presses that take the field from `from` to `to`, in order: which segment,
 * and how many (positive is ArrowUp). The year, then the month, then the day: a year or
 * month step clamps the day to a shorter month (31 January, month up: 28 February), so
 * the day's presses count from where those leave it.
 * @param {FieldDate} from
 * @param {FieldDate} to
 * @returns {{ segment: "year" | "month" | "day", presses: number }[]}
 */
export function datePresses(from, to) {
  let at = from;
  const step = (segment, presses) => {
    for (let i = 0; i < Math.abs(presses); i++) at = press(at, segment, Math.sign(presses));
    return { segment, presses };
  };
  return [
    step("year", to.year - at.year),
    step("month", around(at.month, to.month, 12)),
    step("day", around(at.day, to.day, daysInMonth(to.year, to.month))),
  ].filter(({ presses }) => presses !== 0);
}
