import { STRENGTH_UNITS } from "../medications/medicationWords";

/** Where a line sits, in any units that stay the same for one capture. */
export type ScanBox = { x: number; y: number; width: number; height: number };

/**
 * One printed line as read. `id`: the reader's own, the same while it follows the line. `tilt`: how far it leans,
 * in radians, clockwise; its box is then its own width and height round its middle, not yet turned level. `page`:
 * which page of a PDF it is on, from 0. `part`: a piece of a row: its rest was seen but couldn't be joined to it,
 * or the edge of view cut it each time it was seen. `edge`: the ends the edge of view cut each time the row was seen,
 * when filling first: nothing is held back for it, and a value that stands at such an end is one to check.
 * `confidence`: how sure the reader was, 0 to 1, and `others` what
 * else it weighed: both kept for a recording to be scored by later, and read by no rule.
 */
export type ScanLine = {
  text: string;
  box?: ScanBox;
  id?: string;
  tilt?: number;
  page?: number;
  part?: true;
  edge?: "left" | "right" | "both";
  confidence?: number;
  others?: readonly ScanCandidate[];
  /** How long a live scan saw this row say this, in milliseconds: of two readings, the one seen longer stands. */
  held?: number;
};

/**
 * A reading the reader weighed after the one it gave, less sure. `item`: the reader weighs several rows as one, and
 * this one's words couldn't be dealt out over them, so it is all of them, on the first.
 */
export type ScanCandidate = { text: string; confidence: number; item?: true };

/**
 * Fill first (the user, 2026-12-23): this is a tool for entering data, and a slip is the person's to correct on the
 * form. What is read fills its field at once and is never emptied; doubt holds nothing back. The rules that left a
 * field empty when unsure (the cut ends, the parts, two readings that differ, the three like readings before a
 * tick) made the scan fill too little of a real bottle to be of use. They stay for the tests that pass `false`,
 * and to come back as a mark if one is wanted.
 */
export const FILL_FIRST: boolean = true;

/** Ends of a row the edge of view may have cut: more of the row may stand beyond them. */
export type CutEnds = { cutLeft?: true; cutRight?: true };

/** A barcode's digits (or a square code's text) and its kind, as the reader names it ("ean13"). */
export type ScanBarcode = { value: string; kind: string };

/** What any source gives (the live camera, a photo, a PDF): lines top to bottom, and barcodes. */
export type ScanText = {
  lines: readonly ScanLine[];
  barcodes: readonly ScanBarcode[];
  /** Read off a picture, where a letter may be another: not a PDF's own text, nor what a person pasted. */
  seen?: true;
};

/**
 * Words, a number apart from its letters, so "10MG" and "10 mg" are the same. A number keeps the marks in it:
 * "2.5", "1/2" and ".5" are none of 25, 12 and 5.
 */
export const scanTokens = (text: string): string[] =>
  text.toLowerCase().match(/\p{L}+|(?:(?<![\p{L}\p{N}])\.)?\p{N}+(?:[.,/-]\p{N}+)*/gu) ?? [];

/** Whether a word holds a digit: "10", "1/2". */
export const isNumber = (token: string) => /\p{N}/u.test(token);
const UNIT = new RegExp(`^(?:${STRENGTH_UNITS}|l)$`);
export const isUnit = (token: string) => UNIT.test(token);

const middleOf = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** One page's lines turned level about their own middle, top to bottom. */
function levelPage<Line extends ScanLine>(lines: readonly Line[]): Line[] {
  const tilt = middleOf(lines.flatMap(({ tilt }) => (tilt === undefined ? [] : [tilt])));
  const down = ({ box }: Line) => (box ? box.y + box.height / 2 : 0);
  const boxes = lines.flatMap(({ box }) => (box ? [box] : []));
  if (!tilt || !boxes.length) return [...lines].sort((a, b) => down(a) - down(b));
  // About the rows' middle, not the page's corner: there a wobble of a degree would move every row by a
  // sixtieth of how far it is from the corner, and the rows are followed by where they stand.
  const about = {
    x: boxes.reduce((sum, { x, width }) => sum + x + width / 2, 0) / boxes.length,
    y: boxes.reduce((sum, { y, height }) => sum + y + height / 2, 0) / boxes.length,
  };
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const turned = lines.map((line) => {
    if (!line.box) return line;
    const { width, height } = line.box;
    const [x, y] = [line.box.x + width / 2 - about.x, line.box.y + height / 2 - about.y];
    const box = {
      x: about.x + x * cos + y * sin - width / 2,
      y: about.y + y * cos - x * sin - height / 2,
      width,
      height,
    };
    return { ...line, box };
  });
  return turned.sort((a, b) => down(a) - down(b));
}

/**
 * The lines as they stand once the label is turned level, top to bottom: a hand never holds one so. Each page of
 * a PDF by its own lean (one may be a level page, the next a leaning scan), and still wholly under the page before.
 */
export function level<Line extends ScanLine>(lines: readonly Line[]): Line[] {
  const pages = new Map<number, Line[]>();
  for (const line of lines) pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), line]);
  let foot = -Infinity;
  return [...pages.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, page]) => {
      const turned = levelPage(page);
      const tops = turned.flatMap(({ box }) => (box ? [box.y] : []));
      const lower = Math.max(0, foot - Math.min(...tops));
      const placed = lower
        ? turned.map((line) => (line.box ? { ...line, box: { ...line.box, y: line.box.y + lower } } : line))
        : turned;
      foot = Math.max(foot, ...placed.flatMap(({ box }) => (box ? [box.y + box.height] : [])));
      return placed;
    });
}

