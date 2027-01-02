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

  it("runs a group on over the next sheet when three of its rows fit, else starts it there", () => {
    const partsOf = (groups: WeeklyBlock[][]) =>
      weeklyPaper(groups).map((parts) =>
        parts.map(({ group: g, continued, pieces }) => ({
          g,
          continued,
          rows: pieces.reduce((rows, { from, to }) => rows + to - from, 0),
        })),
      );
    const ways = new Set<string>();
    for (const [next, size] of [
      [group(8), 8],
      [group(6, "written", 2), 12],
    ] as const)
      for (let count = 5; count < 20; count += 1) {
        const sheets = partsOf([group(count), next]);
        const left = sheets[0]!.find(({ g }) => g === 1)?.rows ?? 0;
        if (left === size) continue;
        ways.add(left ? "runs on" : "starts there");
        if (left) expect(left).toBeGreaterThanOrEqual(3);
        expect(sheets[1]![0]).toEqual({ g: 1, continued: left > 0, rows: size - left });
      }
    expect(ways).toEqual(new Set(["runs on", "starts there"]));
  });

  it("takes a second medicine over with a group's last one", () => {
    for (const before of [0, 4, 9])
      for (let count = 2; count < 60; count += 1)
        for (const blocks of [group(count), group(count, "timed"), group(count, "written", 2)]) {
          const groups = [...(before ? [group(before)] : []), blocks];
          const sheets = weeklyPaper(groups);
          expect(printed(sheets)).toEqual(rowsOf(groups));
          expect(sheets.at(-1)!.at(-1)!.pieces.length).toBeGreaterThan(1);
        }
  });

  it("leaves no one last row of a medicine longer than a sheet over the next", () => {
    for (let count = 2; count < 60; count += 1) {
      const sheets = weeklyPaper([[block("timed", count)]]);
      expect(printed(sheets)).toEqual(rowsOf([[block("timed", count)]]));
      const { from, to } = sheets.at(-1)![0]!.pieces[0]!;
      expect(to - from).toBeGreaterThan(1);
    }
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
