import type { ScanBox, ScanLine } from "@caretook/data/domain";

import { lettersApart, scanTokens } from "@caretook/data/domain";
import { errorKind } from "./barcode";
import { drawn } from "./displayPicture";

// One printed row cut out of the still a scan took as it decided, for the question about the value read from it.
// Found in the still's own reading, never by where the live view had it: the hand has moved since. A label names
// the patient too, so nothing but that row is cut, and a row that says more than was read gives no strip.

/** By a field: the row its value was read from, as a picture. In memory only. */
export type RowStrips = Partial<Record<string, Blob>>;

/** A strip is no wider than this, in pixels: a phone's screen shows no more. */
const WIDEST = 1200;
/** The room left round a row, in its own height: less than what parts it from the next. */
const ROOM = 0.2;
/** A row of the still may differ from the row as read by one letter in this many. */
const LETTERS_A_SLIP = 5;

const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The still's row that says what `row` says, a few letters off; null where none does. */
export function findRow(lines: readonly ScanLine[], row: string): (ScanLine & { box: ScanBox }) | null {
  const said = lettersOf(row);
  if (said.length < 3) return null;
  const most = Math.floor(said.length / LETTERS_A_SLIP);
  let best: { line: ScanLine & { box: ScanBox }; apart: number } | null = null;
  for (const line of lines) {
    const { box } = line;
    if (!box) continue;
    const apart = lettersApart(said, lettersOf(line.text), most);
    if (apart <= most && (!best || apart < best.apart)) best = { line: { ...line, box }, apart };
  }
  return best?.line ?? null;
}

type Placed = { box: ScanBox; tilt?: number };
const middle = ({ box }: Placed) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
/** Where a point stands once the picture is turned back by `tilt`: how far along a row, and how far down. */
const turned = ({ x, y }: { x: number; y: number }, tilt: number) => ({
  along: x * Math.cos(tilt) + y * Math.sin(tilt),
  down: y * Math.cos(tilt) - x * Math.sin(tilt),
});

/** A word this long may be a letter off; a shorter one, or a number, is another word then. */
const LONG_WORD = 5;
/** The pieces found say at least this much of the row's letters. */
const MOST = 0.6;
/** How far apart, in a piece's own height, two pieces of one row may stand once the lean is allowed for. */
const LEVEL = 0.5;
/** A line this many times as wide as it is high tells its lean well; the page leans there as the nearest of them do. */
const TELLS_LEAN = 4;
const NEAREST = 9;

/** The words of `left` that these are, each once, with how many letters they say; null where one is not among them. */
const takeWords = (words: readonly string[], left: readonly string[]) => {
  const rest = [...left];
  let letters = 0;
  for (const word of words) {
    let at = rest.indexOf(word);
    let apart = 0;
    if (at < 0 && word.length >= LONG_WORD && !/\p{N}/u.test(word)) {
      at = rest.findIndex((one) => !/\p{N}/u.test(one) && lettersApart(word, one, 1) <= 1);
      apart = 1;
    }
    if (at < 0) return null;
    rest.splice(at, 1);
    letters += word.length - apart;
  }
  return { rest, letters };
};

/**
 * Where a page's row stands in its photo, as one box over the pieces side by side that together say it: a table's
 * row is often read as several. Every word of a piece is the row's own, a letter off at most, so a neighbour's
 * piece is never in it, and the pieces are level with one another by the page's lean there. Null where the pieces
 * say too little of the row, or where two places say it equally well: a wrong strip is worse than none.
 */
export function findPieces(lines: readonly ScanLine[], row: string): { box: ScanBox; tilt: number } | null {
  const said = scanTokens(row);
  const all = said.join("").length;
  if (all < 3) return null;
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const telling = placed.filter(({ box }) => box.width >= box.height * TELLS_LEAN);
  const leanAt = (seed: Placed) => {
    const far = (one: Placed) => Math.abs(middle(one).y - middle(seed).y);
    const near = [...telling].sort((a, b) => far(a) - far(b)).slice(0, NEAREST);
    const tilts = (near.length ? near : [seed]).map(({ tilt = 0 }) => tilt).sort((a, b) => a - b);
    return tilts[Math.floor(tilts.length / 2)]!;
  };
  const pieces = placed.flatMap((line) => {
    const words = scanTokens(line.text);
    return words.length && takeWords(words, said) ? [{ line, words }] : [];
  });
  const groups = pieces.map((seed) => {
    const tilt = leanAt(seed.line);
    const at = turned(middle(seed.line), tilt);
    const level = pieces
      .map((piece) => ({ ...piece, at: turned(middle(piece.line), tilt) }))
      .filter(
        (one) =>
          Math.abs(one.at.down - at.down) < LEVEL * Math.min(one.line.box.height, seed.line.box.height),
      )
      // The nearest first: of two columns' same unit, the row's own is taken.
      .sort((a, b) => Math.abs(a.at.along - at.along) - Math.abs(b.at.along - at.along));
    let left: readonly string[] = said;
    let letters = 0;
    const taken: typeof level = [];
    for (const one of level) {
      const took = takeWords(one.words, left);
      if (!took) continue;
      left = took.rest;
      letters += took.letters;
      taken.push(one);
    }
    const from = Math.min(...taken.map((one) => one.at.along - one.line.box.width / 2));
    const to = Math.max(...taken.map((one) => one.at.along + one.line.box.width / 2));
    const top = Math.min(...taken.map((one) => one.at.down - one.line.box.height / 2));
    const foot = Math.max(...taken.map((one) => one.at.down + one.line.box.height / 2));
    return { letters, taken: new Set(taken.map(({ line }) => line)), tilt, from, to, top, foot };
  });
  const [best, ...others] = groups
    .filter(({ letters }) => letters >= all * MOST)
    .sort((a, b) => b.letters - a.letters || a.to - a.from - (b.to - b.from));
  if (!best) return null;
  const elsewhere = others.some(
    ({ letters, taken }) => letters === best.letters && [...taken].every((line) => !best.taken.has(line)),
  );
  if (elsewhere) return null;
  const { tilt, from, to, top, foot } = best;
  const [width, height] = [to - from, foot - top];
  // The middle, turned back to where it lies in the picture.
  const { along: x, down: y } = turned({ x: (from + to) / 2, y: (top + foot) / 2 }, -tilt);
  return { box: { x: x - width / 2, y: y - height / 2, width, height }, tilt };
}

