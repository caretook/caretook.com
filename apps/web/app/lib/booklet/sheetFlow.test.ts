import type { FlowBand, FlowPart } from "./sheetFlow";

import { describe, expect, it } from "vitest";
import { bandsLoad, flowSheets, rowSheets, textPieces } from "./sheetFlow";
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

  it("starts running text where it stands, and an item taller than a sheet on one of its own", () => {
    const tall = [itemOf([], 400)];
    const above = { ...band(1, 1), items: [itemOf([], 50)] };
    expect(flowSheets([above, { ...band(1, 1), items: tall, running: true }], 1)).toHaveLength(1);
    expect(flowSheets([above, { ...band(1, 1), items: tall }], 1)).toHaveLength(2);
  });

  it("takes one sheet whenever the page's load fits one", () => {
    for (let count = 1; count < 120; count += 1) {
      const bands = [{ ...band(count), title: headingOf("Title") }, band(4, 2)];
      if (loadHeight([[bandsLoad(bands)]], 1) <= SHEET_ROOM_MM) expect(flowSheets(bands, 1)).toHaveLength(1);
    }
  });
});

it("parts text at its own lines, and a long line between words", () => {
  expect(textPieces("one\n\ntwo")).toEqual(["one", "", "two"]);
  const pieces = textPieces("word ".repeat(40).trim(), 50);
  expect(pieces.length).toBeGreaterThan(1);
  expect(pieces.join(" ")).toBe("word ".repeat(40).trim());
});

it("parts a table between its rows, each sheet under its headings, and sends what follows on when it has no room", () => {
  const paper = { top: 20, head: 10, foot: 50 };
  const sheets = (count: number) => rowSheets(Array<number>(count).fill(10), paper);
  const first = Math.floor((SHEET_ROOM_MM - 30) / 10);
  const next = Math.floor((SHEET_ROOM_MM - 10) / 10);
  expect(sheets(0)).toEqual({ sheets: [{ from: 0, to: 0 }], footApart: false });
  expect(sheets(first - 5)).toEqual({ sheets: [{ from: 0, to: first - 5 }], footApart: false });
  expect(sheets(first)).toEqual({ sheets: [{ from: 0, to: first }], footApart: true });
  expect(sheets(first + next + 1).sheets).toEqual([
    { from: 0, to: first },
    { from: first, to: first + next },
    { from: first + next, to: first + next + 1 },
  ]);
});
