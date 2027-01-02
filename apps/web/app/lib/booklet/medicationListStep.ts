import type { TypeStep } from "./typeStep";

import { MM_PER_POINT, ownWidth, scaleOf, SHEET_MM, SHEET_ROOM_MM, wrappedLines } from "./typeStep";

// The Medication list prints larger than the other pages, over as many sheets as it needs, so its steps and where its
// sheets end are worked out here, by counting lines from the data: each sheet then has its own column headings (Safari
// repeats none), and a medicine or a kind's heading is never parted from its own, nor a kind's last medicine
// from the one before it. Pure.

/** The paper a list is printed on: the booklet's landscape sheet, or the list's own upright one. In millimeters. */
export type ListPaper = {
  width: number;
  height: number;
  /** The short tables stand side by side. */
  tablesBeside: boolean;
  /** The table's columns, parts of its width. */
  columns: readonly number[];
};
export const LANDSCAPE_LIST: ListPaper = {
  width: SHEET_MM.width,
  height: SHEET_ROOM_MM,
  tablesBeside: true,
  columns: [0.26, 0.33, 0.13, 0.15, 0.13],
};
export const UPRIGHT_LIST: ListPaper = {
  width: 184.6,
  height: 246,
  tablesBeside: false,
  columns: [0.27, 0.31, 0.15, 0.14, 0.13],
};

/** One kind's medicines: each row is its cells' text. */
export type ListGroup = { rows: readonly (readonly string[])[] };
export type ListLoad = {
  groups: readonly ListGroup[];
  /** The lines of the allergies' box and the conditions', which stand side by side, at a scale; the landscape sheet's in two columns. */
  boxLines: (scale: number) => number;
  /** The rows of the two short tables after the list. */
  tables: readonly [number, number];
};
/** One sheet's part of a kind: rows `from` to before `to` of group `group`. */
export type ListPart = { group: number; from: number; to: number };
export type ListLayout = {
  step: TypeStep;
  /** The first is empty when the boxes leave no room for a medicine: the list starts on the next. */
  sheets: ListPart[][];
  /** The short tables start a sheet of their own. */ tablesApart: boolean;
};

/** A line of the table, of its headings, and of running text, at the smallest step. */
const ROW_LINE = 9.5 * 1.32 * MM_PER_POINT;
const HEAD_LINE = 8.5 * 1.32 * MM_PER_POINT;
const TEXT_LINE = 10 * 1.32 * MM_PER_POINT;
/** What a row, a kind's heading and the column headings have around their text. */
const ROW_GAP = 2.1;
const KIND_GAP = 2.5;
const HEADINGS_GAP = 1.6;
/** Between a cell's text and the next column. */
const CELL_GAP = 2;

const rowHeight = (cells: readonly string[], paper: ListPaper, scale: number) =>
  Math.max(
    1,
    ...cells.map((text, i) =>
      wrappedLines(text, paper.width * paper.columns[i]! - CELL_GAP, 9.5 * scale, ownWidth),
    ),
  ) *
    ROW_LINE *
    scale +
  ROW_GAP;

/** The list laid out at one step. */
const laidOut = (
  { groups, boxLines: boxLinesAt, tables }: ListLoad,
  paper: ListPaper,
  step: TypeStep,
): ListLayout => {
  const scale = scaleOf(step);
  const boxLines = boxLinesAt(scale);
  const headings = HEAD_LINE * scale + HEADINGS_GAP;
  const kind = ROW_LINE * scale + KIND_GAP;
  // The title, whose list it is, the boxes and the section's heading.
  const top =
    (14 * 1.1 + 9 * 1.3 + 10.5 * 1.15) * scale * MM_PER_POINT +
    (boxLines ? 10.5 * 1.15 * scale * MM_PER_POINT + boxLines * TEXT_LINE * scale + 8.5 : 0) +
    6.5;
  const continued = 10.5 * 1.3 * scale * MM_PER_POINT + 2;
  const fresh = paper.height - continued - headings;
  /** On a sheet the list starts on, under its own heading. */
  const opening = fresh - 10.5 * 1.15 * scale * MM_PER_POINT - 1;
  const sheets: ListPart[][] = [[]];
  let left = paper.height - top - headings;
  for (const [group, { rows }] of groups.entries()) {
    let part: ListPart | null = null;
    for (const [i, cells] of rows.entries()) {
      const height = rowHeight(cells, paper, scale);
      const begun = sheets.length > 1 || sheets[0]!.length > 0;
      if (height + (part ? 0 : kind) > left && (begun || opening > left)) {
        const sheet = sheets.at(-1)!;
        sheets.push([]);
        left = begun ? fresh : opening;
        // A kind's one last row takes the one before it over, unless that is all its sheet has.
        const before: number =
          part && i === rows.length - 1 && (part.to - part.from > 1 || sheet.length > 1)
            ? rowHeight(rows[i - 1]!, paper, scale)
            : Infinity;
        if (part && kind + before + height <= left) {
          part.to -= 1;
          if (part.to === part.from) sheet.pop();
          part = { group, from: i - 1, to: i };
          sheets.at(-1)!.push(part);
          left -= kind + before;
        } else part = null;
      }
      if (!part) {
        part = { group, from: i, to: i };
        sheets.at(-1)!.push(part);
        left -= kind;
      }
      part.to = i + 1;
      left -= height;
    }
  }
  const table = (count: number) =>
    (10.5 * 1.15 * MM_PER_POINT + ROW_LINE * 1.4 * count) * scale + 9 + headings + ROW_GAP * count;
  const tablesHeight = paper.tablesBeside
    ? Math.max(...tables.map(table))
    : table(tables[0]) + table(tables[1]);
  return { step, sheets, tablesApart: tablesHeight > left };
};

const sheetCount = ({ sheets, tablesApart }: ListLayout) => sheets.length + (tablesApart ? 1 : 0);

/**
 * The list's size and its sheets: 14 points when it fits two sheets at it, else whichever of 14 and 12 needs fewer
 * sheets, the larger on a tie.
 */
export const medicationListLayout = (load: ListLoad, paper: ListPaper): ListLayout => {
  const large = laidOut(load, paper, 3);
  if (sheetCount(large) <= 2) return large;
  const small = laidOut(load, paper, 2);
  return sheetCount(small) < sheetCount(large) ? small : large;
};