/** An entry's lines stand under one another: farther apart than this, in a line's height, they are no one cut. */
const LINES_APART = 2.5;

/**
 * Where the printed words of a question stand in the photo: a row (`findPieces`), or two under one another, cut as
 * one. Null where one of them isn't found, or they stand apart: a strip that shows half says less than the words.
 */
export function findPrinted(lines: readonly ScanLine[], printed: string) {
  const rows = printed.split("\n").filter((row) => row.trim());
  const found = rows.map((row) => findPieces(lines, row));
  const [first, ...more] = found;
  if (!first || !more.every((one) => one !== null)) return null;
  const { tilt } = first;
  const sides = [first, ...more].map((one) => {
    const { along, down } = turned(middle(one), tilt);
    const { width, height } = one.box;
    return {
      from: along - width / 2,
      to: along + width / 2,
      top: down - height / 2,
      foot: down + height / 2,
    };
  });
  const [from, to] = [Math.min(...sides.map((one) => one.from)), Math.max(...sides.map((one) => one.to))];
  const [top, foot] = [Math.min(...sides.map((one) => one.top)), Math.max(...sides.map((one) => one.foot))];
  const heights = sides.reduce((sum, one) => sum + one.foot - one.top, 0);
  if (foot - top > heights + LINES_APART * first.box.height * more.length) return null;
  const { along: x, down: y } = turned({ x: (from + to) / 2, y: (top + foot) / 2 }, -tilt);
  const [width, height] = [to - from, foot - top];
  return { box: { x: x - width / 2, y: y - height / 2, width, height }, tilt };
}

/** Where a row is cut: its middle in the picture, its lean, and the cut's own size in the picture's pixels. */
export const cutOf = ({ box, tilt = 0 }: { box: ScanBox; tilt?: number }) => {
  const room = box.height * ROOM;
  const [width, height] = [box.width + 2 * room, box.height + 2 * room];
  const scale = Math.min(1, WIDEST / width);
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    tilt,
    scale,
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/**
 * The rows these fields were read from, each cut out of the picture and turned level. `rows`: by field, the
 * printed rows as they were read; the first that the picture shows is the one. A field whose row isn't in it has
 * none, and nothing here throws: the words are shown then. `read`: the phone's reading of this very picture, its
 * rows placed in the picture's own pixels as it stands upright, and not turned level. `find`: `findPrinted` for a
 * page's rows.
 */
export async function cutRows(
  picture: Blob,
  rows: Partial<Record<string, readonly string[]>>,
  read: (picture: Blob) => Promise<readonly ScanLine[] | null>,
  find: (lines: readonly ScanLine[], row: string) => { box: ScanBox; tilt?: number } | null = findRow,
): Promise<RowStrips> {
  const strips: RowStrips = {};
  try {
    const lines = await read(picture);
    if (!lines?.length) return strips;
    const image = await createImageBitmap(picture, { imageOrientation: "from-image" });
    try {
      for (const [field, printed = []] of Object.entries(rows)) {
        const line = printed.map((row) => find(lines, row)).find((one) => one !== null);
        if (!line) continue;
        const cut = cutOf(line);
        strips[field] = drawn(cut, (context) => {
          context.translate(cut.width / 2, cut.height / 2);
          context.scale(cut.scale, cut.scale);
          context.rotate(-cut.tilt);
          context.drawImage(image, -cut.x, -cut.y);
        });
      }
    } finally {
      image.close();
    }
  } catch (error) {
    console.warn("A row wasn't cut out of its picture", errorKind(error));
  }
  return strips;
}
