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
  /** The heading item an item stands under, said again where a next sheet opens between the two. */
  under?: (item: number) => number | undefined;
  /** It is part of the band before it (a list under its own heading in the same section) and goes where that goes. */
  joins?: boolean;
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
      if (even > room && rest[0]! > room && left < fresh) {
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
 * with an empty column: what is left of them follows across the next, the bands already begun before those not, each
 * in their order, after the foot, which then opens it. `spill`: what is left of the other sides takes the room under the last one first. A part's `band` counts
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
  // What goes on stands before what only starts there, or it would read as part of that.
  const begun = (index: number): boolean =>
    first.flat().some((part) => part.band === index) || (!!bands[index]?.joins && begun(index - 1));
  const goesOn = rest.map(({ index }) => begun(index));
  rest = [...rest.filter((_, i) => goesOn[i]), ...rest.filter((_, i) => !goesOn[i])];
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

/** A piece of a long text; `opens`: it starts one of the text's own lines, not the rest of the piece before. */
export type TextPiece = { text: string; opens: boolean };
/** Long text as its own lines, one past `most` letters in pieces: what may go over to a next column between them. */
export const textPieces = (text: string, most = 400): TextPiece[] =>
  text.split("\n").flatMap((line) => {
    const pieces: string[] = [];
    let piece = "";
    for (const word of line.split(" ")) {
      if (piece && piece.length + word.length >= most) {
        pieces.push(piece);
        piece = word;
      } else piece = piece ? `${piece} ${word}` : word;
    }
    return [...pieces, piece].map((one, i) => ({ text: one, opens: i === 0 }));
  });
/** Pieces standing together, with the line breaks the text had and no others. */
export const joinPieces = (pieces: readonly TextPiece[]) =>
  pieces.map(({ text, opens }, i) => (i === 0 ? "" : opens ? "\n" : " ") + text).join("");
