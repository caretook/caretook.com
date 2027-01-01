import type { LoadItem, TypeLoad, TypeStep } from "./typeStep";

import {
  columnWidth,
  fitsColumns,
  itemHeight,
  itemOf,
  lineOf,
  packedHeight,
  scaleOf,
  SHEET_MM,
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
  /** The heading item an item stands under, said again where a next sheet opens between the two. */
  under?: (item: number) => number | undefined;
  /** The first item to place: those before it stand elsewhere. */
  start?: number;
};
/**
 * One sheet's part of a band: each column's items, `from` to before `to`, in `across` columns. `first`: it opens the
 * band, with its title; else the title is said again, and so is the heading item `again` over its first column.
 */
export type FlowPart = {
  band: number;
  first: boolean;
  across: number;
  again?: number;
  columns: { from: number; to: number }[];
};
/** One sheet: its bands side by side, then what stands across it. */
export type FlowSheet = { sides: FlowPart[][]; across: FlowPart[] };

/** Between two bands. */
export const BAND_GAP_MM = 3;

/** A heading said again is longer: room for ", continued" in any language. */
const goingOn = (item: LoadItem): LoadItem => ({
  ...item,
  lines: item.lines.map((line) => ({ ...line, text: `${line.text} ${"-".repeat(14)}` })),
});

const titleHeight = ({ title, width }: FlowBand, scale: number, first: boolean) =>
  title ? itemHeight(first ? title : goingOn(title), width, scale) : 0;

/** What the line over a next sheet takes: the page's title, that it goes on, and whose it is. */
export const againHeight = (text: string, step: TypeStep) =>
  itemHeight(itemOf([lineOf(text, 10.5)], 2), SHEET_MM.width, scaleOf(step));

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

/** `flowSheets`, and the millimeters left on the last sheet. */
const flowed = (bands: readonly FlowBand[], step: TypeStep, top: number, again: number) => {
  const scale = scaleOf(step);
  const sheets: FlowPart[][] = [[]];
  let left = SHEET_ROOM_MM - top;
  const fresh = SHEET_ROOM_MM - again;
  const turn = () => {
    sheets.push([]);
    left = fresh;
  };
  for (const [index, band] of bands.entries()) {
    const { start = 0 } = band;
    const width = columnWidth(band.width, band.columns);
    const blocks = wholeBlocks(band.items.slice(start), width, scale).map(({ from, to, height }) => ({
      from: from + start,
      to: to + start,
      height,
    }));
    let at = 0;
    let first = !start;
    while (at < blocks.length) {
      const room = left - titleHeight(band, scale, first);
      const heading = first ? undefined : band.under?.(blocks[at]!.from);
      const over = heading === undefined ? 0 : itemHeight(goingOn(band.items[heading]!), width, scale);
      const rest = blocks.slice(at).map((block, i) => block.height + (i ? 0 : over));
      const even = packedHeight(rest, band.columns);
      // Nothing of it fits here: the next sheet, unless this one is as good as any.
      if (even > room && rest[0]! > room && left < fresh && !band.running) {
        turn();
        continue;
      }
      // What goes on fills its first column first, when nothing is to stand under it.
      const fills = !first && index === bands.length - 1;
      const height = even <= room && !fills ? even : Math.max(room, rest[0]!);
      let tallest = 0;
      const columns: FlowPart["columns"] = [];
      for (let column = 0; column < band.columns && at < blocks.length; column += 1) {
        const from = at;
        let used = column ? 0 : over;
        while (at < blocks.length && (at === from || fitsColumns(used + blocks[at]!.height, height))) {
          used += blocks[at]!.height;
          at += 1;
        }
        tallest = Math.max(tallest, used);
        columns.push({ from: blocks[from]!.from, to: blocks[at - 1]!.to });
      }
      sheets.at(-1)!.push({ band: index, first, across: band.columns, again: heading, columns });
      left = room - tallest - BAND_GAP_MM;
      first = false;
      if (at < blocks.length) turn();
    }
  }
  return { sheets, left };
};

