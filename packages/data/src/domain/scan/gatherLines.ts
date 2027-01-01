import type { CutEnds, ScanBox, ScanLine } from "./scanText";

import { DIRECTIONS_WORDS } from "./directionsWords";
import { edgeOf, FILL_FIRST, isNumber, isUnit, scanTokens } from "./scanText";

// Joins what a live reader sees over time into one label's lines, for a bottle
// being turned and a sheet held still alike: each item keeps the text it showed
// longest, a line that comes back under a new id is one line, and the pieces of a
// row are joined where they overlap. Pure: the caller passes the time.

/** A line a live reader sees now. */
export type SeenLine = ScanLine & CutEnds & { id: string; box: ScanBox };

type Track = {
  /** Each text it has shown, and for how many milliseconds. */
  held: Record<string, number>;
  /** Its middle, in the first moment's coordinates (the hand's drift taken off). */
  x: number;
  y: number;
  width: number;
  height: number;
  beside: Beside;
  /** The first and last words it said while that end wasn't cut by the edge of view (`cutEnds`). */
  starts: ReadonlySet<string>;
  ends: ReadonlySet<string>;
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
  const joins = [joinPieces(a, b), joinPieces(b, a), joinCut(a, b), joinCut(b, a)];
  return (
    x.includes(y) ||
    y.includes(x) ||
    isCutFrom(a, b) ||
    isCutFrom(b, a) ||
    isSlip(a, b) ||
    joins.some((text) => text !== null)
  );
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
    if (!ids.has(id) && !ownTexts(track.held, false).length) delete tracks[id];
  const drift = driftOf(tracks, lines) ?? state.drift;
  for (const { id, text, box, cutLeft, cutRight } of lines) {
    const { x, y } = middle(box);
    const said = spacedWords(text).map(fold);
    const place = { x, y: y - drift, width: box.width, height: box.height };
    const known = tracks[id];
    // A row seen in part, then whole, stands where it was whole.
    const grew = !known || Object.keys(known.held).every((said) => said.length < text.length);
    const none: ReadonlySet<string> = new Set();
    const track: Track = {
      held: {},
      beside: new Map(),
      starts: none,
      ends: none,
      ...place,
      ...known,
      ...(grew && place),
    };
    const more = (seen: ReadonlySet<string>, word: string | undefined, cut: boolean | undefined) =>
      cut || word === undefined || seen.has(word) ? seen : new Set([...seen, word]);
    const others = [...ids].filter((other) => other !== id && !track.beside.get(other)?.has(text));
    tracks[id] = {
      ...track,
      held: { ...track.held, [text]: track.held[text] ?? 0 },
      starts: more(track.starts, said[0], cutLeft),
      ends: more(track.ends, said.at(-1), cutRight),
      beside: others.length
        ? joinBeside(track.beside, new Map(others.map((other) => [other, new Set([text])])))
        : track.beside,
    };
  }
  return { tracks, now: Object.fromEntries(lines.map((l) => [l.id, l.text])), at, drift };
}

// Held weakly: a place whose readers are gone (made again as the names load) is let go with them.
const memos = new Set<WeakRef<Map<string, unknown>>>();
/**
 * A place to keep an answer by the scanned text it was given for, while a scan runs: a live scan asks the same
 * of the same rows at every look. Scanned text lives in memory only as long as its scan: `forgetScanText` empties
 * every such place when the scan ends.
 */
export const scanMemo = <Answer>(): Map<string, Answer> => {
  const kept = new Map<string, Answer>();
  for (const memo of memos) if (!memo.deref()) memos.delete(memo);
  memos.add(new WeakRef(kept));
  return kept;
};
/** The scan ended: no scanned text, and nothing kept by it, stays. */
export const forgetScanText = () => {
  for (const memo of memos) {
    const kept = memo.deref();
    if (kept) kept.clear();
    else memos.delete(memo);
  }
};

// A live scan folds the same rows again at every look: each text's answer is kept, up to some thousands.
const folds = scanMemo<string>();
const fold = (text: string) => {
  let folded = folds.get(text);
  if (folded === undefined) {
    if (folds.size >= 20000) folds.clear();
    folded = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    folds.set(text, folded);
  }
  return folded;
};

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

