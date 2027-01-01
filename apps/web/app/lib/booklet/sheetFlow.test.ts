import type { FlowBand, FlowPart } from "./sheetFlow";

import { describe, expect, it } from "vitest";
import { bandsLoad, flowSheets, joinPieces, pageSheets, textPieces } from "./sheetFlow";
import { headingOf, itemOf, lineOf, loadHeight, SHEET_MM, SHEET_ROOM_MM } from "./typeStep";

const rows = (count: number, gap = 1) =>
  Array.from({ length: count }, () => itemOf([lineOf("One line")], gap));
const band = (count: number, columns = 3): FlowBand => ({
  width: SHEET_MM.width,
  columns,
  items: rows(count),
});
/** The items a band's parts hold, in reading order. */
const held = (sheets: readonly FlowPart[][], index = 0) =>
  sheets
    .flat()
    .filter((part) => part.band === index)
    .flatMap((part) => part.columns)
    .flatMap(({ from, to }) => Array.from({ length: to - from }, (_, i) => from + i));
const upTo = (count: number) => Array.from({ length: count }, (_, i) => i);

describe("flowSheets", () => {
  it("holds every item once and in order, however many sheets they take", () => {
    for (const count of [0, 1, 2, 7, 90, 400])
      for (const columns of [1, 2, 3])
        expect(held(flowSheets([band(count, columns)], 1, 20))).toEqual(upTo(count));
  });

  it("shares a short list evenly over its columns, on one sheet", () => {
    const sheets = flowSheets([band(9)], 1);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]![0]!.columns.map(({ from, to }) => to - from)).toEqual([3, 3, 3]);
  });

  it("never fills a column past its sheet, the first one's used part counted", () => {
    const top = 60;
    const load = band(200);
    const sheets = flowSheets([load], 2, top);
    expect(sheets.length).toBeGreaterThan(1);
    for (const [n, parts] of sheets.entries())
      for (const { from, to } of parts.flatMap((part) => part.columns)) {
        const column = [[{ width: 79, items: load.items.slice(from, to) }]];
        expect(loadHeight(column, 2)).toBeLessThanOrEqual(SHEET_ROOM_MM - (n ? 0 : top) + 0.01);
      }
  });

  it("keeps a heading with what it heads", () => {
    const items = upTo(80).flatMap(() => [headingOf("Heading"), ...rows(2)]);
    const parts = flowSheets([{ width: SHEET_MM.width, columns: 3, items }], 1).flat();
    for (const { to } of parts.flatMap((part) => part.columns)) expect(items[to - 1]!.heading).toBeFalsy();
  });

  it("starts a band that has no room left on the next sheet, with its title", () => {
    const title = headingOf("Title");
    const tall = { ...band(1, 1), items: [itemOf([], 170)] };
    const sheets = flowSheets([tall, { ...band(3, 1), title, items: rows(3, 20) }], 1);
    expect(sheets.map((parts) => parts.map((part) => [part.band, part.first]))).toEqual([
      [[0, true]],
      [[1, true]],
    ]);
  });

  it("starts an item taller than a sheet on one of its own", () => {
    const tall = [itemOf([], 400)];
    const above = { ...band(1, 1), items: [itemOf([], 50)] };
    expect(flowSheets([above, { ...band(1, 1), items: tall }], 1)).toHaveLength(2);
  });

  it("takes one sheet whenever the page's load fits one", () => {
    for (let count = 1; count < 120; count += 1) {
      const bands = [{ ...band(count), title: headingOf("Title") }, band(4, 2)];
      if (loadHeight([[bandsLoad(bands)]], 1) <= SHEET_ROOM_MM) expect(flowSheets(bands, 1)).toHaveLength(1);
    }
  });
});

