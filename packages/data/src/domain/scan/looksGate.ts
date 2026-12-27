import type { CutEnds, ScanLine } from "./scanText";

import { lettersApart } from "./gatherLines";

// The last gate over a live scan's directions: whatever was read of them, they are sure only once one single look
// showed all of them and no look showed, next to them, a word for when that they lack. It only ever adds a "?": it
// changes no value and takes no "?" away. Pure.

/** What the gate asks of a kind of label. */
export type GateRules = {
  /** Whether a row can be the directions': no other field's, nor a line of how to keep the medicine. */
  isTheirs(row: string): boolean;
  /** The part of a row that is directions. */
  partOf(row: string): string;
  /** A row without what says when of something else than a dose: a supply, a shake, the shop's hours. */
  ofDose(row: string): string;
  /** Whether a word says when, how often, how long or on what condition. */
  saysWhen(word: string): boolean;
  /** Whether a word says a number: "two", "half". */
  saysHowMany(word: string): boolean;
  /** Whether the way a dose is given is missing from the middle: "GIVE 2 PUFFS BY EVERY NIGHT". */
  lacksWay(text: string): boolean;
};

export type LooksGate = {
  /** Every view a live scan had, each once. */
  add(lines: readonly (ScanLine & CutEnds)[]): void;
  /** Whether a text as shown is to be asked about. */
  asks(text: string, rules: GateRules): boolean;
};

type Row = ScanLine & CutEnds & { box: NonNullable<ScanLine["box"]> };

/** The texts whose answers are remembered: a scan shows few. */
const MOST_ASKED = 8;
/** The looks kept, the newest: each new text is held against them all at once, between two reads. */
const MOST_LOOKS = 300;
/** How far the rows of one text stand apart, and how unlike in size, in heights of a row. */
const NEXT_ROW = 1.9;
const LEAST_ALIKE = 0.55;

