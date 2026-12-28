import type { ScanBox, ScanLine } from "@caretook/data/domain";
import type { ScanPicture } from "./scanFound";

import { lettersApart, scanTokens } from "@caretook/data/domain";
import { fitWithin, PHOTO_MAX_SIDE } from "~/lib/documents/documentFile";
import { errorKind } from "./errorKind";
import { drawn } from "./displayPicture";
import { lettersOf } from "./rowAsks";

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

type Laid = { box: Piece; tilt: number; x: number; y: number };

/**
 * How printed rows are laid out as one strip: each row's pieces drawn close, side by side, and on to a line more
 * where they are too many for one. Sizes are in the photo's pixels, `scale` what the strip is drawn at.
 */
export const layOut = (rows: readonly { pieces: readonly Piece[]; tilt: number }[]) => {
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

/** A piece as it is laid; `beside`: the most of the photo shown left and right of it, where it was cut from a longer one. */
type Piece = ScanBox & { beside?: readonly number[] };

/** How high a piece is drawn to look for its gaps, and how wide a gap between words is at least, in that height. */
const [LOOK, SPACE] = [32, 0.16];

/** Where a piece's words part, each gap from and to as a share of its width: columns of nothing but paper. */
export const wordGaps = (columns: readonly number[], high: number) => {
  const paper = [...columns].sort((a, b) => a - b)[Math.floor(columns.length * 0.9)] ?? 0;
  const ink = Math.min(...columns);
  const blank = columns.map((light) => light > paper - (paper - ink) * 0.25);
  const gaps: { from: number; to: number }[] = [];
  let from = -1;
  blank.forEach((is, at) => {
    if (is && from < 0) from = at;
    if (from >= 0 && (!is || at === blank.length - 1)) {
      if (at - from >= high * SPACE) gaps.push({ from: from / columns.length, to: at / columns.length });
      from = -1;
    }
  });
  return gaps;
};

type Gap = { from: number; to: number };

/**
 * Where a piece too long to be read on one line of a strip is parted: the gap between two words nearest to each
 * even part. A part with no gap near it stays with the next: no word is cut.
 */
export const partsAt = (gaps: readonly Gap[], parts: number): Gap[] =>
  Array.from({ length: parts - 1 }, (_, i) => (i + 1) / parts).flatMap((even) => {
    const off = ({ from, to }: Gap) => Math.abs((from + to) / 2 - even);
    const [near] = [...gaps].sort((a, b) => off(a) - off(b));
    return near && off(near) < 0.3 / parts ? [near] : [];
  });

/** A piece as it is, or in as many parts as its length asks for. */
const parted = (image: ImageBitmap, box: ScanBox, tilt: number): Piece[] => {
  const parts = Math.ceil(box.width / (box.height * LONGEST));
  if (parts < 2) return [box];
  const scale = LOOK / box.height;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.max(1, Math.round(box.width * scale)), LOOK];
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [box];
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(-tilt);
  context.scale(scale, scale);
  context.drawImage(image, -(box.x + box.width / 2), -(box.y + box.height / 2));
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  const columns = Array.from({ length: width }, (_, x) => {
    let darkest = 255;
    for (let y = 0; y < height; y++) {
      const at = (y * width + x) * 4;
      darkest = Math.min(darkest, (data[at]! + data[at + 1]! + data[at + 2]!) / 3);
    }
    return darkest;
  });
  const cuts = partsAt(wordGaps(columns, LOOK), parts);
  return [...cuts, null].map((after, i) => {
    const before = cuts[i - 1];
    const [from, to] = [before?.to ?? 0, after?.from ?? 1];
    const wide = (to - from) * box.width;
    // Its middle, along the row's own lean.
    const along = ((from + to) / 2 - 0.5) * box.width;
    const [x, y] = [
      box.x + box.width / 2 + along * Math.cos(tilt),
      box.y + box.height / 2 + along * Math.sin(tilt),
    ];
    // Half the gap at most is shown beside a cut: past it stands the next word's first letter.
    const half = (gap: Gap | null | undefined) => (gap ? ((gap.to - gap.from) * box.width) / 2 : Infinity);
    return {
      x: x - wide / 2,
      y: y - box.height / 2,
      width: wide,
      height: box.height,
      beside: [half(before), half(after)],
    };
  });
};

/** A printed line with its room is drawn this high at most, in a screen's own pixels: larger than the text round it. */
const LINE_HIGH = 36;