/** The lines as one text, a line each. */
export const scanLinesText = (text: Pick<ScanText, "lines">) =>
  text.lines.map((line) => line.text).join("\n");

/**
 * Whether a target's rows start, or end, with this word whole (`cutEnds`). `beside`: for a row's last word, the row
 * under it, and the word comes with a hyphen that ends the row; for its first word, the row over it. A word broken
 * there, or a number over its unit, ends its row, and the row under it starts where it is printed.
 */
export type KnowsWord = (word: string, at: "start" | "end", beside?: string) => boolean;

/** How near, in a row's own heights, two rows' ends are when one edge cut both; a start may lie a word's gap in. */
const FLUSH = 1;
const FLUSH_LEFT = 1.5;
const SHARP = 0.5;

/**
 * Which rows in view at one moment the edge of view may have cut: a bottle's side, the camera's frame. Such an edge
 * cuts every row that reaches it at one place.
 *
 * - At the right, rows that end together at the far right are whole only when three of them (all, of one or two),
 *   and at least half, end with a word `knows`: a narrow label wraps its rows at one place, and a cut leaves a
 *   piece of a word, or of a number. Of those, one that ends with no such word is still cut, and so are all when
 *   three end within half a letter of each other: a label's wrapped rows end apart by more.
 * - At the left, rows start together where they are printed too: there they are whole only when three of them
 *   (all, of one or two), and at least half, start with a word `knows`.
 *
 * A row that ends before the far right, or starts after the far left, was not reached. An item of several rows has
 * no ends of its own, and says nothing.
 */
export function cutEnds<Line extends ScanLine & { box: ScanBox }>(
  lines: readonly Line[],
  knows: KnowsWord = () => false,
): (Line & CutEnds)[] {
  const rows = lines.filter((line) => !line.text.includes("\n"));
  if (!rows.length) return [...lines];
  const left = Math.min(...rows.map(({ box }) => box.x));
  const right = Math.max(...rows.map(({ box }) => box.x + box.width));
  const atLeft = new Set(rows.filter(({ box }) => box.x - left < FLUSH_LEFT * box.height));
  const atRight = new Set(rows.filter(({ box }) => right - box.x - box.width < FLUSH * box.height));
  const words = (text: string) => text.match(/[\p{L}\p{N}]+(?:[.,/-][\p{N}]+)*/gu) ?? [];
  const down = [...rows].sort((a, b) => a.box.y - b.box.y);
  const endsWhole = (line: Line) => {
    const last = (words(line.text).at(-1) ?? "") + (/\p{L}-\s*$/u.test(line.text) ? "-" : "");
    return knows(last, "end", down[down.indexOf(line) + 1]?.text);
  };
  // A row of one word that the row under it goes on from is that word's start too.
  const startsWhole = (line: Line) =>
    knows(words(line.text)[0] ?? "", "start", down[down.indexOf(line) - 1]?.text) ||
    (words(line.text).length === 1 && /\p{L}-\s*$/u.test(line.text) && endsWhole(line));
  const known = [...atLeft].filter(startsWhole).length;
  const printedThere = known >= Math.min(3, atLeft.size) && known * 2 >= atLeft.size;
  // A narrow label wraps its rows at one place too: there most of them end with a whole word.
  const whole = [...atRight].filter(endsWhole).length;
  // An edge cuts sharper than a label wraps: three rows that end within half a letter of each other are cut.
  const sharp = rows.filter(({ box }) => right - box.x - box.width < SHARP * box.height).length > 2;
  const printedTo = !sharp && whole >= Math.min(3, atRight.size) && whole * 2 >= atRight.size;
  return lines.map((line) => ({
    ...line,
    ...(atLeft.has(line) && !printedThere && { cutLeft: true as const }),
    ...(atRight.has(line) && !(printedTo && endsWhole(line)) && { cutRight: true as const }),
  }));
}

/** Which ends were cut, as a line says it (`ScanLine.edge`), or nothing for none. */
export const edgeOf = (left: boolean, right: boolean): Pick<ScanLine, "edge"> =>
  left && right ? { edge: "both" } : left ? { edge: "left" } : right ? { edge: "right" } : {};

/** A photo's lines when filling first: each says which of its ends the edge may have cut, and none is held back. */
export const withEdges = (lines: readonly ScanLine[], knows?: KnowsWord): ScanLine[] => {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const cut = new Map(
    cutEnds(placed, knows).map((line, i) => [placed[i]!.box, edgeOf(!!line.cutLeft, !!line.cutRight)]),
  );
  return lines.map((line) => (line.box ? { ...line, ...cut.get(line.box) } : line));
};

/** A photo's lines, those the edge of the picture or a bottle's side may have cut marked as parts of their rows. */
export const cutParts = (lines: readonly ScanLine[], knows?: KnowsWord): ScanLine[] => {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const cut = new Map(
    cutEnds(placed, knows).map((line, i) => [placed[i]!.box, line.cutLeft || line.cutRight]),
  );
  return lines.map((line) => (line.box && cut.get(line.box) ? { ...line, part: true as const } : line));
};

/** A piece of printed text as a pattern that matches only itself. */
export const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
