import type { ScanLine } from "./scanText";

import { STRENGTH_UNITS } from "../medications/medicationWords";
import { isTableRow, rowsWithNoStart, says } from "./factsPanel";
import { lettersApart } from "./gatherLines";

// The name of a box or a supplement by the biggest words on it (the user, 2026-12-29). Only a product with a facts
// panel is named so: a prescription's label never is. A view with no part of the panel in it is the front, and its
// big words are the name whatever they say; beside the panel only a listed name is.
// A view is kept as it is, and looked up in the lists only once a panel was seen: a bottle's costs nothing.
// Either is printed larger than the panel's own words: what isn't is a warning, a list or something behind the box.

/** What stands on a box's facts panel and nowhere on its front. */
const PANEL_WORDS =
  /drug\s*facts|supplement\s*facts|nutrition\s*facts|active\s+ingredient|serving\s+size|amount\s+per|daily\s+value|warnings?\b|directions/i;
const PANEL_HEADS = /fact|ingredient|purpose|uses\b/i;

/** A line is big from this share of the tallest in its view, and of the tallest over all the views. */
const BIG_IN_VIEW = 0.5;
const BIG_OF_ALL = 0.55;
/** Views that must show a line, and the share of the most seen one's. */
export const SEEN_IN = 3;
const SEEN_SHARE = 0.4;
/** Two readings of one line are at most this share of their letters apart. */
const SLIPS = 0.28;
const LINES_MOST = 3;
/** Under a line larger than the panel's heading, the rest of the name is at least this much of the heading. */
const REST_OF_HEADING = 0.85;
/** With no line larger, and no listed name beside the panel, the name is at least this much: some are printed no larger. */
const AS_HEADING = 0.91;
/** How much taller than the tallest of its rows a heading never read is taken to be: more would refuse a front held farther. */
const HEADING_OF_ROWS = 1.1;
/** A line with a word no list has is asked about when fewer views than this showed it, and a name of more words is. */
const FEW = 5;
const NAME_WORDS = 5;
/** The share of a line's views that must spell a word alike, where it is near a listed name and isn't mended. */
const STEADY = 0.8;
/** A longer line is a sentence, no name. */
const WORDS_MOST = 6;
/** What stands large on a box and is no name, nor is a piece of it from so many letters ("Act" is a name). */
const NO_NAMES = ["supplementfacts", "drugfacts", "nutritionfacts", "dietarysupplement", "activeingredients"];
const PIECE = 5;
/** How much is in it, which is no part of its name: "10 mg", "1%", "100 mg/5 mL", never "100% whey". */
const ONE_AMOUNT = String.raw`(?!100\s*%)[\d.,]*\d\s*(?:${STRENGTH_UNITS}|cfu)(?![\p{L}\p{N}])`;
const AMOUNTS = new RegExp(
  String.raw`[\s,]*(?<![\p{L}\p{N}])${ONE_AMOUNT}(?:\s*[/+&-]\s*(?:${ONE_AMOUNT}|[\d.,]*\s*m?l(?![\p{L}\p{N}])))*`,
  "giu",
);
/** A misread word is mended from this many letters. */
const MENDED_FROM = 4;
/** What a brand may end in, read as one word with it. */
const ENDINGS = /^(?:pe|pm|dm|hc|er|xr|sr|xl|ir|cr)$/i;

export type BigLine = { text: string; height: number; y: number };
/** The big lines of one view: the front's, or what is beside a facts panel. */
export type BigLines = {
  beside: boolean;
  lines: readonly BigLine[];
  /** How tall the panel's own words are at most, where one is in view. */
  heading?: number;
};
export type FrontLists = {
  /** How a list writes the line, where all of it is a name one has. */
  listed: (text: string) => string | null;
  /** The one listed name a word is a letter or two off, by which panel the product has. */
  near: (word: string, panel?: "drug" | "supplement") => string | null;
};

