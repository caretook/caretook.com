import type { ScanLine } from "./scanText";

import { lettersApart } from "./gatherLines";

// The name of a box or a supplement by the biggest words on it (the user, 2026-12-29). Only a product with a facts
// panel is named so: a prescription's label never is. A view with no part of the panel in it is the front, and its
// big words are the name whatever they say; beside the panel only a listed name is.
// Either is printed larger than the panel's own words: what isn't is a warning, a list or something behind the box.

/** What stands on a box's facts panel and nowhere on its front. */
const PANEL_WORDS =
  /drug\s*facts|supplement\s*facts|nutrition\s*facts|active\s+ingredient|serving\s+size|amount\s+per|daily\s+value|warnings?\b|directions/i;
const PANEL_HEADS = /fact|ingredient|purpose|uses\b/i;

/** A line is big from this share of the tallest in its view, and of the tallest over all the views. */
const BIG_IN_VIEW = 0.5;
const BIG_OF_ALL = 0.55;
/** Views that must show a line, and the share of the most seen one's. */
const SEEN_IN = 3;
const SEEN_SHARE = 0.4;
/** Two readings of one line are at most this share of their letters apart. */
const SLIPS = 0.28;
const LINES_MOST = 3;
/** Under a line larger than the panel's heading, the rest of the name is at least this much of the heading. */
const REST_OF_HEADING = 0.91;
/** A line with a word no list has is asked about when fewer views than this showed it, and a name of more words is. */
const FEW = 5;
const NAME_WORDS = 5;
/** A longer line is a sentence, no name. */
const WORDS_MOST = 6;
/** What stands large on a box and is no name, nor is a piece of it. */
const NO_NAMES = ["supplementfacts", "drugfacts", "nutritionfacts", "dietarysupplement", "activeingredients"];
const AMOUNT_ONLY = /^\W*[\d.,]+\s*(?:mc?g|g|iu|ml|%)\W*$/i;
/** A misread word is mended from this many letters, and whatever its views agree on from so many. */
const MENDED_FROM = 4;
const LONG = 8;
/** The share of a line's views that spell a word alike for it to be as printed. */
const STEADY = 0.8;

/**
 * `meant`: by a word of it, in small letters, the one listed name it is a letter or two off. `strange`: it has
 * a word that is no listed name and near none.
 */
export type BigLine = {
  text: string;
  height: number;
  y: number;
  meant?: Readonly<Record<string, string>>;
  strange?: true;
};
/** The big lines of one view: the front's, or the listed names beside a facts panel. */
export type BigLines = {
  beside: boolean;
  lines: readonly BigLine[];
  /** How tall the panel's own words are at most, where one is in view. */
  heading?: number;
};

/** One line of the box as its views read it. */
type Seen = {
  key: string;
  spelled: Readonly<Record<string, number>>;
  looks: number;
  heights: readonly number[];
  ys: readonly number[];
  meant: Readonly<Record<string, string>>;
  /** By spelling: it has a word no list knows. */
  strange: Readonly<Record<string, true>>;
};
export type FrontSeen = {
  front: readonly Seen[];
  beside: readonly Seen[];
  headings: readonly number[];
};
export const NO_FRONT: FrontSeen = { front: [], beside: [], headings: [] };

const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim();
const squeezed = (text: string) => fold(text).replaceAll(" ", "");

const wordsOf = (text: string): readonly string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const mayName = (text: string) => {
  const letters = squeezed(text);
  return (
    (text.match(/\p{L}/gu)?.length ?? 0) >= 3 &&
    !text.includes("\n") &&
    text.split(/\s+/).length <= WORDS_MOST &&
    !AMOUNT_ONLY.test(text) &&
    !NO_NAMES.some((words) => words.includes(letters))
  );
};

/**
 * `listed`: how a list writes the line, where all of it is a name one has. Beside a panel a name is taller than all
 * the panel's own words, whose warnings name medicines too.
 */
export function bigLines(
  lines: readonly ScanLine[],
  listed: (text: string) => string | null,
  /** The one listed name a word is a letter or two off. */
  near: (word: string) => string | null = () => null,
): BigLines {
  const beside = lines.some((line) => PANEL_WORDS.test(line.text));
  const own = (text: string) => PANEL_WORDS.test(text) || PANEL_HEADS.test(text);
  const heading = Math.max(0, ...lines.map(({ text, box }) => (box && own(text) ? box.height : 0)));
  const placed = lines.flatMap(({ text, box }) =>
    box && !(beside && own(text)) ? [{ text: text.trim(), height: box.height, y: box.y }] : [],
  );
  const tallest = Math.max(0, ...placed.map(({ height }) => height));
  const big = placed.filter(({ text, height }) => height >= BIG_IN_VIEW * tallest && mayName(text));
  return {
    beside,
    ...(heading && { heading }),
    lines: big.flatMap((line) => {
      const name = listed(line.text);
      if (beside) return name && line.height > heading ? [{ ...line, text: name }] : [];
      if (name) return [{ ...line, text: name }];
      const meant: Record<string, string> = {};
      let strange = false;
      for (const word of wordsOf(line.text)) {
        if (listed(word)) continue;
        const name = word.length >= MENDED_FROM ? near(word) : null;
        // A word of a longer name ("Theanine") is read right.
        if (name && !wordsOf(name).includes(word)) meant[word] = name;
        else if (!name && /\p{L}{3}/u.test(word)) strange = true;
      }
      return [{ ...line, ...(Object.keys(meant).length && { meant }), ...(strange && { strange }) }];
    }),
  };
}