/**
 * Whether one of two like readings lacks a value the other says: "TAKE 1 1/2 TABLETS" and "TAKE 1/2 TABLETS". A word
 * of directions with a letter misread is still said ("TABLFT"); a number or a unit never is.
 */
const losesValue = (a: string, b: string) => {
  // A digit inside a word's letters is a letter misread ("EX4MPLE"), not a number: one beside them can be ("10MG").
  const words = (text: string) =>
    scanTokens(text.replace(/(?<=\p{L}{2})\p{N}(?=\p{L})|(?<=\p{L})\p{N}(?=\p{L}{2})/gu, "x"));
  const [x, y] = [words(a), words(b)];
  const lost = (from: readonly string[], to: readonly string[]) => {
    const garbled = lacking(to, from).filter((word) => !isMeant(word));
    return lacking(from, to)
      .filter(isMeant)
      .some((word) => {
        if (isNumber(word)) return true;
        const slips = Math.max(1, Math.floor(word.length / 4));
        // A unit, or a word of two letters, read as no word of a label's ("MO" for "MG", "BX" for "BY") is a
        // misreading; read as another unit or word, it is another value.
        const at = garbled.findIndex((other) =>
          isUnit(word) || word.length < 3
            ? other.length === word.length && !isNumber(other) && lettersApart(word, other, 1) <= 1
            : lettersApart(word, other, slips) <= slips,
        );
        if (at >= 0) garbled.splice(at, 1);
        return at < 0;
      });
  };
  return lost(x, y) || lost(y, x);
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

/**
 * Whether `cut`, a word at the end of a piece, is `whole` cut by the edge of view, where a letter or two are read as
 * others: "TABLU" for "TABLET". Never another value: "MG" isn't a cut "MCG", nor "25" a cut "2.5", nor "2" a misread "12".
 */
const isCutWord = (cut: string, whole: string, side: "left" | "right") => {
  if (cut === whole) return true;
  const digits = (word: string) => word.replace(/\P{N}/gu, "").length;
  if (digits(whole) && digits(cut) >= digits(whole)) return false;
  if (side === "left" ? whole.endsWith(cut) : whole.startsWith(cut)) return true;
  // A number is cut, never misread: a "2" at the right end is no "12", whose cut shows its "1". (A word's cut
  // letter may be read as a digit: "TAB3", or "3" for the "M" of "MORNING".)
  if (digits(whole)) {
    // Its cut digit read as a letter ("12/0O"): the digits before it are still its own.
    const kept = side === "left" ? cut.replace(/^\p{L}{1,2}/u, "") : cut.replace(/\p{L}{1,2}$/u, "");
    return digits(kept) > 0 && (side === "left" ? whole.endsWith(kept) : whole.startsWith(kept));
  }
  const said = scanTokens(cut);
  if (
    cut.length > 1 &&
    (said.some((word) => word.length > 1 && isUnit(word)) ||
      (said.length === 1 && isMeant(said[0]!) && !isNumber(said[0]!)))
  )
    return false;
  return [1, 2].some((misread) => {
    const kept = side === "left" ? cut.slice(misread) : cut.slice(0, Math.max(0, cut.length - misread));
    if (misread === 2 && kept.length < 2) return false;
    return side === "left" ? whole.endsWith(kept) : whole.startsWith(kept);
  });
};
const spacedWords = (text: string) => text.split(" ").filter(fold);
/**
 * `left` and `right` as one text when they overlap but for the words the edge of view cut, the last of one and the
 * first of the other: "ONCE DAILY IN Y" and "7ILY IN THE MORNING".
 */
const joinCut = (left: string, right: string): string | null => {
  const [a, b] = [spacedWords(left), spacedWords(right)];
  const same = (x = "", y = "") => x.toLowerCase() === y.toLowerCase();
  const cut = (x = "", y = "", side: "left" | "right") => isCutWord(x.toLowerCase(), y.toLowerCase(), side);
  for (let n = Math.min(a.length, b.length); n >= 2; n--) {
    const from = a.length - n;
    const between = b.slice(1, n - 1);
    if (!between.every((word, i) => same(word, a[from + 1 + i]))) continue;
    if (!cut(b[0], a[from], "left") || !cut(a.at(-1), b[n - 1], "right")) continue;
    // What they share for sure: the words between, and a word at an end that both say.
    const shared = [
      ...between,
      ...(same(b[0], a[from]) ? [b[0]!] : []),
      ...(same(a.at(-1), b[n - 1]) ? [b[n - 1]!] : []),
    ];
    const ends = Math.max(0, fold(b[0]!).length - 1) + Math.max(0, fold(a.at(-1)!).length - 1);
    const joined = [...a.slice(0, -1), ...b.slice(n - 1)].join(" ");
    // One that says no more than a piece did is no join, and would be tried for ever.
    const longer = fold(joined).length > Math.max(fold(left).length, fold(right).length);
    if (longer && shared.length && fold(shared.join("")).length + ends >= OVERLAP) return joined;
  }
  return null;
};
/** Whether `piece` is a part of the row `whole` says, but for the words at its ends, cut by the edge of view. */
const isCutFrom = (piece: string, whole: string) => {
  const [cut, all] = [spacedWords(piece.toLowerCase()), spacedWords(whole.toLowerCase())];
  const letters = fold(piece);
  // A number alone may be another column's.
  if (!cut.length || (letters.length < 6 && !/\p{L}/u.test(letters))) return false;
  const last = cut.length - 1;
  for (let from = 0; from + last < all.length; from++) {
    const same = cut.map((word, i) => word === all[from + i]);
    if (!same.slice(1, -1).every(Boolean)) continue;
    // One word alone was cut at one end, and has to say more than its misread letter.
    if (!last) {
      if (letters.length === 1 || (["left", "right"] as const).some((s) => isCutWord(cut[0]!, all[from]!, s)))
        return true;
    } else if (
      same.some(Boolean) &&
      isCutWord(cut[0]!, all[from]!, "left") &&
      isCutWord(cut[last]!, all[from + last]!, "right")
    )
      return true;
  }
  return false;
};

/** Whether the `n` letters both share at the seam are whole words of each: "HCL" + "HCL 50 MG". */
const wholeWords = (left: string, right: string, n: number) =>
  wordCounts(left.split(" ").reverse()).includes(n) && wordCounts(right.split(" ")).includes(n);
/** The letters in the first word, the first two, and so on. */
const wordCounts = (words: readonly string[]) => {
  let sum = 0;
  return words.map((word) => (sum += fold(word).length));
};

/** Whether two folded texts share as many letters as pieces of a row must. */
const shareMore = (a: string, b: string) => {
  for (let at = 0; at + OVERLAP <= b.length; at++) if (a.includes(b.slice(at, at + OVERLAP))) return true;
  return false;
};

/** `left` and `right` as one text, when `right` starts with how `left` ends; null when it doesn't. */
const joinPieces = (left: string, right: string, sameRow = false): string | null => {
  const [a, b] = [fold(left), fold(right)];
  for (let n = Math.min(a.length, b.length); n >= 1; n--) {
    if (!a.endsWith(b.slice(0, n))) continue;
    // So few letters may be a chance, or a letter misread at the edge, when the two share more elsewhere.
    if (n < OVERLAP && (!sameRow || !wholeWords(left, right, n) || shareMore(a, b))) continue;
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

/** `lettersApart`'s one row, used again at each call: a read word is held against thousands of names. */
const apart: number[] = [];
/** How many single letters apart two texts are, up to `limit` (one more means further). */
export const lettersApart = (a: string, b: string, limit: number): number => {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const row = apart;
  for (let j = 0; j <= b.length; j++) row[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const letter = a.charCodeAt(i - 1);
    // The row before's, a letter back.
    let corner = row[0]!;
    let least = (row[0] = i);
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!;
      const now = letter === b.charCodeAt(j - 1) ? corner : 1 + Math.min(corner, above, row[j - 1]!);
      row[j] = now;
      if (now < least) least = now;
      corner = above;
    }
    if (least > limit) return limit + 1;
  }
  return row[b.length]!;
};

/** Two pieces of one row as one text, whichever comes first. */
const joinRow = (a: string, b: string) =>
  joinPieces(a, b, true) ?? joinPieces(b, a, true) ?? joinCut(a, b) ?? joinCut(b, a);

/**
 * Fill first: two readings of one row, each cut or misread at one end, as one text: the words between their end
 * words agree, and each end is taken from the reading that has more of it ("TAKE 2 CAPSULES BY MOUTH EVER" and
 * "XS 2 CAPSULES BY MOUTH EVERY 8"). `lasted`: the one seen longer, whose end word stands when neither tells.
 */
const mendEnds = (a: string, b: string, lasted: string): string | null => {
  const [x, y] = [spacedWords(a), spacedWords(b)];
  const n = Math.min(x.length, y.length);
  if (n < 4) return null;
  const said = (word: string) => word.toLowerCase();
  for (let i = 1; i < n - 1; i++) if (said(x[i]!) !== said(y[i]!)) return null;
  const held = lasted === a ? x : y;
  const [p, q] = [said(x[0]!), said(y[0]!)];
  const [u, v] = [said(x[n - 1]!), said(y[n - 1]!)];
  // One end at least has to tell which reading has more of it: two misreadings of a row are told elsewhere.
  if (p !== q && u !== v && x.length === y.length && !u.startsWith(v) && !v.startsWith(u)) return null;
  const meant = [x[0]!, y[0]!].filter((word) => isMeant(said(word)));
  const first = p.endsWith(q) ? x[0]! : q.endsWith(p) ? y[0]! : meant.length === 1 ? meant[0]! : held[0]!;
  const tail =
    x.length !== y.length ? (x.length > y.length ? x : y) : u.startsWith(v) ? x : v.startsWith(u) ? y : held;
  // The longer one's word there has to go on from the shorter one's, or they say two things.
  const [short, long] = tail === x ? [v, u] : [u, v];
  if (!long.startsWith(short) && x.length !== y.length) return null;
  return [first, ...x.slice(1, n - 1), ...tail.slice(n - 1)].join(" ");
};

type Line = {
  ids: string[];
  beside: Beside;
  starts: ReadonlySet<string>;
  ends: ReadonlySet<string>;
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
/** `fillFirst`: of two readings of one row, the one that lasted stands, whatever the other says. */
const merge = (a: Line, b: Line, fillFirst: boolean): string | null => {
  const [x, y] = [fold(a.text), fold(b.text)];
  if (seenTogether(a, b)) {
    if ((y.length >= OVERLAP || samePlace(b, a)) && holds(a.text, b.text) && isPieceOf(b, a)) return a.text;
    if ((x.length >= OVERLAP || samePlace(a, b)) && holds(b.text, a.text) && isPieceOf(a, b)) return b.text;
    return null;
  }
  const longerHeld = a.held >= b.held ? a.text : b.text;
  if (x === y) return !fillFirst && losesValue(a.text, b.text) ? null : longerHeld;
  const row = sameRow(a, b);
  if (Math.min(x.length, y.length) >= OVERLAP || row) {
    if (holds(a.text, b.text)) return a.text;
    if (holds(b.text, a.text)) return b.text;
  }
  if (row && isCutFrom(b.text, a.text)) return a.text;
  if (row && isCutFrom(a.text, b.text)) return b.text;
  if (!row || holdsLetters(a.text, b.text)) return null;
  // Joined first: a name cut a letter or two short is no misreading of the whole one.
  const joined = joinRow(a.text, b.text);
  if (joined) return joined;
  const mended = fillFirst ? mendEnds(a.text, b.text, longerHeld) : null;
  if (mended) return mended;
  // The same line misread by a letter or two: the reading that lasted wins, but not over another value.
  return isSlip(a.text, b.text) && (fillFirst || !losesValue(a.text, b.text)) ? longerHeld : null;
};

/** How small a share of a reading's time another of the same words, but for a letter, may last and be its misreading. */
const SHARE = 0.15;

/**
 * An item's texts, less those that say what another says word for word but for one letter of one plain word,
 * and lasted a small share of the time it did: the same view misread for a moment. Their time goes to the other.
 */
const unslipped = (texts: [string, number][]): [string, number][] => {
  const kept = new Map(texts);
  const oneLetterApart = (a: string, b: string) => {
    const [x, y] = [a.split(" "), b.split(" ")];
    if (x.length !== y.length) return false;
    const other = x.flatMap((word, i) => (word === y[i] ? [] : [[word, y[i]!] as const]));
    const [mine, its] = other[0] ?? ["", ""];
    // Never a digit, a unit or a word of directions: a camera can misread one for as long as it stands near the
    // bottle's side, and read it right only for a moment.
    const plain = (word: string) => !isNumber(word) && !scanTokens(word).some(isMeant);
    return (
      other.length === 1 &&
      mine.length === its.length &&
      plain(mine) &&
      plain(its) &&
      lettersApart(mine, its, 1) === 1
    );
  };
  for (const [text, ms] of [...texts].sort((a, b) => a[1] - b[1])) {
    const steady = [...kept].find(([other, lasted]) => ms < SHARE * lasted && oneLetterApart(text, other));
    if (!steady) continue;
    kept.delete(text);
    kept.set(steady[0], steady[1] + ms);
  }
  return [...kept];
};

type Said = { text: string; held: number };
/**
 * What an item said: the text it showed longest, grown by the steady others that overlap it, then each steady
 * text that says something else. Those stand on the same place, so the rules can tell neither.
 */
const ownTexts = (held: Track["held"], fillFirst: boolean): Said[] => {
  const all = unslipped(Object.entries(held));
  const wordMs = new Map<string, number>();
  for (const [text, ms] of all)
    for (const word of new Set(text.split(" "))) wordMs.set(word, (wordMs.get(word) ?? 0) + ms);
  const lasted = (word: string) => wordMs.get(word)! >= STEADY_MS;
  // As a row slides past, each of its texts lasts a moment, but its words stay longer: what lasted of a text counts,
  // its ends cut off by the edge dropped. A flicker in its middle drops it whole.
  // A row turning past loses a letter at a time at one side, and gains them at the other when it is wider than
  // the view: each cut of it lasts a moment, and its first letters may have shown for one frame. What the cuts
  // that go on from a text lasted counts for it (most of the shorter one's letters are both's), so a piece never
  // stands for the row it was cut from.
  const goesOn = (text: string, other: string) => {
    const [x, y] = [fold(text), fold(other)];
    if (x === y || Math.min(x.length, y.length) < OVERLAP) return false;
    if (x.endsWith(y) || x.startsWith(y)) return holds(text, other);
    const joined = joinPieces(text, other, true) ?? joinPieces(other, text, true);
    return !!joined && x.length + y.length - fold(joined).length >= 0.6 * Math.min(x.length, y.length);
  };
  const cuts = (text: string) => all.reduce((sum, [other, ms]) => (goesOn(text, other) ? sum + ms : sum), 0);
  const steady = all
    .map(([text, ms]): [string, number] => {
      if (fillFirst && ms + cuts(text) >= STEADY_MS && ms < STEADY_MS) return [text, ms];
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
      // One that says all of it and more is the row with more of it in view ("LISINOPRIL" after "ISINOPRIL"),
      // before it is taken for a cut of it with a letter misread.
      const fuller = fillFirst && holds(other, text) && !holds(text, other);
      if (!fuller && (holds(text, other) || isCutFrom(other, text))) continue;
      const joined = holds(other, text) ? other : holdsLetters(text, other) ? null : joinRow(text, other);
      if (!joined) continue;
      text = joined;
      grew = true;
    }
  }
  const said: Said[] = [{ text, held: steady.reduce((sum, [, ms]) => sum + ms, 0) }];
  for (const [other, ms] of steady)
    if (
      !said.some(
        (one) =>
          holds(one.text, other) ||
          isCutFrom(other, one.text) ||
          (isSlip(one.text, other) && (fillFirst || !losesValue(one.text, other))) ||
          (fillFirst && fold(one.text) === fold(other)),
      )
    )
      said.push({ text: other, held: ms });
  return said;
};

/** One pass over the lines, each joined into the first it belongs to; null when none did. */
const mergeOnce = (lines: readonly Line[], fillFirst: boolean): Line[] | null => {
  const kept: Line[] = [];
  let merged = false;
  for (const line of lines) {
    let joined = false;
    for (let i = 0; i < kept.length && !joined; i++) {
      const other = kept[i]!;
      const text = merge(other, line, fillFirst);
      if (text === null) continue;
      const place = other.held >= line.held ? other : line;
      kept[i] = {
        ...place,
        text,
        ids: [...other.ids, ...line.ids],
        beside: joinBeside(other.beside, line.beside),
        starts: new Set([...other.starts, ...line.starts]),
        ends: new Set([...other.ends, ...line.ends]),
        held: other.held + line.held,
      };
      joined = merged = true;
    }
    if (!joined) kept.push(line);
  }
  return merged ? kept : null;
};

/** The label's lines so far, top to bottom, with where each sits on the label. */
export function gatheredLines(state: Gathered, fillFirst: boolean = FILL_FIRST): ScanLine[] {
  let lines: Line[] = [];
  for (const [id, track] of Object.entries(state.tracks)) {
    const { held, ...rest } = track;
    for (const said of ownTexts(held, fillFirst)) lines.push({ ids: [id], ...rest, ...said });
  }
  for (let next = mergeOnce(lines, fillFirst); next; next = mergeOnce(lines, fillFirst)) lines = next;
  // A piece the edge of view cut, beside its row seen whole: but for the word at its cut end, the row says it.
  const ends = (line: Line) => {
    const said = spacedWords(line.text);
    return { said, left: line.starts.has(fold(said[0]!)), right: line.ends.has(fold(said.at(-1)!)) };
  };
  const isCutPieceOf = (piece: Line, row: Line) => {
    const [mine, its] = [ends(piece), ends(row)];
    if (!its.left || !its.right || (mine.left && mine.right)) return false;
    if (!sameRow(piece, row) || seenTogether(piece, row)) return false;
    const sure = mine.said.slice(mine.left ? 0 : 1, mine.right ? undefined : -1).join(" ");
    return !fold(sure) || holds(row.text, sure);
  };
  // Filling first, every piece stays as it is read: the cut ends only mark (`edge`).
  if (!fillFirst)
    lines = lines.filter((piece) => !lines.some((row) => row !== piece && isCutPieceOf(piece, row)));
  // Two texts of one row that were never in view at once: parts of it, or two readings, that didn't join.
  const parts = new Set(
    lines.filter((line) => lines.some((o) => o !== line && sameRow(o, line) && !seenTogether(o, line))),
  );
  // A row never seen with an end of its own: the edge of view had cut it each time.
  for (const line of lines) if (!ends(line).left || !ends(line).right) parts.add(line);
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
      .map((line) => ({
        text: line.text,
        box: {
          x: line.x - line.width / 2,
          y: line.y - line.height / 2,
          width: line.width,
          height: line.height,
        },
        ...(!fillFirst && parts.has(line) && { part: true as const }),
        ...(fillFirst && { held: line.held, ...edgeOf(!ends(line).left, !ends(line).right) }),
      })),
  );
}

/**
 * Each printed row as a line of its own, an even part of its item's place: an item can hold a whole label, and
 * a turned bottle then changes its text to other rows.
 */
export const rowsApart = <Placed extends ScanLine & CutEnds & { box: ScanBox }>(
  line: Placed,
): (ScanLine & CutEnds & { box: ScanBox })[] => {
  const rows = line.text.split("\n");
  const height = line.box.height / rows.length;
  const { cutLeft, cutRight } = line;
  const cut = { ...(cutLeft && { cutLeft }), ...(cutRight && { cutRight }) };
  return rows.flatMap((text, i) =>
    fold(text) ? [{ text, box: { ...line.box, y: line.box.y + i * height, height }, ...cut }] : [],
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
export function withIds(
  previous: Numbered,
  lines: readonly (ScanLine & CutEnds & { box: ScanBox })[],
): Numbered {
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
