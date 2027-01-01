import { wholeParts } from "./wholeText";

// How large a booklet page prints: the largest of four steps at which all of it is expected to fit on one sheet, for
// eyes that need it. Worked out by counting lines from the data, before anything is printed: the sheets' layout
// exists in print alone, and an iPhone prints what the screen already has. Cautious: a page guessed too long prints a
// step smaller, never cut. Pure.

export type TypeStep = 1 | 2 | 3 | 4;

/** The steps, smallest first: what each multiplies the sheets' type (`sheetType`) by. Body 10, 12, 14 and 16 points. */
export const TYPE_STEPS: readonly { step: TypeStep; scale: number }[] = [
  { step: 1, scale: 1 },
  { step: 2, scale: 1.2 },
  { step: 3, scale: 1.4 },
  { step: 4, scale: 1.6 },
];
export const scaleOf = (step: TypeStep) => TYPE_STEPS[step - 1]!.scale;

/** A landscape sheet inside its margins and over its foot, in millimeters: the least of Letter and A4. */
export const SHEET_MM = { width: 254, height: 184.6 };
/** Between two columns. */
export const COLUMN_GAP_MM = 8;
/** Left empty at the foot, for what the count gets wrong. */
const SPARE_MM = 3;
/** What a page may fill of a sheet. */
export const SHEET_ROOM_MM = SHEET_MM.height - SPARE_MM;

export const MM_PER_POINT = 25.4 / 72;
const LINE = 1.32;
/** A letter's width to its height, over a line of plain words. */
const LETTER = 0.49;

/** Text at a size in points at the smallest step; a new line in it is one on paper. */
export type LoadLine = {
  text: string;
  size: number;
  /** In from the column's side, in millimeters at the smallest step (a list's bullets). */
  indent?: number;
};
/** What stays together: its lines, and the millimeters around them, which don't grow. `heading`: it stays with the next. */
export type LoadItem = { lines: readonly LoadLine[]; gap: number; heading?: boolean };
/** Items read down `columns` side by side in `width` millimeters; or areas one under another. */
export type LoadArea =
  { width: number; columns?: number; items: readonly LoadItem[] } | { stack: readonly LoadArea[] };
/** A page under its head: bands one over another, each of areas side by side. */
export type TypeLoad = readonly (readonly LoadArea[])[];

export const lineOf = (text: string, size = 10): LoadLine => ({ text, size });
export const itemOf = (
  lines: readonly (LoadLine | null | false | undefined | "")[],
  gap = 2.6,
): LoadItem => ({
  lines: lines.filter((line): line is LoadLine => !!line),
  gap,
});
/** A section's heading, over its rule. */
export const headingOf = (text: string): LoadItem => ({ lines: [lineOf(text, 10.5)], gap: 5, heading: true });

/** The words of a line, with what paper never parts (`wholeParts`) as one. */
const wordsOf = (text: string) => {
  const words: string[] = [""];
  for (const part of wholeParts(text)) {
    const [first = "", ...rest] = part.whole ? [part.text] : part.text.split(/\s+/);
    words[words.length - 1] += first;
    words.push(...rest);
  }
  return words.filter(Boolean);
};

/** The sheets' own typeface in semibold, its widest: each letter's width from the space to "~", in hundredths of its height. */
const WIDTHS =
  "3030367360957319323249602537254266435759626062536258252556625653786663656859567170415565558571746275646059696388676361334234573927545950595635585629255430875657595937503656517252504937253754";
/** A word's width to its letters' height by its own letters, an accented one as the plain. */
export const ownWidth = (word: string) =>
  [...word.normalize("NFD").replace(/\p{M}/gu, "")].reduce((width, letter) => {
    const at = 2 * (letter.charCodeAt(0) - 32);
    // One not in the list is no wider than a capital, or is as wide as high (Chinese, an emoji).
    return width + Number(WIDTHS.slice(at, at + 2) || (letter < "\u2e80" ? 70 : 100)) / 100;
  }, 0);

