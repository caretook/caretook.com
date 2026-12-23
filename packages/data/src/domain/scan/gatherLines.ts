import type { ScanBox, ScanLine } from "./scanText";

import { DIRECTIONS_WORDS } from "./directionsWords";
import { isNumber, isUnit, scanTokens } from "./scanText";

// Joins what a live reader sees over time into one label's lines, for a bottle
// being turned and a sheet held still alike: each item keeps the text it showed
// longest, a line that comes back under a new id is one line, and the pieces of a
// row are joined where they overlap. Pure: the caller passes the time.

/** A line a live reader sees now. */
export type SeenLine = ScanLine & { id: string; box: ScanBox };

type Track = {
  /** Each text it has shown, and for how many milliseconds. */
  held: Record<string, number>;
  /** Its middle, in the first moment's coordinates (the hand's drift taken off). */
  x: number;
  y: number;
  width: number;
  height: number;
  beside: Beside;
};

/** The ids seen at the same moment as this one, each with what this one said then: two lines, not one seen twice. */
type Beside = ReadonlyMap<string, ReadonlySet<string>>;

export type Gathered = {
  tracks: Readonly<Record<string, Track>>;
  /** What is in view, credited with the time until the next call. */
  now: Readonly<Record<string, string>>;
  at: number;
  drift: number;
};

export const NOTHING_GATHERED: Gathered = { tracks: {}, now: {}, at: 0, drift: 0 };

/** A text shown for less is a flicker. */
const STEADY_MS = 200;
/** Two pieces of a row must share this many letters and digits. */
const OVERLAP = 4;

const middle = (box: ScanBox) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

const joinBeside = (a: Beside, b: Beside): Beside => {
  const both = new Map(a);
  for (const [id, said] of b) both.set(id, new Set([...(both.get(id) ?? []), ...said]));
  return both;
};

/** How far down the picture has moved since the first moment, or undefined with no lines to tell by. */
function driftOf(tracks: Gathered["tracks"], lines: readonly SeenLine[]): number | undefined {
  const placed = Object.values(tracks);
  if (!lines.length || !placed.length) return undefined;
  const moved = (of: (line: SeenLine) => Track | undefined) =>
    median(
      lines.flatMap((line) => {
        const track = of(line);
        return track ? [middle(line.box).y - track.y] : [];
      }),
    );
  const byId = moved((line) => tracks[line.id]);
  if (byId !== undefined) return byId;
  // A new view: by the words it shares with what was seen, else it is another side, and goes below.
  const byText = moved((line) =>
    placed.find(({ held }) => Object.keys(held).some((said) => alike(said, line.text))),
  );
  if (byText !== undefined) return byText;
  const top = Math.min(...lines.map((line) => line.box.y));
  return top - Math.max(...placed.map((track) => track.y + track.height));
}

/** Whether two texts can be one row's: one holds the other, or they overlap. */
const alike = (a: string, b: string) => {
  const [x, y] = [fold(a), fold(b)];
  if (Math.min(x.length, y.length) < OVERLAP) return x === y;
  return x.includes(y) || y.includes(x) || joinPieces(a, b) !== null || joinPieces(b, a) !== null;
};

/** The state after seeing `lines` at `at` (milliseconds). */
export function gatherLines(state: Gathered, lines: readonly SeenLine[], at: number): Gathered {
  const tracks = { ...state.tracks };
  const spent = Math.max(0, at - state.at);
  for (const [id, text] of Object.entries(state.now)) {
    const track = tracks[id]!;
    tracks[id] = { ...track, held: { ...track.held, [text]: (track.held[text] ?? 0) + spent } };
  }
  const ids = new Set(lines.map((line) => line.id));
  // A flicker that has gone says nothing, and would pile up over a long scan.
  for (const [id, track] of Object.entries(tracks))
    if (!ids.has(id) && !ownTexts(track.held).length) delete tracks[id];
  const drift = driftOf(tracks, lines) ?? state.drift;
  for (const { id, text, box } of lines) {
    const { x, y } = middle(box);
    const place = { x, y: y - drift, width: box.width, height: box.height };
    const known = tracks[id];
    // A row seen in part, then whole, stands where it was whole.
    const grew = !known || Object.keys(known.held).every((said) => said.length < text.length);
    const track: Track = { held: {}, beside: new Map(), ...place, ...known, ...(grew && place) };
    const others = [...ids].filter((other) => other !== id && !track.beside.get(other)?.has(text));
    tracks[id] = {
      ...track,
      held: { ...track.held, [text]: track.held[text] ?? 0 },
      beside: others.length
        ? joinBeside(track.beside, new Map(others.map((other) => [other, new Set([text])])))
        : track.beside,
    };
  }
  return { tracks, now: Object.fromEntries(lines.map((l) => [l.id, l.text])), at, drift };
}