/** One line of the box as its views read it. */
type Seen = {
  key: string;
  spelled: Readonly<Record<string, number>>;
  looks: number;
  heights: readonly number[];
  ys: readonly number[];
  /** By a word of it, in small letters, the one listed name it is a letter or two off. */
  meant: Readonly<Record<string, string>>;
  /** By spelling: it has a word that is no listed name and near none. */
  strange: Readonly<Record<string, true>>;
  /** The listed name it was read as first: another listed name is another line, or a misreading of this one. */
  named?: string;
  /** The lines, by their place in the row of them, that one view showed with it: they are no other reading of it. */
  together: readonly number[];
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
/** A word by the look of its letters: two that are alike so are one word, one of them misread. */
export const shape = (word: string) =>
  squeezed(word)
    .replaceAll("rn", "n")
    .replaceAll("vv", "w")
    .replace(/m/g, "n")
    .replace(/[l1j]/g, "i")
    .replaceAll("0", "o")
    .replaceAll("5", "s")
    .replaceAll("8", "b")
    .replaceAll("2", "z")
    .replace(/[vy]/g, "u")
    .replace(/[cq69]/g, "g");

const mayName = (text: string) => {
  const letters = squeezed(text);
  return (
    (text.match(/\p{L}/gu)?.length ?? 0) >= 3 &&
    text.split(/\s+/).length <= WORDS_MOST &&
    !(letters.length >= PIECE && NO_NAMES.some((words) => words.includes(letters)))
  );
};

/**
 * The big lines of a view as they are printed, looked up in no list. A panel's table with no heading read names nothing,
 * and its rows say how large a name must be.
 */
export function bigLines(lines: readonly ScanLine[]): BigLines {
  const rows = rowsWithNoStart(lines);
  if (rows.length) {
    const heading = HEADING_OF_ROWS * Math.max(0, ...rows.map(({ box }) => box?.height ?? 0));
    return { beside: true, lines: [], ...(heading && { heading }) };
  }
  const beside = lines.some((line) => PANEL_WORDS.test(line.text));
  const own = (text: string) => PANEL_WORDS.test(text) || PANEL_HEADS.test(text);
  const heading = Math.max(0, ...lines.map(({ text, box }) => (box && own(text) ? box.height : 0)));
  const placed = lines.flatMap(({ text, box }) =>
    box && !(beside && own(text)) && !isTableRow(text) ? [{ text, height: box.height, y: box.y }] : [],
  );
  const least = BIG_IN_VIEW * Math.max(0, ...placed.map(({ height }) => height));
  return {
    beside,
    ...(heading && { heading }),
    lines: placed.filter(({ height }) => height >= least),
  };
}

/** How many letters apart two readings of one line are; null for two lines. */
const apart = (a: string, b: string) => {
  const slips = Math.floor(SLIPS * Math.min(a.length, b.length));
  const letters = shape(a) === shape(b) ? 0 : lettersApart(a, b, slips);
  return letters <= slips ? letters : null;
};

/**
 * What was seen, with one view more. Beside a panel only a listed name counts, taller than all the panel's own words,
 * whose warnings name medicines too.
 */
export function seenFront(
  was: FrontSeen,
  { beside, lines, heading = 0 }: BigLines,
  { listed, near }: FrontLists,
): FrontSeen {
  const where = beside ? "beside" : "front";
  const seen: Seen[] = [...was[where]];
  const now = new Map<number, BigLine>();
  const read = lines.flatMap((line) => {
    if (line.text.includes("\n")) return [];
    const text = line.text
      .replace(AMOUNTS, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!mayName(text)) return [];
    const named = listed(text);
    if (beside && !(named && line.height > heading)) return [];
    return [{ ...line, text: named ?? text, key: fold(named ?? text), named }];
  });
  // A line read before just as now is that one, before another near it takes its place.
  const known = ({ key }: { key: string }) => Number(seen.some((one) => one.key === key));
  for (const { named, key, ...line } of read.sort((a, b) => known(b) - known(a))) {
    const { text, height, y } = line;
    let at = -1;
    let least = Infinity;
    for (const [i, one] of seen.entries()) {
      if (named && one.named && one.named !== named) continue;
      // Two lines of one view are two, unless they read alike: one print seen twice.
      const had = now.get(i);
      if (had && Math.abs(had.y - y) > height / 2 && shape(had.text) !== shape(text)) continue;
      const letters = named && one.named === named ? 0 : apart(one.key, key);
      if (letters !== null && letters < least) [at, least] = [i, letters];
    }
    const meant: Record<string, string> = {};
    let strange = false;
    for (const word of named ? [] : wordsOf(text)) {
      if (listed(word)) continue;
      const name = word.length >= MENDED_FROM ? near(word) : null;
      // A word of a longer name ("Theanine") is read right.
      if (name && !wordsOf(name).includes(word)) meant[word] = name;
      else if (!name && /\p{L}{3}/u.test(word)) strange = true;
    }
    const had = seen[at];
    const place = had ? at : seen.length;
    seen[place] = {
      key: had?.key ?? key,
      spelled: { ...had?.spelled, [text]: (had?.spelled[text] ?? 0) + 1 },
      // A line read twice in a view was in one.
      looks: (had?.looks ?? 0) + (now.has(place) ? 0 : 1),
      heights: [...(had?.heights ?? []), height],
      ys: [...(had?.ys ?? []), y],
      meant: { ...had?.meant, ...meant },
      strange: strange ? { ...had?.strange, [text]: true } : (had?.strange ?? {}),
      ...((had?.named ?? named) && { named: had?.named ?? named! }),
      together: had?.together ?? [],
    };
    now.set(place, line);
  }
  const places = [...now.keys()];
  for (const place of places)
    seen[place] = {
      ...seen[place]!,
      together: [...new Set([...seen[place]!.together, ...places.filter((one) => one !== place)])],
    };
  return { ...was, [where]: seen, ...(heading && { headings: [...was.headings, heading] }) };
}

const median = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!;

const commonest = ({ spelled }: Seen) => Object.entries(spelled).sort(([, a], [, b]) => b - a)[0]![0];

/**
 * A line as most of its views spell it, a misread word of it as the lists have it. Ordinary words are a letter or two
 * off a medicine too ("Complete"), so a word is misread only where the listed name looks like it, another view read
 * that name, or the panel lists it. `doubt`: a word near a name was left as it is, and its views don't agree on it.
 */
function spelt(line: Seen, ingredients: readonly string[]): { text: string; near: boolean; doubt: boolean } {
  const all = Object.entries(line.spelled);
  const times = all.reduce((sum, [, n]) => sum + n, 0);
  let near = false;
  let doubt = false;
  const text = commonest(line).replace(/[\p{L}\p{N}]+/gu, (printed) => {
    const word = printed.toLowerCase();
    const name = line.meant[word];
    if (!name) return printed;
    // Two words read as one: neither is lost.
    const at = word.indexOf(name.toLowerCase());
    if (at === 0 && ENDINGS.test(word.slice(name.length))) return `${name} ${printed.slice(name.length)}`;
    if (
      shape(name) === shape(word) ||
      all.some(([read]) => says(read, name)) ||
      ingredients.some((one) => says(one, name))
    )
      return name;
    near = true;
    const same = all.reduce((sum, [read, n]) => sum + (says(read, word) ? n : 0), 0);
    if (same < STEADY * times) doubt = true;
    return printed;
  });
  return { text, near, doubt };
}

/** What names a product: its printed lines, and whether to ask about them (the user, 2026-12-29). */
export type FrontName = { lines: readonly string[]; doubt: boolean };

/** The lines that are the name, from the top down. */
function chosen(
  all: readonly Seen[],
  may: (one: Seen) => boolean,
  ingredients: readonly string[],
): FrontName {
  const lines = all.flatMap((one, place) => {
    if (one.looks < SEEN_IN || !may(one)) return [];
    const { text, near, doubt } = spelt(one, ingredients);
    const thin = one.looks < FEW && (near || !!one.strange[commonest(one)]);
    return [{ one, place, text, doubt: doubt || thin, height: median(one.heights), y: median(one.ys) }];
  });
  type Line = (typeof lines)[number];
  const tallest = Math.max(0, ...lines.map(({ height }) => height));
  const big = lines.filter(({ height }) => height >= BIG_OF_ALL * tallest);
  const most = Math.max(0, ...big.map(({ one }) => one.looks));
  const kept = big
    .filter(({ one }) => one.looks >= SEEN_SHARE * most)
    .sort((a, b) => b.one.looks - a.one.looks || a.place - b.place);
  const apartInView = (a: Line, b: Line) => a.one.together.includes(b.place);
  // Two listed names near each other that no view showed together are one line: the one read more, asked about.
  const single1 = new Map<number, Line>();
  for (const line of kept) {
    const other = [...single1.values()].find(
      (had) => !apartInView(had, line) && apart(had.one.key, line.one.key) !== null,
    );
    if (other) single1.set(other.place, { ...other, doubt: true });
    else single1.set(line.place, line);
  }
  const single = [...single1.values()];
  const name = single
    .filter((line) => {
      const part = squeezed(line.text);
      return !single.some(
        (other) =>
          squeezed(other.text).length > part.length &&
          (says(other.text, line.text) || (squeezed(other.text).includes(part) && !apartInView(other, line))),
      );
    })
    .sort((a, b) => b.height * b.one.looks - a.height * a.one.looks)
    .slice(0, LINES_MOST)
    .sort((a, b) => a.y - b.y);
  return {
    lines: name.map(({ text }) => text),
    doubt: name.some(({ doubt }) => doubt) || name.flatMap(({ text }) => wordsOf(text)).length > NAME_WORDS,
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
  const isFrom = (least: number) => (one: Seen) => !cut(one) && median(one.heights) >= least * heading;
  const has = (may: (one: Seen) => boolean) => seen.front.some((one) => one.looks >= SEEN_IN && may(one));
  const front = has((one) => !cut(one) && median(one.heights) > heading)
    ? chosen(seen.front, isFrom(REST_OF_HEADING), ingredients)
    : { lines: [], doubt: false };
  if (front.lines.length) return front;
  const beside = chosen(seen.beside, ({ key }) => !own.includes(squeezed(key)), ingredients);
  if (beside.lines.length || !has(isFrom(AS_HEADING))) return beside;
  // No larger than the panel's own words, it may be any words on the box: asked about.
  return { ...chosen(seen.front, isFrom(REST_OF_HEADING), ingredients), doubt: true };
}
