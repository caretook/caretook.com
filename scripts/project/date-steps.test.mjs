// The browser checks' date steps (scripts/browser-checks/date-steps.mjs), against a
// model of the field: the date library's `cycle` for the year and month (DateTimeField
// clamps with it), React Aria's own for the day, which wraps at 31 in every month.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import { addDays, datePresses } from "../browser-checks/date-steps.mjs";

const { CalendarDate } = createRequire(new URL("../../apps/web/package.json", import.meta.url))(
  "@internationalized/date",
);

const date = (year, month, day) => ({ year, month, day });
const presses = (segment, count) => ({ segment, presses: count });
const library = ({ year, month, day }) => new CalendarDate(year, month, day);
/** CalendarDate constrains a day its month doesn't have, so that one reads back changed. */
const isReal = (shown) => library(shown).day === shown.day;

const press = (shown, segment, by) => {
  if (segment === "day") return { ...shown, day: ((shown.day + 30 + by) % 31) + 1 };
  const next = library(shown).cycle(segment, by);
  return date(next.year, next.month, next.day);
};
/** Every date the field shows on the way, the last one first reached by the last press. */
const path = (from, days) => {
  const shown = [from];
  for (const { segment, presses: count } of datePresses(from, addDays(from, days)))
    for (let i = 0; i < Math.abs(count); i++) shown.push(press(shown.at(-1), segment, Math.sign(count)));
  return shown;
};

describe("datePresses", () => {
  it.each([
    ["mid-month, the day alone", date(2026, 12, 15), -1, [presses("day", -1)]],
    ["1 December to 30 November", date(2026, 12, 1), -1, [presses("month", -1), presses("day", 29)]],
    ["1 March to 28 February", date(2027, 3, 1), -1, [presses("month", -1), presses("day", 27)]],
    [
      "1 March to 29 February in a leap year",
      date(2028, 3, 1),
      -1,
      [presses("month", -1), presses("day", 28)],
    ],
    [
      "1 January to 31 December of the year before",
      date(2027, 1, 1),
      -1,
      [presses("year", -1), presses("month", -1), presses("day", 30)],
    ],
    [
      "31 January to 1 February, the day clamped on the way",
      date(2027, 1, 31),
      1,
      [presses("month", 1), presses("day", -27)],
    ],
    ["no move", date(2026, 12, 1), 0, []],
  ])("%s", (_, from, days, expected) => {
    expect(datePresses(from, addDays(from, days))).toEqual(expected);
  });

  it("from every day of three years, leap one included, lands `days` away through real dates only", () => {
    const wrong = [];
    for (let from = date(2027, 1, 1); from.year < 2030; from = addDays(from, 1)) {
      for (const days of [-366, -31, -2, -1, 1, 2, 31, 366]) {
        const shown = path(from, days);
        const landed = shown.at(-1);
        if (library(from).add({ days }).compare(library(landed)) !== 0 || !shown.every(isReal))
          wrong.push({ from, days, shown });
      }
    }
    expect(wrong).toEqual([]);
  });
});