const fold = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** `text` from its `from`th letter or digit on, its own spacing and marks kept. */
const afterLetters = (text: string, from: number) => {
  let seen = 0;
  for (let i = 0; i < text.length; i++) if (fold(text[i]!) && seen++ === from) return text.slice(i);
  return "";
};
/** The `n` letters and digits of `text` from its `from`th on; from its start, with a mark before them (".5"). */
const lettersOf = (text: string, from: number, n: number) => {
  const rest = from ? afterLetters(text, from) : text;
  return rest.slice(0, rest.length - afterLetters(rest, n).length);
};

/** A word that is a value: a number, a unit, or a plain word of directions ("ONCE", "TWICE"). */
const isMeant = (word: string) => isNumber(word) || isUnit(word) || DIRECTIONS_WORDS.has(word);
/** The words of `a` that `b` lacks, each as often as it does. */
const lacking = (a: readonly string[], b: readonly string[]) => {
  const left = [...b];
  return a.filter((word) => {
    const at = left.indexOf(word);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
};
/** Whether two readings of the same print say two values, not one misread: "2.5" and "25", "MG" and "MCG". */
const saysOther = (a: string, b: string) => {
  const [x, y] = [scanTokens(a), scanTokens(b)];
  return lacking(x, y).some(isMeant) && lacking(y, x).some(isMeant);
};

/** Whether `whole` holds all of `part`, the marks in its numbers too. */
const holds = (whole: string, part: string) => {
  const [x, y] = [fold(whole), fold(part)];
  for (let at = x.indexOf(y); at >= 0; at = x.indexOf(y, at + 1))
    if (!saysOther(lettersOf(whole, at, y.length), at ? afterLetters(part, 0) : part)) return true;
  return false;
};
const holdsLetters = (a: string, b: string) => fold(a).includes(fold(b)) || fold(b).includes(fold(a));

/** Whether two texts are one line, misread by a letter or two. */
const isSlip = (a: string, b: string) => {
  const [x, y] = [fold(a), fold(b)];
  const slips = Math.floor(Math.max(x.length, y.length) / 8);
  return slips > 0 && lettersApart(x, y, slips) <= slips;
};

/** Whether the `n` letters both share at the seam are whole words of each: "HCL" + "HCL 50 MG". */
const wholeWords = (left: string, right: string, n: number) =>
  wordCounts(left.split(" ").reverse()).includes(n) && wordCounts(right.split(" ")).includes(n);
/** The letters in the first word, the first two, and so on. */
const wordCounts = (words: readonly string[]) => {
  let sum = 0;
  return words.map((word) => (sum += fold(word).length));
};

/** `left` and `right` as one text, when `right` starts with how `left` ends; null when it doesn't. */
const joinPieces = (left: string, right: string, sameRow = false): string | null => {
  const [a, b] = [fold(left), fold(right)];
  for (let n = Math.min(a.length, b.length); n >= 1; n--) {
    if (!a.endsWith(b.slice(0, n)) || (n < OVERLAP && !(sameRow && wholeWords(left, right, n)))) continue;
    // What both say must be the same: "2.5 MG" isn't what "25 MG TABLET" starts with.
    if (saysOther(afterLetters(left, a.length - n), lettersOf(right, 0, n))) return null;
    const rest = afterLetters(right, n);
    if (!rest) return left;
    // What the right piece has at the seam stays, a space or a mark: "2" + "2.5 MG" is no 25.
    const seam = /[^\p{L}\p{N}]*$/u;
    const closed =
      /\)\s*$/.test(left) && !right.slice(0, right.length - rest.length).includes(")") ? ")" : "";
    return left.replace(seam, "") + closed + seam.exec(right.slice(0, right.length - rest.length))![0] + rest;
  }
  return null;
};

/** How many single letters apart two texts are, up to `limit` (one more means further). */
export const lettersApart = (a: string, b: string, limit: number): number => {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      least = Math.min(least, next[j]!);
    }
    if (least > limit) return limit + 1;
    row = next;
  }
  return row[b.length]!;
};

