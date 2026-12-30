import type { ScanBox, ScanLine } from "./scanText";

import { isKnownTest } from "./labTests";
import { foldHead } from "./pageColumns";

// Two columns of tests side by side on one page, parted before the page's rows are tied: level with each other
// they would be read as one row, a name with its neighbour's value. A page is cut only where it proves that it
// holds two columns; an ordinary table, however wide, comes back whole.

/** What a heading of a table names, as far as the columns ask: nothing for a cell that is no heading. */
export type HeadKind = "name" | "result" | "date" | "other" | undefined;

type Cell = { line: ScanLine; box: ScanBox; kind: HeadKind };

const right = ({ box }: Cell) => box.x + box.width;
const bottom = ({ box }: Cell) => box.y + box.height;
const middle = ({ box }: Cell) => box.y + box.height / 2;
/** Whether two cells stand on one line. */
const isLevel = (a: Cell, b: Cell) =>
  Math.min(bottom(a), bottom(b)) - Math.max(a.box.y, b.box.y) >= 0.3 * Math.min(a.box.height, b.box.height);

/** A heading with the next result's (or date's) heading at its right, on its line. */
type Header = { name: Cell; result: Cell };
const headersOf = (cells: readonly Cell[]): Header[] =>
  cells.flatMap((name) => {
    if (name.kind !== "name") return [];
    const after = cells
      .filter((cell) => cell.kind && cell.box.x >= right(name) && isLevel(cell, name))
      .sort((a, b) => a.box.x - b.box.x);
    const next = after.findIndex((cell) => cell.kind === "name");
    const result = (next < 0 ? after : after.slice(0, next)).find(
      ({ kind }) => kind === "result" || kind === "date",
    );
    return result ? [{ name, result }] : [];
  });

/** Two headers side by side, the left one first: the same headings for the name and the value, printed twice. */
function twice(cells: readonly Cell[]): [Header, Header] | null {
  const headers = headersOf(cells).sort((a, b) => a.name.box.y - b.name.box.y);
  const same = (a: Cell, b: Cell) => foldHead(a.line.text) === foldHead(b.line.text);
  for (const [i, one] of headers.entries())
    for (const other of headers.slice(i + 1)) {
      const [left, over] = one.name.box.x < other.name.box.x ? [one, other] : [other, one];
      // Level, or one a little lower than the other: never one table under another.
      const near = Math.abs(middle(left.name) - middle(over.name)) < 3 * left.name.box.height;
      if (
        near &&
        right(left.result) < over.name.box.x &&
        same(left.name, over.name) &&
        same(left.result, over.result)
      )
        return [left, over];
    }
  return null;
}

const NUMBER = /^[<>≤≥]?\s?=?\s?\d/;
/** The rows that start with a known test's name and have its number after it, before the next such name. */
function valued(cells: readonly Cell[]): Cell[] {
  const named = cells.filter(({ line: { text } }) => {
    const name = /^(\D*?\p{L}.*?)\s+[<>≤≥]?\s?\d/u.exec(text.trim())?.[1] ?? text;
    return /\p{L}/u.test(name) && isKnownTest(name);
  });
  return named.filter((name) => {
    if (/\p{L}\S*\s+[<>≤≥]?\s?\d/u.test(name.line.text)) return true;
    const next = cells
      .filter((cell) => cell !== name && cell.box.x >= right(name) && isLevel(cell, name))
      .sort((a, b) => a.box.x - b.box.x)[0];
    return !!next && NUMBER.test(next.line.text.trim());
  });
}

/** How many rows a side must have to show itself a column of tests, where no heading does. */
const ROWS = 3;

/** Where the right column starts and the left one's last known edge, as the page's rows alone show it. */
function byRows(cells: readonly Cell[]): { left: Cell[]; over: Cell[] } | null {
  const rows = valued(cells);
  for (const start of [...rows].sort((a, b) => a.box.x - b.box.x)) {
    const over = rows.filter((row) => Math.abs(row.box.x - start.box.x) < start.box.height);
    const left = rows.filter((row) => right(row) < start.box.x - start.box.height);
    // Side by side: over the same stretch of the page, not one list under another.
    const beside = left.filter(
      (row) =>
        middle(row) > Math.min(...over.map(({ box }) => box.y)) - row.box.height &&
        middle(row) < Math.max(...over.map(bottom)) + row.box.height,
    );
    if (over.length >= ROWS && beside.length >= ROWS) return { left: beside, over };
  }
  return null;
}

