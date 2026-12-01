// The browser checks' date steps (scripts/browser-checks/date-steps.mjs), against the
// field's own arithmetic: @internationalized/date's `cycle`, which wraps and clamps.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import { addDays, datePresses } from "../browser-checks/date-steps.mjs";

const { CalendarDate } = createRequire(new URL("../../apps/web/package.json", import.meta.url))(
  "@internationalized/date",
);

const date = (year, month, day) => ({ year, month, day });
const up = (segment, presses = 1) => ({ segment, presses });
const down = (segment, presses = 1) => ({ segment, presses: -presses });
/** What the field shows once the presses that move it by `days` are made. */
const moved = (from, days) => {
  let field = new CalendarDate(from.year, from.month, from.day);
  for (const { segment, presses } of datePresses(from, addDays(from, days)))
    for (let i = 0; i < Math.abs(presses); i++) field = field.cycle(segment, Math.sign(presses));
  return date(field.year, field.month, field.day);
};

describe("datePresses", () => {
  it.each([
    ["mid-month, the day alone", date(2026, 12, 15), -1, [down("day")]],
    ["1 December to 30 November", date(2026, 12, 1), -1, [down("month"), down("day")]],
    [
      "1 January to 31 December of the year before",
      date(2027, 1, 1),
      -1,
      [down("year"), down("month"), down("day")],
    ],
    ["31 December to 1 January", date(2026, 12, 31), 1, [up("year"), up("month"), up("day")]],
    ["31 January to 1 February, the day clamped on the way", date(2027, 1, 31), 1, [up("month"), up("day")]],
    ["no move", date(2026, 12, 1), 0, []],
  ])("%s", (_, from, days, presses) => {
    expect(datePresses(from, addDays(from, days))).toEqual(presses);
  });

  it("lands on the date, `days` away, from every day of a leap year and the years around it", () => {
    const wrong = [];
    for (let day = date(2027, 1, 1); day.year < 2030; day = addDays(day, 1)) {
      for (const days of [-366, -31, -2, -1, 1, 2, 31, 366]) {
        const real = new CalendarDate(day.year, day.month, day.day).add({ days });
        const got = moved(day, days);
        if (real.compare(new CalendarDate(got.year, got.month, got.day)) !== 0)
          wrong.push({ day, days, got });
      }
    }
    expect(wrong).toEqual([]);
  });
});