/**
 * How many lines `text` takes in `width` millimeters at `points`, its words kept whole. `widthOf` a word, to its
 * letters' height: a cautious count of its letters unless given (`ownWidth` is close, for a place with no room to lose).
 */
export const wrappedLines = (
  text: string,
  width: number,
  points: number,
  widthOf: (word: string) => number = (word) => word.length * LETTER,
): number => {
  const space = widthOf(" ");
  const room = Math.max(LETTER, width / (points * MM_PER_POINT)) + 1e-9;
  return text.split("\n").reduce((lines, part) => {
    let used = 0;
    let count = 1;
    for (const word of wordsOf(part)) {
      const own = widthOf(word);
      const with_ = used ? used + space + own : own;
      if (with_ <= room) used = with_;
      else {
        if (used) count += 1;
        // A word longer than a line breaks over as many as it needs.
        count += Math.ceil(own / room) - 1;
        used = own % room || room;
      }
    }
    return lines + count;
  }, 0);
};

export const itemHeight = ({ lines, gap }: LoadItem, width: number, scale: number) =>
  lines.reduce(
    (mm, { text, size, indent = 0 }) =>
      mm + wrappedLines(text, width - indent * scale, size * scale) * size * scale * LINE * MM_PER_POINT,
    gap,
  );

/** Each of `columns` side by side in `width` millimeters. */
export const columnWidth = (width: number, columns: number) =>
  (width - COLUMN_GAP_MM * (columns - 1)) / columns;

/** Whether `used` is no more than `height`, but for a sum's rounding. */
export const fitsColumns = (used: number, height: number) => used <= height + 1e-6;

/** What goes to a column whole: an item with the headings before it, items `from` to before `to`. */
export const wholeBlocks = (items: readonly LoadItem[], width: number, scale: number) => {
  const blocks: { from: number; to: number; height: number }[] = [];
  let from = 0;
  let height = 0;
  for (const [i, item] of items.entries()) {
    height += itemHeight(item, width, scale);
    if (item.heading && i < items.length - 1) continue;
    blocks.push({ from, to: i + 1, height });
    from = i + 1;
    height = 0;
  }
  return blocks;
};

/** The least height in which whole blocks, in their order, fit `columns`. */
export const packedHeight = (blocks: readonly number[], columns: number) => {
  const fits = (height: number) => {
    let used = 0;
    let column = 1;
    for (const block of blocks) {
      if (used && !fitsColumns(used + block, height)) {
        column += 1;
        used = 0;
      }
      used += block;
    }
    return column <= columns;
  };
  let height = Math.max(0, ...blocks, blocks.reduce((sum, block) => sum + block, 0) / columns);
  while (!fits(height)) height += 1;
  return height;
};

const areaHeight = (area: LoadArea, scale: number): number => {
  if ("stack" in area) return area.stack.reduce((mm, one) => mm + areaHeight(one, scale), 0);
  const { width, columns = 1, items } = area;
  const blocks = wholeBlocks(items, columnWidth(width, columns), scale);
  return packedHeight(
    blocks.map((block) => block.height),
    columns,
  );
};

/** How high a page's load stands at a step, its head not counted. */
export const loadHeight = (load: TypeLoad, step: TypeStep) =>
  load.reduce((mm, band) => mm + Math.max(0, ...band.map((area) => areaHeight(area, scaleOf(step)))), 0);

/** The booklet's page head (the title, whose it is) and the space under it. */
export const headHeight = (step: TypeStep) => (14 * 1.1 + 9 * 1.3) * scaleOf(step) * MM_PER_POINT + 0.8 + 4;

/**
 * The largest step at which all of `load` fits one sheet; the smallest when none does, and the page runs on.
 * `largest` is a page's own limit; `head` its head's height, when it isn't the booklet's.
 */
export const typeStep = (
  load: TypeLoad,
  { largest = 4, head = headHeight }: { largest?: TypeStep; head?: (step: TypeStep) => number } = {},
): TypeStep => {
  for (const { step } of [...TYPE_STEPS].reverse())
    if (step <= largest && head(step) + loadHeight(load, step) <= SHEET_ROOM_MM) return step;
  return 1;
};
