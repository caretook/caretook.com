// Moving a date field by whole days with its segments' arrow keys. A segment wraps
// inside its own unit, the day at 31 in every month: on the 1st, day down is the 31st,
// in December a future date and in November one that doesn't exist (the field shows it
// and keeps its last real date until blur). So a move steps the year, then the month
// (each clamps the day to the month: 31 January, month up, is 28 February), then the
// day without wrapping, which stays between two days the month has. Dates only, no
// clock and no zone: the caller reads the date from the field.

/** @typedef {{ year: number, month: number, day: number }} FieldDate */

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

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

/** `date` after one arrow press on its year or month (`by` 1 or -1), as the field steps it. */
const step = ({ year, month, day }, segment, by) => {
  const next =
    segment === "year" ? { year: year + by, month } : { year, month: ((month + 11 + by) % 12) + 1 };
  return { ...next, day: Math.min(day, daysInMonth(next.year, next.month)) };
};

/**
 * The arrow presses that take the field from `from` to `to`, in order: which segment,
 * and how many (positive is ArrowUp). The day's count from where the year's and the
 * month's leave it.
 * @param {FieldDate} from
 * @param {FieldDate} to
 * @returns {{ segment: "year" | "month" | "day", presses: number }[]}
 */
export function datePresses(from, to) {
  const years = to.year - from.year;
  // The shorter way round the year: January to December is one down.
  const months = ((to.month - from.month + 18) % 12) - 6;
  let at = from;
  for (let i = 0; i < Math.abs(years); i++) at = step(at, "year", Math.sign(years));
  for (let i = 0; i < Math.abs(months); i++) at = step(at, "month", Math.sign(months));
  return [
    { segment: "year", presses: years },
    { segment: "month", presses: months },
    { segment: "day", presses: to.day - at.day },
  ].filter(({ presses }) => presses !== 0);
}