type Line = {
  ids: string[];
  beside: Beside;
  text: string;
  held: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

const sameRow = (a: Line, b: Line) => Math.abs(a.y - b.y) < 0.7 * Math.max(a.height, b.height);
const seenTogether = (a: Line, b: Line) => a.ids.some((id) => b.beside.has(id));
const samePlace = (piece: Line, whole: Line) =>
  sameRow(piece, whole) &&
  Math.min(piece.x + piece.width / 2, whole.x + whole.width / 2) -
    Math.max(piece.x - piece.width / 2, whole.x - whole.width / 2) >
    piece.width / 2;
/**
 * `piece` stood beside `whole` only while `whole` didn't say it yet: the end of a row, seen apart before the row
 * was seen whole. Said by both at once, it is printed twice, unless both stand in one place.
 */
const isPieceOf = (piece: Line, whole: Line) =>
  samePlace(piece, whole) ||
  !piece.ids.some((id) =>
    [...(whole.beside.get(id) ?? [])].some((said) => fold(said).includes(fold(piece.text))),
  );

/** Two readings as one line's text, or null when they are two lines, or say two values. */
const merge = (a: Line, b: Line): string | null => {
  const [x, y] = [fold(a.text), fold(b.text)];
  if (seenTogether(a, b)) {
    if ((y.length >= OVERLAP || samePlace(b, a)) && holds(a.text, b.text) && isPieceOf(b, a)) return a.text;
    if ((x.length >= OVERLAP || samePlace(a, b)) && holds(b.text, a.text) && isPieceOf(a, b)) return b.text;
    return null;
  }
  const longerHeld = a.held >= b.held ? a.text : b.text;
  if (x === y) return saysOther(a.text, b.text) ? null : longerHeld;
  const row = sameRow(a, b);
  if (Math.min(x.length, y.length) >= OVERLAP || row) {
    if (holds(a.text, b.text)) return a.text;
    if (holds(b.text, a.text)) return b.text;
  }
  if (!row || holdsLetters(a.text, b.text)) return null;
  // The same line misread by a letter or two: the reading that lasted wins, but not over another value.
  if (isSlip(a.text, b.text)) return saysOther(a.text, b.text) ? null : longerHeld;
  return joinPieces(a.text, b.text, true) ?? joinPieces(b.text, a.text, true);
};

type Said = { text: string; held: number };
/**
 * What an item said: the text it showed longest, grown by the steady others that overlap it, then each steady
 * text that says something else. Those stand on the same place, so the rules can tell neither.
 */
const ownTexts = (held: Track["held"]): Said[] => {
  const all = Object.entries(held);
  const wordMs = new Map<string, number>();
  for (const [text, ms] of all)
    for (const word of new Set(text.split(" "))) wordMs.set(word, (wordMs.get(word) ?? 0) + ms);
  const lasted = (word: string) => wordMs.get(word)! >= STEADY_MS;
  // As a row slides past, each of its texts lasts a moment, but its words stay longer: what lasted of a text counts,
  // its ends cut off by the edge dropped. A flicker in its middle drops it whole.
  const steady = all
    .map(([text, ms]): [string, number] => {
      const words = text.split(" ");
      const [from, to] = [words.findIndex(lasted), words.map(lasted).lastIndexOf(true) + 1];
      const kept = from < 0 ? [] : words.slice(from, to);
      return [kept.every(lasted) ? kept.join(" ") : "", ms];
    })
    .filter(([text]) => fold(text))
    .sort((a, b) => b[1] - a[1]);
  if (!steady.length) return [];
  let text = steady[0]![0];
  // A reader may keep one id while the row slides past: its texts are then pieces of the row.
  for (let grew = true; grew;) {
    grew = false;
    for (const [other] of steady.slice(1)) {
      if (holds(text, other)) continue;
      const joined = holds(other, text)
        ? other
        : holdsLetters(text, other)
          ? null
          : (joinPieces(text, other, true) ?? joinPieces(other, text, true));
      if (!joined) continue;
      text = joined;
      grew = true;
    }
  }
  const said: Said[] = [{ text, held: steady.reduce((sum, [, ms]) => sum + ms, 0) }];
  for (const [other, ms] of steady)
    if (
      !said.some((one) => holds(one.text, other) || (isSlip(one.text, other) && !saysOther(one.text, other)))
    )
      said.push({ text: other, held: ms });
  return said;
};

/** One pass over the lines, each joined into the first it belongs to; null when none did. */
const mergeOnce = (lines: readonly Line[]): Line[] | null => {
  const kept: Line[] = [];
  let merged = false;
  for (const line of lines) {
    let joined = false;
    for (let i = 0; i < kept.length && !joined; i++) {
      const other = kept[i]!;
      const text = merge(other, line);
      if (text === null) continue;
      const place = other.held >= line.held ? other : line;
      kept[i] = {
        ...place,
        text,
        ids: [...other.ids, ...line.ids],
        beside: joinBeside(other.beside, line.beside),
        held: other.held + line.held,
      };
      joined = merged = true;
    }
    if (!joined) kept.push(line);
  }
  return merged ? kept : null;
};

/** The label's lines so far, top to bottom, with where each sits on the label. */
export function gatheredLines(state: Gathered): ScanLine[] {
  let lines: Line[] = [];
  for (const [id, track] of Object.entries(state.tracks)) {
    const { x, y, width, height, beside } = track;
    for (const said of ownTexts(track.held)) lines.push({ ids: [id], beside, ...said, x, y, width, height });
  }
  for (let next = mergeOnce(lines); next; next = mergeOnce(lines)) lines = next;
  // Rows top to bottom, and left to right within one.
  lines.sort((a, b) => a.y - b.y);
  const rows: Line[][] = [];
  for (const line of lines) {
    const row = rows.at(-1);
    if (row && sameRow(row[0]!, line)) row.push(line);
    else rows.push([line]);
  }
  return rows.flatMap((row) =>
    row
      .sort((a, b) => a.x - b.x)
      .map(({ text, x, y, width, height }) => ({
        text,
        box: { x: x - width / 2, y: y - height / 2, width, height },
      })),
  );
}

/**
 * Each printed row as a line of its own, an even part of its item's place: an item can hold a whole label, and
 * a turned bottle then changes its text to other rows.
 */
export const rowsApart = <Placed extends ScanLine & { box: ScanBox }>(
  line: Placed,
): (ScanLine & { box: ScanBox })[] => {
  const rows = line.text.split("\n");
  const height = line.box.height / rows.length;
  return rows.flatMap((text, i) =>
    fold(text) ? [{ text, box: { ...line.box, y: line.box.y + i * height, height } }] : [],
  );
};

/** Lines given ids so far, and the next one: an id is never used twice in a scan. */
export type Numbered = { lines: readonly SeenLine[]; next: number };
export const NOTHING_NUMBERED: Numbered = { lines: [], next: 1 };

/** Whether a row can be the one that said `before` a moment ago. */
const goesOnFrom = (before: string, text: string) => {
  const [x, y] = [fold(before), fold(text)];
  const slips = Math.floor(Math.max(x.length, y.length) / 4);
  return (
    holdsLetters(before, text) ||
    lettersApart(x, y, slips) <= slips ||
    joinPieces(before, text) !== null ||
    joinPieces(text, before) !== null
  );
};

/**
 * Lines from a reader that follows nothing from one moment to the next, each with
 * the id its line had a moment ago: the nearest one with like text, else a new id.
 */
export function withIds(previous: Numbered, lines: readonly (ScanLine & { box: ScanBox })[]): Numbered {
  const pairs = lines.flatMap((line, i) =>
    previous.lines.flatMap((old) => {
      // Across, only what lies between them: a row's middle jumps as words come into view at its end.
      const between =
        Math.max(line.box.x, old.box.x) - Math.min(line.box.x + line.box.width, old.box.x + old.box.width);
      const far = Math.hypot(Math.max(0, between), middle(line.box).y - middle(old.box).y);
      return far < 1.5 * line.box.height && goesOnFrom(old.text, line.text) ? [{ i, id: old.id, far }] : [];
    }),
  );
  // The nearest pair first, or a row coming into view ("Y") would take the id of the one under it ("DAILY").
  const ids = new Map<number, string>();
  const taken = new Set<string>();
  for (const { i, id } of pairs.sort((a, b) => a.far - b.far)) {
    if (ids.has(i) || taken.has(id)) continue;
    ids.set(i, id);
    taken.add(id);
  }
  let { next } = previous;
  return { lines: lines.map((line, i) => ({ ...line, id: ids.get(i) ?? String(next++) })), next };
}