/**
 * The sheets `bands` take at a step, `top` millimeters of the first already used and `again` of each next one. A band
 * is shared out evenly over its columns; one longer than its sheet fills each column and goes on. An item stays whole,
 * and a heading with the item after it.
 */
export const flowSheets = (bands: readonly FlowBand[], step: TypeStep, top = 0, again = 0): FlowPart[][] =>
  flowed(bands, step, top, again).sheets;

/** The columns what is left of a page stands in. */
const RUN_ON_COLUMNS = 3;

/**
 * A page's sheets: `sides` side by side on the first, `foot` across it under them. Sides that run over leave no sheet
 * with an empty column: what is left of them follows across the next, in their order, after the foot, which then
 * opens it. `spill`: what is left of the other sides takes the room under the last one first. A part's `band` counts
 * through all the sides, then the foot.
 */
export const pageSheets = (
  {
    sides,
    foot = [],
    spill = false,
  }: {
    sides: readonly (readonly FlowBand[])[];
    foot?: readonly FlowBand[];
    spill?: boolean;
  },
  step: TypeStep,
  top = 0,
  again = 0,
): FlowSheet[] => {
  const laid = sides.map((bands) => flowed(bands, step, top, again));
  const bands = [...sides.flat(), ...foot];
  const offsets = sides.map((_, side) => sides.slice(0, side).flat().length);
  /** `parts` with the page's count of their bands. */
  const counted = (parts: readonly FlowPart[], of: (band: number) => number) =>
    parts.map((part) => ({ ...part, band: of(part.band) }));
  const first = laid.map(({ sheets }, side) => counted(sheets[0]!, (band) => band + offsets[side]!));
  /** The bands not all on the first sheet, from their first item that isn't. */
  const leftOver = () =>
    bands.slice(0, bands.length - foot.length).flatMap((band, index) => {
      const ends = first
        .flat()
        .filter((part) => part.band === index)
        .flatMap((part) => part.columns.map(({ to }) => to));
      const start = Math.max(0, ...ends);
      return start < band.items.length ? [{ index, band: { ...band, start } }] : [];
    });
  let rest = leftOver();
  const last = sides.at(-1)?.[0];
  if (rest.length && spill && last && laid.at(-1)!.sheets.length === 1) {
    const width = columnWidth(last.width, last.columns);
    const under = rest.map(({ band }) => ({ ...band, width, columns: 1 }));
    const used = SHEET_ROOM_MM - laid.at(-1)!.left;
    first.at(-1)!.push(...counted(flowSheets(under, step, used, again)[0]!, (i) => rest[i]!.index));
    rest = leftOver();
  }
  const across = [
    ...foot.map((band, i) => ({ index: bands.length - foot.length + i, band })),
    ...rest.map(({ index, band }) => ({
      index,
      band: { ...band, width: SHEET_MM.width, columns: RUN_ON_COLUMNS },
    })),
  ];
  const used = rest.length
    ? SHEET_ROOM_MM
    : SHEET_ROOM_MM - Math.min(SHEET_ROOM_MM - top, ...laid.map(({ left }) => left));
  const next = flowSheets(
    across.map(({ band }) => band),
    step,
    used,
    again,
  ).map((parts) => counted(parts, (i) => across[i]!.index));
  return next.map((parts, n) => (n ? { sides: [], across: parts } : { sides: first, across: parts }));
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
 * its own column headings (`head`), a next one under its `again` millimeters. `footApart`: what follows, `foot` high and kept whole, has no room after the last.
 */
export const rowSheets = (
  heights: readonly number[],
  { top, head, foot, again = 0 }: { top: number; head: number; foot: number; again?: number },
): { sheets: { from: number; to: number }[]; footApart: boolean } => {
  const sheets = [{ from: 0, to: 0 }];
  let left = SHEET_ROOM_MM - top - head;
  for (const [i, height] of heights.entries()) {
    const sheet = sheets.at(-1)!;
    if (!fitsColumns(height, left) && sheet.to > sheet.from) {
      sheets.push({ from: i, to: i + 1 });
      left = SHEET_ROOM_MM - again - head;
    } else sheet.to = i + 1;
    left -= height;
  }
  return { sheets, footApart: !fitsColumns(foot, left) };
};