const alike = (a: string, b: string) => {
  const slips = Math.floor(SLIPS * Math.min(a.length, b.length));
  return a === b || lettersApart(a, b, slips) <= slips;
};

/** What was seen, with one view more. */
export function seenFront(was: FrontSeen, { beside, lines, heading }: BigLines): FrontSeen {
  const where = beside ? "beside" : "front";
  const seen: Seen[] = [...was[where]];
  const now = new Set<string>();
  for (const { text, height, y, meant, strange } of lines) {
    const key = fold(text);
    const at = seen.findIndex((one) => alike(one.key, key));
    const had: Seen =
      at < 0 ? { key, spelled: {}, looks: 0, heights: [], ys: [], meant: {}, strange: {} } : seen[at]!;
    const next: Seen = {
      key: had.key,
      spelled: { ...had.spelled, [text]: (had.spelled[text] ?? 0) + 1 },
      // A line read twice in a view was in one.
      looks: had.looks + (now.has(had.key) ? 0 : 1),
      heights: [...had.heights, height],
      ys: [...had.ys, y],
      meant: { ...had.meant, ...meant },
      strange: strange ? { ...had.strange, [text]: strange } : had.strange,
    };
    now.add(had.key);
    if (at < 0) seen.push(next);
    else seen[at] = next;
  }
  return { ...was, [where]: seen, ...(heading && { headings: [...was.headings, heading] }) };
}

const median = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!;

const commonest = ({ spelled }: Seen) => Object.entries(spelled).sort(([, a], [, b]) => b - a)[0]![0];

/** A line as most of its views spell it, a misread word of it as the lists have it. */
function spelt(line: Seen): string {
  const { spelled, meant } = line;
  const all = Object.entries(spelled);
  const times = all.reduce((sum, [, n]) => sum + n, 0);
  return commonest(line).replace(/[\p{L}\p{N}]+/gu, (printed) => {
    const word = printed.toLowerCase();
    const name = meant[word];
    if (!name) return printed;
    const same = all.reduce((sum, [text, n]) => sum + (wordsOf(text).includes(word) ? n : 0), 0);
    if (word.length < LONG && same >= STEADY * times) return printed;
    // Two words read as one: neither is lost.
    const at = word.indexOf(name.toLowerCase());
    return at < 0 ? name : `${printed.slice(0, at)} ${name} ${printed.slice(at + name.length)}`.trim();
  });
}

/** What names a product: its printed lines, and whether to ask about them (the user, 2026-12-29). */
export type FrontName = { lines: readonly string[]; doubt: boolean };

/** The lines that are the name, from the top down. */
function chosen(seen: readonly Seen[]): FrontName {
  const lines = seen
    .filter(({ looks }) => looks >= SEEN_IN)
    .map((one) => ({
      text: spelt(one),
      looks: one.looks,
      height: median(one.heights),
      y: median(one.ys),
      thin: one.looks < FEW && !!one.strange[commonest(one)],
    }));
  const tallest = Math.max(0, ...lines.map(({ height }) => height));
  const big = lines.filter(({ height }) => height >= BIG_OF_ALL * tallest);
  const most = Math.max(0, ...big.map(({ looks }) => looks));
  const kept = big.filter(({ looks }) => looks >= SEEN_SHARE * most);
  const name = kept
    .filter(({ text }) => {
      const part = squeezed(text);
      return !kept.some(
        (one) => squeezed(one.text).length > part.length && squeezed(one.text).includes(part),
      );
    })
    .sort((a, b) => b.height * b.looks - a.height * a.looks)
    .slice(0, LINES_MOST)
    .sort((a, b) => a.y - b.y);
  return {
    lines: name.map(({ text }) => text),
    doubt: name.some(({ thin }) => thin) || name.flatMap(({ text }) => wordsOf(text)).length > NAME_WORDS,
  };
}

/** What names the product, with no lines where nothing does. `ingredients`: what its panel lists, no name of its own. */
export function frontName(seen: FrontSeen, ingredients: readonly string[]): FrontName {
  const heading = seen.headings.length ? median(seen.headings) : 0;
  const own = ingredients.map(squeezed);
  // An ingredient's name cut at an end is no name: the panel has all of it.
  const cut = ({ key }: Seen) =>
    own.some((one) => one.includes(squeezed(key))) &&
    !ingredients.some((one) => ` ${fold(one)} `.includes(` ${key} `));
  const lines = seen.front.filter((one) => one.looks >= SEEN_IN && !cut(one));
  const front = lines.some((one) => median(one.heights) > heading)
    ? chosen(lines.filter((one) => median(one.heights) >= REST_OF_HEADING * heading))
    : { lines: [], doubt: false };
  if (front.lines.length) return front;
  return chosen(seen.beside.filter(({ key }) => !own.includes(squeezed(key))));
}
