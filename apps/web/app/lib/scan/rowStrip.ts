import type { ScanBox, ScanLine } from "@caretook/data/domain";
import type { ScanPicture } from "./scanFound";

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

/** A printed row as its photo shows it: the pieces that together say it, from the left, and the page's lean there. */
export type PrintedRow = { pieces: readonly ScanBox[]; tilt: number };

/**
 * Where a page's row stands in its photo: the pieces side by side that together say it, for a table's row is often
 * read as several. Every word of a piece is the row's own, a letter off at most, so a neighbour's piece is never
 * among them, and they are level with one another by the page's lean there. Null where they say too little of the
 * row, or where two places say it equally well: a wrong strip is worse than none.
 */
export function findPieces(lines: readonly ScanLine[], row: string): PrintedRow | null {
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
    taken.sort((a, b) => a.at.along - b.at.along);
    const [first, last] = [taken[0]!, taken.at(-1)!];
    const span = last.at.along + last.line.box.width / 2 - (first.at.along - first.line.box.width / 2);
    return { letters, taken: taken.map(({ line }) => line), tilt, span };
  });
  const [best, ...others] = groups
    .filter(({ letters }) => letters >= all * MOST)
    .sort((a, b) => b.letters - a.letters || a.span - b.span);
  if (!best) return null;
  const elsewhere = others.some(
    ({ letters, taken }) => letters === best.letters && taken.every((line) => !best.taken.includes(line)),
  );
  return elsewhere ? null : { pieces: best.taken.map(({ box }) => box), tilt: best.tilt };
}

/** The room between two pieces of a strip, in their own height: a table's wide gaps would leave its words tiny. */
const GAP = 0.8;
/** A strip's line is at most this many times as wide as it is high: on a phone its words are still read at a glance. */
const LONGEST = 16;

type Laid = { box: ScanBox; tilt: number; x: number; y: number };

/**
 * How printed rows are laid out as one strip: each row's pieces drawn close, side by side, and on to a line more
 * where they are too many for one. Sizes are in the photo's pixels, `scale` what the strip is drawn at.
 */
export const layOut = (rows: readonly PrintedRow[]) => {
  const tall = Math.max(...rows.flatMap(({ pieces }) => pieces.map(({ height }) => height)));
  const room = tall * ROOM;
  const laid: Laid[] = [];
  let [wide, line] = [0, 0];
  for (const { pieces, tilt } of rows) {
    let at = 0;
    for (const box of pieces) {
      if (at && at + tall * GAP + box.width > tall * LONGEST) {
        at = 0;
        line++;
      }
      const from = at ? at + tall * GAP : 0;
      laid.push({ box, tilt, x: room + from, y: line * (tall + 2 * room) + room + (tall - box.height) / 2 });
      at = from + box.width;
      wide = Math.max(wide, at);
    }
    line++;
  }
  const [width, height] = [wide + 2 * room, line * (tall + 2 * room)];
  return { laid, room, width, height, scale: Math.min(1, WIDEST / width) };
};

/**
 * The printed words of a page's questions, each cut out of the photo they were read from. `wanted`: by question, its
 * printed row or rows. One whose rows aren't all found has none, and nothing here throws: the words stand then.
 */
export async function cutPrinted(
  { photo, lines }: ScanPicture,
  wanted: Partial<Record<string, string>>,
): Promise<RowStrips> {
  const strips: RowStrips = {};
  try {
    const found = Object.entries(wanted).flatMap(([name, printed = ""]) => {
      const rows = printed.split("\n").filter((row) => row.trim());
      const at = rows.flatMap((row) => findPieces(lines, row) ?? []);
      return rows.length && at.length === rows.length ? [{ name, rows: at }] : [];
    });
    if (!found.length) return strips;
    const image = await createImageBitmap(photo, { imageOrientation: "from-image" });
    try {
      for (const { name, rows } of found) {
        const { laid, room, width, height, scale } = layOut(rows);
        const size = {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        };
        strips[name] = drawn(size, (context) => {
          context.scale(scale, scale);
          // The page's own paper behind the pieces: a spot right beside the first one.
          const { x, y } = laid[0]!.box;
          const spot = (at: number, most: number) => Math.min(Math.max(0, at - room / 2), most - 2);
          context.drawImage(image, spot(x, image.width), spot(y, image.height), 2, 2, 0, 0, width, height);
          for (const { box, tilt, x: left, y: top } of laid) {
            context.save();
            context.beginPath();
            context.rect(left - room, top - room, box.width + 2 * room, box.height + 2 * room);
            context.clip();
            context.translate(left + box.width / 2, top + box.height / 2);
            context.rotate(-tilt);
            context.drawImage(image, -(box.x + box.width / 2), -(box.y + box.height / 2));
            context.restore();
          }
        });
      }
    } finally {
      image.close();
    }
  } catch (error) {
    console.warn("A page's rows weren't cut out of its photo", errorKind(error));
  }
  return strips;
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
 * rows placed in the picture's own pixels as it stands upright, and not turned level.
 */
export async function cutRows(
  picture: Blob,
  rows: Partial<Record<string, readonly string[]>>,
  read: (picture: Blob) => Promise<readonly ScanLine[] | null>,
): Promise<RowStrips> {
  const strips: RowStrips = {};
  try {
    const lines = await read(picture);
    if (!lines?.length) return strips;
    const image = await createImageBitmap(picture, { imageOrientation: "from-image" });
    try {
      for (const [field, printed = []] of Object.entries(rows)) {
        const line = printed.map((row) => findRow(lines, row)).find((one) => one !== null);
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
