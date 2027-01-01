import type { WeeklyBlock, WeeklyLine, WeeklyPart } from "./weeklyPaper";

import { describe, expect, it } from "vitest";
import { weeklyPaper } from "./weeklyPaper";

const block = (kind: WeeklyLine, rows = 1, title = "Medicine 10 mg"): WeeklyBlock => ({
  kind,
  rows,
  title,
  lines: ["1 tablet"],
});
const group = (count: number, kind: WeeklyLine = "dose", rows = 1) =>
  Array.from({ length: count }, () => block(kind, rows));

/** Every row printed, as group.block.row, in print order. */
const printed = (sheets: WeeklyPart[][]) =>
  sheets
    .flat()
    .flatMap(({ group: g, pieces }) =>
      pieces.flatMap(({ block: b, from, to }) =>
        Array.from({ length: to - from }, (_, i) => `${g}.${b}.${from + i}`),
      ),
    );
const rowsOf = (groups: WeeklyBlock[][]) =>
  groups.flatMap((blocks, g) =>
    blocks.flatMap(({ rows }, b) => Array.from({ length: rows }, (_, i) => `${g}.${b}.${i}`)),
  );

describe("weeklyPaper", () => {
  it.each([
    ["nothing", []],
    ["a short chart", [group(3), group(2, "written", 2)]],
    ["one that runs over", [group(9), group(8), group(7), group(3, "timed", 6), group(5, "written", 2)]],
    ["groups longer than a sheet", [group(40), group(30, "written", 2)]],
    ["a medicine longer than a sheet", [group(2), [block("timed", 24), block("timed", 3)]]],
    ["one alone, too long for the first sheet", [[block("timed", 14)]]],
  ])("prints every row once and in order, no sheet or group empty: %s", (_what, groups) => {
    const sheets = weeklyPaper(groups);
    expect(printed(sheets)).toEqual(rowsOf(groups));
    if (groups.length) expect(sheets.every((parts) => parts.length)).toBe(true);
    expect(sheets.flat().every((part) => part.pieces.length)).toBe(true);
  });

  it("starts the next sheet with a group that no longer fits whole", () => {
    const sheets = weeklyPaper([group(10), group(6), group(8)]);
    expect(sheets.map((parts) => parts.map((part) => [part.group, part.continued]))).toEqual([
      [
        [0, false],
        [1, false],
      ],
      [[2, false]],
    ]);
  });

  it("names a group again where it goes on, its medicines whole", () => {
    const sheets = weeklyPaper([group(12, "written", 2)]);
    expect(sheets.map(([part]) => part?.continued)).toEqual([false, true]);
    expect(sheets.flat().flatMap((part) => part.pieces.map(({ from, to }) => to - from))).toEqual(
      Array.from({ length: 12 }, () => 2),
    );
  });

  it("gives a name that wraps its room", () => {
    const long = Array.from({ length: 18 }, () =>
      block("dose", 1, "Extended release multi-ingredient example tablet, the long one, 250 mg"),
    );
    expect(weeklyPaper([group(18)])).toHaveLength(1);
    expect(weeklyPaper([long]).length).toBeGreaterThan(1);
  });
});
