import type { LoadItem, TypeLoad, TypeStep } from "./typeStep";

import {
  columnWidth,
  fitsColumns,
  itemHeight,
  packedHeight,
  scaleOf,
  SHEET_ROOM_MM,
  wholeBlocks,
} from "./typeStep";

// Which of a page's items stand in which column of which sheet, worked out by counting lines. An iPhone's print has
// no CSS columns (WebKit's gives one long column) and cuts an item in two at a sheet's end, so each sheet and each of
// its columns is laid out as its own element. Pure.

/** Items read down columns side by side, under a title across them. */
export type FlowBand = {
  /** In millimeters, all its columns together. */
  width: number;
  columns: number;
  title?: LoadItem;
  items: readonly LoadItem[];
  /** Running text, which breaks by its own lines: it starts where it stands, however long. */
  running?: boolean;
};
/** One sheet's part of a band: each column's items, `from` to before `to`. `first`: it opens the band, with its title. */
export type FlowPart = { band: number; first: boolean; columns: { from: number; to: number }[] };

/** Between two bands. */
export const BAND_GAP_MM = 3;

const titleHeight = ({ title, width }: FlowBand, scale: number) =>
  title ? itemHeight(title, width, scale) : 0;

/** What `bands`, one under another, add to a page's load. */
export const bandsLoad = (bands: readonly FlowBand[]): TypeLoad[number][number] => ({
  stack: bands
    .filter((band) => band.items.length > 0)
    .flatMap(({ width, columns, title, items }, i) => [
      ...(i ? [{ width, items: [{ lines: [], gap: BAND_GAP_MM }] }] : []),
      // Not as a heading, which would wait for an item of its own area.
      ...(title ? [{ width, items: [{ ...title, heading: false }] }] : []),
      { width, columns, items },
    ]),
});

/**
 * The sheets `bands` take at a step, `top` millimeters of the first already used. What is left of a band is shared out
 * evenly over its columns; a band longer than its sheet fills each column and goes on. An item stays whole, and a
 * heading with the item after it.
 */
export const flowSheets = (bands: readonly FlowBand[], step: TypeStep, top = 0): FlowPart[][] => {
  const scale = scaleOf(step);
  const sheets: FlowPart[][] = [[]];
  let left = SHEET_ROOM_MM - top;
  const turn = () => {
    sheets.push([]);
    left = SHEET_ROOM_MM;
  };
  for (const [index, band] of bands.entries()) {
    const width = columnWidth(band.width, band.columns);
    const blocks = wholeBlocks(band.items, width, scale);
    let at = 0;
    let first = true;
    while (at < blocks.length) {
      const room = left - (first ? titleHeight(band, scale) : 0);
      const rest = blocks.slice(at).map((block) => block.height);
      const even = packedHeight(rest, band.columns);
      // Nothing of it fits here: the next sheet, unless this one is as good as any.
      if (even > room && rest[0]! > room && left < SHEET_ROOM_MM && !band.running) {
        turn();
        continue;
      }
      const height = even <= room ? even : Math.max(room, rest[0]!);
      const columns: FlowPart["columns"] = [];
      for (let column = 0; column < band.columns && at < blocks.length; column += 1) {
        const from = at;
        let used = 0;
        while (at < blocks.length && (at === from || fitsColumns(used + blocks[at]!.height, height))) {
          used += blocks[at]!.height;
          at += 1;
        }
        columns.push({ from: blocks[from]!.from, to: blocks[at - 1]!.to });
      }
      sheets.at(-1)!.push({ band: index, first, columns });
      left = room - height - BAND_GAP_MM;
      first = false;
      if (at < blocks.length) turn();
    }
  }
  return sheets;
};

/** Long text as its own lines, one past `most` letters in pieces: what may go over to a next column between them. */
export const textPieces = (text: string, most = 400): string[] =>
  text.split("\n").flatMap((line) => {
    const pieces: string[] = [];
    let piece = "";
    for (const word of line.split(" ")) {
      if (piece && piece.length + word.length >= most) {
        pieces.push(piece);
        piece = word;
      } else piece = piece ? `${piece} ${word}` : word;
    }
    return [...pieces, piece];
  });

/**
 * The sheets of a table whose rows are `heights` millimeters high: the first sheet has `top` used above it, each has
 * its own column headings (`head`). `footApart`: what follows, `foot` high and kept whole, has no room after the last.
 */
export const rowSheets = (
  heights: readonly number[],
  { top, head, foot }: { top: number; head: number; foot: number },
): { sheets: { from: number; to: number }[]; footApart: boolean } => {
  const sheets = [{ from: 0, to: 0 }];
  let left = SHEET_ROOM_MM - top - head;
  for (const [i, height] of heights.entries()) {
    const sheet = sheets.at(-1)!;
    if (!fitsColumns(height, left) && sheet.to > sheet.from) {
      sheets.push({ from: i, to: i + 1 });
      left = SHEET_ROOM_MM - head;
    } else sheet.to = i + 1;
    left -= height;
  }
  return { sheets, footApart: !fitsColumns(foot, left) };
};