/**
 * Where the page is cut: the middle of the clear space right before the column that `start` stands in, over
 * every cell given. Null where that column runs into what `from` stands in: a cell crosses, or there is no space.
 */
function gapBefore(cells: readonly Cell[], start: Cell, from: Cell): number | null {
  let left = start.box.x;
  for (let moved = true; moved;) {
    moved = false;
    for (const cell of cells)
      if (cell.box.x < left && right(cell) > left) {
        left = cell.box.x;
        moved = true;
      }
  }
  const before = Math.max(...cells.map(right).filter((edge) => edge <= left));
  return before >= right(from) && left - before >= start.box.height / 2 ? (before + left) / 2 : null;
}

/**
 * One page's placed lines in the parts they are read in: what stands over the columns, the left column, the
 * right one, and what stands under them; or the page whole, as one part. It is two columns only where
 * - the headings for a test and its result are printed twice, side by side; or
 * - with no headings, three rows or more on each side start with a test the app knows and have its number,
 *   and a clear space runs all the way down between them.
 * It holds for a stretch of the page: a line that crosses the space ends it, and so does a table's header as
 * wide as both. `kindOf`: what a cell names as a heading.
 */
export function partPage(lines: readonly ScanLine[], kindOf: (text: string) => HeadKind): ScanLine[][] {
  const whole = [[...lines]];
  if (lines.length < 2 * ROWS || lines.some((line) => !line.box)) return whole;
  const cells = lines
    .filter((line) => line.text.trim())
    .map((line): Cell => ({ line, box: line.box!, kind: kindOf(line.text) }));
  const heads = twice(cells);
  // One header alone is one table, wherever its rows leave a space and whatever a comment beside them says.
  const rows = heads || headersOf(cells).length ? null : byRows(cells);
  if (!heads && !rows) return whole;
  const top = heads
    ? Math.min(heads[0].name.box.y, heads[1].name.box.y)
    : Math.min(...[...rows!.left, ...rows!.over].map(({ box }) => box.y));
  const start = heads ? heads[1].name : rows!.over[0]!;
  const from = heads ? heads[0].result : rows!.left[0]!;
  const inside = cells.filter((cell) => middle(cell) >= top).sort((a, b) => a.box.y - b.box.y);
  // A line that reaches from one column into the other, and a header that only both together have.
  const crosses = (cell: Cell) =>
    cell.box.x < right(from) && right(cell) > start.box.x + start.box.height / 2;
  const spans = headersOf(cells).filter(
    ({ name, result }) => right(name) < start.box.x && result.box.x >= start.box.x - start.box.height,
  );
  const ends = [...inside.filter(crosses), ...spans.map(({ name }) => name)]
    .filter((cell) => middle(cell) >= top)
    .map(({ box }) => box.y);
  const end = Math.min(Infinity, ...ends);
  const band = inside.filter((cell) => middle(cell) < end);
  const cut = gapBefore(band, start, from);
  if (cut === null) return whole;
  const sided = (of: readonly Cell[], onLeft: boolean) => of.filter((cell) => cell.box.x < cut === onLeft);
  if (!heads && [true, false].some((onLeft) => valued(sided(band, onLeft)).length < ROWS)) return whole;
  // Under a line that crosses, the columns may go on: they do where both sides still show a test's row and no
  // header of its own stands there. The lines that cross are the page's, after both.
  const under = inside.filter((cell) => middle(cell) >= end);
  const across = under.filter(crosses);
  const rest = under.filter((cell) => !across.includes(cell));
  const goesOn =
    !headersOf(under).length &&
    [true, false].every((onLeft) => valued(sided(rest, onLeft)).length > 0) &&
    gapBefore([...band, ...rest], start, from) !== null;
  const columns = goesOn ? [...band, ...rest] : band;
  const linesOf = (of: readonly Cell[]) => of.map(({ line }) => line);
  return [
    linesOf(cells.filter((cell) => middle(cell) < top)),
    // A side may be two columns itself, on a page of three.
    ...partPage(linesOf(sided(columns, true)), kindOf),
    ...partPage(linesOf(sided(columns, false)), kindOf),
    ...(goesOn ? [linesOf(across)] : partPage(linesOf(under), kindOf)),
  ].filter((part) => part.length > 0);
}
