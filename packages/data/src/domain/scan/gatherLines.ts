import type { ScanBox, ScanLine } from "./scanText";

import { trimEndChars } from "../core/trimChars";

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
  /** The ids seen at the same moment as this one: two lines, never one seen twice. */
  beside: ReadonlySet<string>;
};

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
    if (!ids.has(id) && !Object.values(track.held).some((ms) => ms >= STEADY_MS)) delete tracks[id];
  // The lines already known say how far the picture has moved.
  const drift =
    median(lines.filter((l) => tracks[l.id]).map((l) => middle(l.box).y - tracks[l.id]!.y)) ?? state.drift;
  for (const { id, text, box } of lines) {
    const { x, y } = middle(box);
    const track = tracks[id] ?? {
      held: {},
      x,
      y: y - drift,
      width: box.width,
      height: box.height,
      beside: new Set<string>(),
    };
    const others = [...ids].filter((other) => other !== id && !track.beside.has(other));
    tracks[id] = {
      ...track,
      held: { ...track.held, [text]: track.held[text] ?? 0 },
      beside: others.length ? new Set([...track.beside, ...others]) : track.beside,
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

/** `left` and `right` as one text, when `right` starts with how `left` ends; null when it doesn't. */
const joinPieces = (left: string, right: string): string | null => {
  const [a, b] = [fold(left), fold(right)];
  for (let n = Math.min(a.length, b.length); n >= OVERLAP; n--) {
    if (!a.endsWith(b.slice(0, n))) continue;
    const rest = afterLetters(right, n);
    // A space the right piece has at the seam stays ("BY" + "BY MOUTH").
    const seam = right.slice(0, right.length - rest.length);
    return trimEndChars(left, " ") + (/\s$/.test(seam) ? " " : "") + rest;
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
  beside: ReadonlySet<string>;
  text: string;
  held: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

const sameRow = (a: Line, b: Line) => Math.abs(a.y - b.y) < 0.7 * Math.max(a.height, b.height);
const seenTogether = (a: Line, b: Line) => a.ids.some((id) => b.beside.has(id));

/** Two readings as one line's text, or null when they are two lines. */
const merge = (a: Line, b: Line): string | null => {
  if (seenTogether(a, b)) return null;
  const [x, y] = [fold(a.text), fold(b.text)];
  const longerHeld = a.held >= b.held ? a.text : b.text;
  if (x === y) return longerHeld;
  const row = sameRow(a, b);
  if (Math.min(x.length, y.length) >= OVERLAP || row) {
    if (x.includes(y)) return a.text;
    if (y.includes(x)) return b.text;
  }
  if (!row) return null;
  // The same line misread by a letter or two: the reading that lasted wins.
  const slips = Math.floor(Math.max(x.length, y.length) / 8);
  if (slips && lettersApart(x, y, slips) <= slips) return longerHeld;
  return joinPieces(a.text, b.text) ?? joinPieces(b.text, a.text);
};

/** An item's own text: the one it showed longest, grown by the steady others that overlap it. */
const ownText = (held: Track["held"]): { text: string; held: number } | null => {
  const steady = Object.entries(held)
    .filter(([text, ms]) => ms >= STEADY_MS && fold(text))
    .sort((a, b) => b[1] - a[1]);
  if (!steady.length) return null;
  let text = steady[0]![0];
  // A reader may keep one id while the row slides past: its texts are then pieces of the row.
  for (let grew = true; grew;) {
    grew = false;
    for (const [other] of steady.slice(1)) {
      if (text.includes("\n") || other.includes("\n") || fold(text).includes(fold(other))) continue;
      const joined = fold(other).includes(fold(text))
        ? other
        : (joinPieces(text, other) ?? joinPieces(other, text));
      if (!joined) continue;
      text = joined;
      grew = true;
    }
  }
  return { text, held: steady.reduce((sum, [, ms]) => sum + ms, 0) };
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
        beside: new Set([...other.beside, ...line.beside]),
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
    const own = ownText(track.held);
    if (!own) continue;
    // An item can hold several printed lines, seen together.
    const rows = own.text.split("\n").filter((row) => fold(row));
    const height = track.height / rows.length;
    rows.forEach((text, i) =>
      lines.push({
        ids: [id],
        beside: rows.length > 1 ? new Set([...track.beside, id]) : track.beside,
        text,
        held: own.held,
        x: track.x,
        y: track.y - track.height / 2 + height * (i + 0.5),
        width: track.width,
        height,
      }),
    );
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

/** Lines given ids so far, and the next one: an id is never used twice in a scan. */
export type Numbered = { lines: readonly SeenLine[]; next: number };
export const NOTHING_NUMBERED: Numbered = { lines: [], next: 1 };

/**
 * Lines from a reader that follows nothing from one moment to the next, each with
 * the id its line had a moment ago: the nearest one with like text, else a new id.
 */
export function withIds(previous: Numbered, lines: readonly (ScanLine & { box: ScanBox })[]): Numbered {
  const free = new Set(previous.lines);
  let { next } = previous;
  const numbered = lines.map((line): SeenLine => {
    const text = fold(line.text);
    const at = middle(line.box);
    let found: SeenLine | undefined;
    let least = 1.5 * line.box.height;
    for (const old of free) {
      const was = middle(old.box);
      const far = Math.hypot(at.x - was.x, at.y - was.y);
      const before = fold(old.text);
      const slips = Math.floor(Math.max(text.length, before.length) / 4);
      const alike =
        text.includes(before) ||
        before.includes(text) ||
        lettersApart(text, before, slips) <= slips ||
        joinPieces(old.text, line.text) !== null ||
        joinPieces(line.text, old.text) !== null;
      if (far < least && alike) [found, least] = [old, far];
    }
    if (found) free.delete(found);
    return { ...line, id: found?.id ?? String(next++) };
  });
  return { lines: numbered, next };
}