describe("a page that runs over", () => {
  const side = (count: number, columns = 1): FlowBand => ({
    ...band(count, columns),
    width: columns === 1 ? 79 : SHEET_MM.width,
  });
  const all = (sheets: ReturnType<typeof pageSheets>, index: number) =>
    held(
      sheets.map((sheet) => [...sheet.sides.flat(), ...sheet.across]),
      index,
    );

  it("prints every item once, in order, whichever side runs over, with and without the foot and the spill", () => {
    for (const counts of [
      [3, 4, 5],
      [90, 2, 60],
      [2, 200, 1],
      [0, 0, 300],
    ])
      for (const spill of [false, true])
        for (const foot of [[], [band(70)]]) {
          const sheets = pageSheets({ sides: counts.map((n) => [side(n)]), foot, spill }, 1, 20, 8);
          expect(counts.map((_, i) => all(sheets, i))).toEqual(counts.map(upTo));
          if (foot.length) expect(all(sheets, 3)).toEqual(upTo(70));
          expect(sheets.slice(1).every((sheet) => sheet.across.length)).toBe(true);
        }
  });

  it("takes one sheet when there is nothing to place", () => {
    expect(pageSheets({ sides: [] }, 1, 20, 8)).toEqual([{ sides: [], across: [] }]);
    expect(pageSheets({ sides: [[side(0)]], spill: true }, 1, 20, 8)).toHaveLength(1);
  });

  it("leaves no empty column before what goes on: it fills the next sheet's first one first", () => {
    const sheets = pageSheets({ sides: [[side(2)], [side(3)], [side(40)]] }, 1, 20, 8);
    expect(sheets).toHaveLength(2);
    expect(sheets[1]!.across.map((part) => [part.first, part.columns.length])).toEqual([[false, 1]]);
    const two = flowSheets([band(75, 2)], 1, 20, 8);
    expect(two[1]!.map((part) => part.columns.length)).toEqual([1]);
  });

  it("puts the foot before what the sides had too much of", () => {
    const sheets = pageSheets({ sides: [[side(40)], [side(1)]], foot: [band(6)] }, 1, 20, 8);
    expect(sheets.map((sheet) => sheet.across.map((part) => part.band))).toEqual([[], [2, 0]]);
  });

  it("puts what goes on before a list that only starts there, and a list's own second part with it", () => {
    const placed = (joins: boolean) => {
      const sides = [
        [side(40), side(6)],
        [side(40), { ...side(3), joins }],
      ];
      return pageSheets({ sides }, 1, 20, 8).flatMap((sheet) =>
        sheet.across.map((part) => [part.band, part.first]),
      );
    };
    expect(placed(false)).toEqual([
      [0, false],
      [2, false],
      [1, true],
      [3, true],
    ]);
    expect(placed(true).map(([index]) => index)).toEqual([0, 2, 3, 1]);
  });

  it("a list that goes with one all on the first sheet stands before what only starts on the next", () => {
    const sides = [
      [side(40), side(6)],
      [side(20), { ...side(40), joins: true }],
    ];
    const next = pageSheets({ sides }, 1, 20, 8).flatMap((sheet) => sheet.across.map((part) => part.band));
    expect(next).toEqual([0, 3, 1]);
  });

  it("stands a few lines too many under a short last side, and not under a full one", () => {
    const spilled = (last: number) =>
      pageSheets({ sides: [[side(38)], [side(last)]], spill: true }, 1, 20, 8);
    expect(spilled(4)).toHaveLength(1);
    expect(spilled(4)[0]!.sides[1]!.map((part) => [part.band, part.first])).toEqual([
      [1, true],
      [0, false],
    ]);
    expect(spilled(30)).toHaveLength(2);
  });

  it("says a heading again where a next sheet parts it from its items, and leaves the room", () => {
    const items = [headingOf("Heading"), ...rows(100)];
    const under = (item: number) => (item ? 0 : undefined);
    const sheets = flowSheets([{ width: SHEET_MM.width, columns: 2, items, under }], 1, 0, 8);
    expect(sheets.map((parts) => parts[0]!.again)).toEqual([undefined, 0]);
    const plain = flowSheets(
      [{ width: SHEET_MM.width, columns: 2, items: [...items, ...rows(60)] }],
      1,
      0,
      8,
    );
    const said = flowSheets(
      [{ width: SHEET_MM.width, columns: 2, items: [...items, ...rows(60)], under }],
      1,
      0,
      8,
    );
    const firstColumn = (sheetsOf: FlowPart[][]) => sheetsOf[1]![0]!.columns[0]!;
    expect(firstColumn(said).to).toBeLessThan(firstColumn(plain).to);
  });
});

it("parts text at its own lines, and a long line between words", () => {
  expect(textPieces("one\n\ntwo").map(({ text }) => text)).toEqual(["one", "", "two"]);
  const long = "word ".repeat(40).trim();
  const text = `${long}\n\n${long}\nlast`;
  const pieces = textPieces(text, 50);
  expect(pieces.length).toBeGreaterThan(6);
  expect(joinPieces(pieces)).toBe(text);
});