/** Words and numbers, a number's own comma or point kept ("2,5" is 2.5), one run together with a word apart ("1TAB"). */
const saidIn = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/(\p{N}),(?=\p{N})/gu, "$1.")
    .match(/\p{L}+(?:'\p{L}+)?|(?:(?<!\p{N})\.)?\p{N}+(?:[./]\p{N}+)*/gu) ?? [];

const hasDigit = (word: string) => /\p{N}/u.test(word);
/** Words that say the same, one of them perhaps plural: "day" and "days", never "week" and "weekly". */
const same = (a: string, b: string) =>
  a === b || (!hasDigit(a) && a.length > 2 && b.length > 2 && (a + "s" === b || b + "s" === a));
/** How well a word a look showed stands for one of the text's: the same, a misreading, another. */
const alike = (said: string, word: string) => {
  if (same(said, word)) return said.length > 2 || hasDigit(word) ? 3 : 2;
  if (hasDigit(said) || hasDigit(word)) return -2;
  const slips = Math.floor(Math.max(said.length, word.length) / 3);
  return slips && lettersApart(said, word, slips) <= slips ? 1 : -2;
};

/** Each word's place in the text, in order, null for one that is none of it. */
const placesIn = (said: readonly string[], text: readonly string[]) => {
  const [n, m] = [said.length, text.length];
  const score = Array.from({ length: n + 1 }, (_, i) => new Array<number>(m + 1).fill(-i));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      score[i]![j] = Math.max(
        score[i - 1]![j - 1]! + alike(said[i - 1]!, text[j - 1]!),
        score[i - 1]![j]! - 1,
        score[i]![j - 1]! - 0.5,
      );
  let [i, j] = [n, m];
  for (let k = 0; k <= m; k++) if (score[n]![k]! > score[n]![j]!) j = k;
  const at = new Array<number | null>(n).fill(null);
  while (i > 0 && j > 0) {
    if (score[i]![j]! === score[i - 1]![j - 1]! + alike(said[i - 1]!, text[j - 1]!)) at[--i] = --j;
    else if (score[i]![j]! === score[i - 1]![j]! - 1) i--;
    else j--;
  }
  return at.map((k, one) => (k !== null && same(said[one]!, text[k]!) ? k : null));
};

const middle = ({ box }: Row) => box.y + box.height / 2;
/** Down the label, and along each line of it: a row may come back as two boxes, one a hair higher. */
const inOrder = (look: readonly Row[]) => {
  const lines: Row[][] = [];
  for (const row of [...look].sort((a, b) => middle(a) - middle(b))) {
    const over = lines.at(-1);
    if (over && middle(row) - middle(over[0]!) <= Math.min(row.box.height, over[0]!.box.height) / 2)
      over.push(row);
    else lines.push([row]);
  }
  return lines.flatMap((line) => line.sort((a, b) => a.box.x - b.box.x));
};

const isNear = (a: Row, b: Row) => {
  const [low, high] = [Math.min(a.box.height, b.box.height), Math.max(a.box.height, b.box.height)];
  return Math.abs(middle(a) - middle(b)) <= NEXT_ROW * high && low >= LEAST_ALIKE * high;
};

/** Whether a row shows another amount where the text has one, beside a word they share: "GIVE 7 5 ML" for "GIVE 75 ML". */
const showsOther = (row: Row, said: readonly string[], words: readonly string[], rules: GateRules) => {
  const at = placesIn(said, words);
  const isCut = (i: number) => (i === 0 && row.cutLeft) || (i === said.length - 1 && row.cutRight);
  const isAmount = (word: string) => hasDigit(word) || rules.saysHowMany(word);
  return said.some(
    (one, i) =>
      at[i] === null &&
      !isCut(i) &&
      isAmount(one) &&
      [-1, 1].some((step) => {
        const beside = at[i + step];
        const there = beside == null ? undefined : words[beside - step];
        return there !== undefined && isAmount(there) && !same(one, there);
      }),
  );
};

/** What one look says of a text: whether it showed the `whole` of it, and whether a row next to it says when, unread. */
const lookAt = (look: readonly Row[], words: readonly string[], rules: GateRules) => {
  const has = (one: string) => words.some((word) => same(one, word));
  const rows = look.map((row) => {
    const isTheirs = rules.isTheirs(row.text);
    const said = saidIn(isTheirs ? rules.partOf(row.text) : row.text);
    return { row, said, isTheirs, shared: said.filter(has).length };
  });
  const text = rows.filter(
    ({ isTheirs, said, shared }) => isTheirs && shared > 1 && shared * 2 >= said.length,
  );
  const lacks = rows.some(
    ({ row, isTheirs }) =>
      isTheirs &&
      text.some((one) => isNear(one.row, row)) &&
      saidIn(rules.partOf(rules.ofDose(row.text))).some((one, i, said) => {
        const isCut = (i === 0 && row.cutLeft) || (i === said.length - 1 && row.cutRight);
        const isPiece = isCut && words.some((word) => word.startsWith(one) || word.endsWith(one));
        return rules.saysWhen(one) && !has(one) && !isPiece;
      }),
  );
  const shown = new Set(
    placesIn(
      rows.flatMap(({ said, shared }) => (shared ? said : [])),
      words,
    ),
  );
  // Two words shared are enough here: a misreading that ran words together ("TAKE 180 MOUTH") lacks most of the right row's.
  const isOther = rows.some(
    ({ row, said, isTheirs, shared }) => isTheirs && shared > 1 && showsOther(row, said, words, rules),
  );
  return { whole: words.every((_, k) => shown.has(k)), lacks: lacks || isOther };
};

export function looksGate(): LooksGate {
  /** By what they say, the oldest first. */
  const looks = new Map<string, { rows: readonly Row[]; at: number }>();
  let added = 0;
  /** By a text asked about: how many looks it was held against, and what they said of it. */
  const asked = new Map<string, { looks: number; whole: boolean; lacks: boolean }>();
  let askedBy: GateRules | null = null;
  return {
    add(lines) {
      const rows = inOrder(lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : [])));
      // The same rows in the same places on their lines are one look, however long it was held.
      const key = rows.map(({ text, cutLeft, cutRight }) => `${+!!cutLeft}${+!!cutRight}${text}`).join("\n");
      if (!rows.length || looks.has(key)) return;
      looks.set(key, { rows, at: added++ });
      if (looks.size > MOST_LOOKS) looks.delete(looks.keys().next().value!);
    },
    asks(text, rules) {
      if (askedBy !== rules) asked.clear();
      askedBy = rules;
      const now = asked.get(text) ?? { looks: 0, whole: false, lacks: false };
      // The one asked about longest ago goes first.
      asked.delete(text);
      asked.set(text, now);
      if (asked.size > MOST_ASKED) asked.delete(asked.keys().next().value!);
      const words = saidIn(text);
      for (const { rows, at } of looks.values()) {
        if (at < now.looks) continue;
        const { whole, lacks } = lookAt(rows, words, rules);
        now.whole ||= whole;
        now.lacks ||= lacks;
      }
      now.looks = added;
      return !now.whole || now.lacks || rules.lacksWay(text);
    },
  };
}