/**
 * Where a question's printed words stand in their photo, known before anything is cut. `ratio` and `wide`: the
 * strip's shape and its width on screen where there is room, so its place is kept and no answer moves when it
 * comes. `at`: the part of the photo they take, in the read picture's pixels.
 */
export type PrintedPlace = { ratio: number; wide: number; at: ScanBox };

/** The rows of some printed words as the photo shows them; null where one isn't found. */
const rowsIn = (lines: readonly ScanLine[], printed: string): PrintedRow[] | null => {
  const rows = printed.split("\n").filter((row) => row.trim());
  const at = rows.flatMap((row) => findPieces(lines, row) ?? []);
  return rows.length && at.length === rows.length ? at : null;
};

/** The place of some printed words, or null where they aren't all found. */
export function placeOf(lines: readonly ScanLine[], printed: string): PrintedPlace | null {
  const rows = rowsIn(lines, printed);
  if (!rows) return null;
  const { width, height, room } = layOut(
    rows.map(({ pieces, tilt }) => ({
      tilt,
      pieces: pieces.flatMap((box) => {
        const parts = Math.ceil(box.width / (box.height * LONGEST));
        return Array.from({ length: parts }, () => ({ ...box, width: box.width / parts }));
      }),
    })),
  );
  const boxes = rows.flatMap(({ pieces }) => pieces);
  const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  const at = {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
  // `room` is a fifth of the tallest piece, twice round it: seven of them are a line.
  return { ratio: width / height, wide: Math.round((width * LINE_HIGH) / (7 * room)), at };
}

/** How many of a photo's own pixels one of the read picture's is: that one was drawn from it, at most 2,000 px. */
export const readScale = ({ width, height }: { width: number; height: number }) =>
  width / fitWithin(width, height, PHOTO_MAX_SIDE).width;

/** The photo as taken, decoded; the copy it was read from where the page can't read that one (a HEIC on Android). */
const largest = async ({ photo, original }: ScanPicture) => {
  const open = (blob: Blob) => createImageBitmap(blob, { imageOrientation: "from-image" });
  if (original)
    try {
      return { image: await open(original), from: original };
    } catch (error) {
      console.warn("A photo as taken wasn't opened; its rows are cut from the copy", errorKind(error));
    }
  return { image: await open(photo), from: photo };
};

/**
 * The printed words of a page's questions, each cut out of the photo they were read from. `wanted`: by question, its
 * printed row or rows. One whose rows aren't all found has none, and nothing here throws: the words stand then. Cut from
 * the photo as taken, decoded once for all of them and let go at once, as its reading did. `from`: the photo used.
 */
export async function cutPrinted(
  picture: ScanPicture,
  wanted: Partial<Record<string, string>>,
): Promise<{ strips: RowStrips; from: Blob }> {
  const strips: RowStrips = {};
  let from = picture.photo;
  try {
    const found = Object.entries(wanted).flatMap(([name, printed = ""]) => {
      const rows = rowsIn(picture.lines, printed);
      return rows ? [{ name, rows }] : [];
    });
    if (!found.length) return { strips, from };
    const opened = await largest(picture);
    const { image } = opened;
    from = opened.from;
    try {
      const larger = readScale(image);
      const inImage = ({ x, y, width, height }: ScanBox): ScanBox => ({
        x: x * larger,
        y: y * larger,
        width: width * larger,
        height: height * larger,
      });
      for (const { name, rows } of found) {
        const { laid, room, width, height, scale } = layOut(
          rows.map(({ pieces, tilt }) => ({
            tilt,
            pieces: pieces.flatMap((box) => parted(image, inImage(box), tilt)),
          })),
        );
        const size = {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        };
        strips[name] = drawn(size, (context) => {
          context.imageSmoothingQuality = "high";
          context.scale(scale, scale);
          // The page's own paper behind the pieces: a spot right beside the first one.
          const { x, y } = laid[0]!.box;
          const spot = (at: number, most: number) => Math.min(Math.max(0, at - room / 2), most - 2);
          context.drawImage(image, spot(x, image.width), spot(y, image.height), 2, 2, 0, 0, width, height);
          for (const { box, tilt, x: left, y: top } of laid) {
            context.save();
            context.beginPath();
            const [before, after] = [0, 1].map((side) => Math.min(room, box.beside?.[side] ?? room)) as [
              number,
              number,
            ];
            context.rect(left - before, top - room, box.width + before + after, box.height + 2 * room);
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
  return { strips, from };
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
