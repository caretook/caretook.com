// What a food is called by the words on its front: the group's own foods and a list of plain names, never the largest
// words as they stand, which are a brand or a slogan: those are only ever offered (`printedNames`). Pure: whoever
// scans gives the names.

import { shape } from "./frontName";
import { lettersApart } from "./gatherLines";

/** One printed line of a front. */
export type FrontLine = { text: string; height: number; y: number };
/** `flavor`: it is as often what another food tastes of ("strawberry" on a yogurt). `said`: other ways it is printed.
 * `also`: those of them in the app's language, which a typed name can begin. */
export type FoodName = {
  name: string;
  item: "food" | "drink";
  said?: readonly string[];
  also?: readonly string[];
  flavor?: true;
  own?: true;
};
/** `line`: the printed words that said so. */
export type NamedFood = { name: string; item: FoodName["item"]; line: string };
/** The foods a front's lines name, the likeliest first. `mend`: a word as the list has it, where that is sure. */
export type FoodNamer = ((lines: readonly FrontLine[]) => readonly NamedFood[]) & {
  mend?: (word: string) => string;
};

/** A word without its accents and its plural: "Cookies" is "cooky", and so is "cookie". */
const stem = (word: string) => {
  const plain = word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (plain.length < 4) return plain;
  return plain
    .replace(/([^s])s$/, "$1")
    .replace(/ie$/, "y")
    .replace(/oe$/, "o");
};
const stems = (text: string) => (text.replaceAll("&", " and ").match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);
/** Of a group's own food, words so short ("of", "no") may be missing from the front. */
const SHORT = 3;

/** A misread word is mended from this many letters. */
const MENDED_FROM = 5;
/** A word misread as no word, as the one listed word that looks like it: "HONEV". Any other stays as it was read. */
function menderOf(listed: readonly FoodName[]) {
  const words = new Set(
    listed.flatMap(({ name, said = [] }) =>
      [name, ...said].flatMap((text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
    ),
  );
  const known = new Set([...words].map(stem));
  const byShape = new Map<string, string[]>();
  for (const word of words)
    if (word.length >= MENDED_FROM) byShape.set(shape(word), [...(byShape.get(shape(word)) ?? []), word]);
  return (word: string) => {
    if (known.has(stem(word))) return word;
    const [only, ...more] = byShape.get(shape(word)) ?? [];
    return only && !more.length ? only : word;
  };
}

type Match = { food: FoodName; at: ReadonlySet<number>; height: number; line: string };

/**
 * `own`: what the group has logged. A name inside a longer one that is there too is no name ("butter" in "peanut
 * butter"); then a food before a flavor, the group's own before the list's, the longer, the larger and the later.
 */
export function foodNamer(listed: readonly FoodName[], own: readonly FoodName[] = []): FoodNamer {
  const byWords = new Map<string, FoodName>();
  let longest = 1;
  for (const food of listed)
    for (const said of [food.name, ...(food.said ?? [])]) {
      const words = stems(said);
      longest = Math.max(longest, words.length);
      if (!byWords.has(words.join(" "))) byWords.set(words.join(" "), food);
    }
  const owned = own.map((food) => {
    const all = stems(food.name);
    const long = all.filter((word) => word.length >= SHORT);
    const flavor = byWords.get(all.join(" "))?.flavor;
    return { food: { ...food, own: true as const, ...(flavor && { flavor }) }, words: long };
  });
  const namer = (lines: readonly FrontLine[]): readonly NamedFood[] => {
    const words = [...lines]
      .sort((a, b) => a.y - b.y)
      .flatMap((line) => stems(line.text).map((word) => ({ word, line })));
    const matchOf = (food: FoodName, places: readonly number[]): Match => ({
      food,
      at: new Set(places),
      height: Math.min(...places.map((at) => words[at]!.line.height)),
      line: [...new Set(places.map((at) => words[at]!.line.text))].join(" "),
    });
    const found: Match[] = [];
    for (let from = 0; from < words.length; from++)
      for (let count = 1; count <= longest && from + count <= words.length; count++) {
        const places = Array.from({ length: count }, (_, i) => from + i);
        const food = byWords.get(places.map((at) => words[at]!.word).join(" "));
        if (food) found.push(matchOf(food, places));
      }
    for (const { food, words: needed } of owned) {
      const places = needed.map((word) => words.findIndex((one) => one.word === word));
      if (places.length && !places.includes(-1)) found.push(matchOf(food, places));
    }
    const inside = (a: Match, b: Match) => b.at.size > a.at.size && [...a.at].every((at) => b.at.has(at));
    const ranked = found
      .filter((one) => !found.some((other) => inside(one, other)))
      .sort(
        (a, b) =>
          Number(!!a.food.flavor) - Number(!!b.food.flavor) ||
          Number(!!b.food.own) - Number(!!a.food.own) ||
          b.at.size - a.at.size ||
          b.height - a.height ||
          // What a thing is stands last ("honey roasted peanuts").
          Math.max(...b.at) - Math.max(...a.at),
      );
    const seen = new Set<string>();
    return ranked.flatMap(({ food, line }) => {
      const key = stems(food.name).join(" ");
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ name: food.name, item: food.item, line }];
    });
  };
  return Object.assign(namer, { mend: menderOf(listed) });
}

/** What stands large on a front and is no name: what it claims, since when, and how it is made, to the line's end. */
const CLAIMS = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:(?:made\s+(?:with|in|from|by)|(?:(?:good|great|excellent)\s+)?source\s+of|net\s+wt|hech[oa]\s+(?:con|en|a)|(?:(?:buena|excelente)\s+)?fuente\s+de)(?![\p{L}\p{N}]).*|(?:since|estd?|established|desde)(?![\p{L}\p{N}])[\s.:]*(?:\d{4})?|(?:great\s+taste|new\s+look|serving\s+suggestion|keep\s+refrigerated|shake\s+well|non[\s-]?gmo|(?:gluten|dairy|fat|sugar)[\s-]free|usda(?:\s+organic)?|family\s+size|sin\s+(?:gluten|az[uú]car)|ag[ií]tese)(?![\p{L}\p{N}]))`,
  "giu",
);
/** What it is sweetened with, at a row's end, its start cut off or not ("REAL CANE SUGAR" read as "EAL CANE SUGAR"). */
const SWEETENED_WITH =
  /(?<![\p{L}\p{N}])(?:(?:with|con)\s+(?:\S+\s+){0,3}(?:sugar|az[uú]car)|(?:(?:real|pure|organic|\p{L}{1,3})\s+)*cane\s+sugar|(?:real|pure|\p{L}{1,3})\s+sugar(?:\s+added)?|az[uú]car\s+de\s+ca[nñ]a)[\s.!*]*$/iu;
/** Long enough to be told with two letters misread; how it is flavored or sweetened goes with it. */
const CLAIM_WORDS = ["handcrafted", "naturally", "artificially", "refrigerate", "artesanal"];
const HOW = /^(?:flavou?red|sweetened)$/i;
/** After a claim's word, these go on with it to the line's end ("handcrafted in small batches"). */
const GOES_ON = /^(?:after|in|with|by|from|en|con)$/i;
/** A row's end that goes on in the next: "good source of", "refrigerate", "no". */
const OPEN =
  /(?<![\p{L}\p{N}])(?:source\s+of|made\s+(?:with|in|from|by)|hech[oa]\s+(?:con|en|a)|fuente\s+de|with|con|no|real|pure|good|great|excellent|buena|excelente)\W*$/iu;
/** Small inside a name; a line that starts or ends with one is only a part of it. */
const SMALL = "and|of|with|the|for|in|y|de|del|con|la|el|en|para";
const IS_SMALL = new RegExp(`^(?:${SMALL})$`, "i");
const IS_PART = new RegExp(String.raw`^(?:&|(?:${SMALL})\s)|(?:&|\s(?:${SMALL}))$`, "i");
/** A claim's own word, up to two letters misread; never a shorter word of its own ("natural"). */
const isClaimWord = (printed: string) => {
  const word = printed.toLowerCase().replace(/[^\p{L}]/gu, "");
  return CLAIM_WORDS.some((claim) => word.length >= claim.length - 1 && lettersApart(word, claim, 2) <= 2);
};
/** A row without its claims; "" where what is left of it is no name. */
function unclaimed(row: string, sweetened: boolean) {
  const claimed = row.replace(CLAIMS, " ");
  const kept = sweetened ? claimed.replace(SWEETENED_WITH, " ") : claimed;
  const words: string[] = [];
  let after = false;
  for (const printed of kept.split(/\s+/)) {
    const word = printed.toLowerCase().replace(/[^\p{L}]/gu, "");
    if (after && GOES_ON.test(word)) break;
    const isClaim = isClaimWord(printed);
    if (!isClaim && !(after && HOW.test(word))) words.push(printed);
    after = isClaim;
  }
  const trimmed = (text: string) => text.replace(/^[\s,.:•|-]+|[\s,.:•|-]+$/gu, "");
  const left = trimmed(words.join(" "));
  // A whole row may be a part of the name ("MACARONI AND"); what a claim left of one is a scrap.
  const isScrap = left !== trimmed(row.split(/\s+/).join(" ")) && IS_PART.test(left);
  return /\p{L}{3}/u.test(left) && !isScrap ? left : "";
}
/** The rows without their claims, one that goes on over two rows cut from both. */
function unclaimedRows(rows: readonly string[], sweetened = true): string[] {
  const left = rows.map((row) => unclaimed(row, sweetened));
  const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
  for (let i = 1; i < rows.length; i++) {
    const over = rows[i - 1]!;
    if (!OPEN.test(over) && !isClaimWord(over.trim().split(/\s+/).at(-1)!)) continue;
    const together = unclaimed(`${over} ${rows[i]!}`, sweetened);
    if (words(together) < words(left[i - 1]!) + words(left[i]!)) [left[i - 1], left[i]] = [together, ""];
  }
  return left;
}
/** What says there is none, or less, of a sugar: no name, though nothing else is there. */
const LESS_SUGAR = /(?<!\p{L})(?:no|low|less|zero|added|with|sin|con)(?!\p{L})/iu;

/** More words than this are a sentence. */
const NAME_WORDS = 6;

/** Words printed in capitals, or all small, as a name is written: "ZINGO SPLASH" is "Zingo Splash". */
function asWritten(printed: string, mend: (word: string) => string) {
  const isSmall = !/\p{Lu}/u.test(printed);
  return printed.replace(/[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu, (word, at: number) => {
    const count = (of: RegExp) => word.match(of)?.length ?? 0;
    const inCapitals = count(/\p{Lu}/gu) > count(/\p{Ll}/gu);
    const mended = mend(word);
    if (mended === word && !inCapitals && !isSmall) return word;
    // "BBQ" is no word to write small.
    if (/^[^\P{Lu}AEIOUY]{3}$/u.test(word)) return word;
    const small = mended.toLowerCase();
    return at > 0 && IS_SMALL.test(small) ? small : small.charAt(0).toUpperCase() + small.slice(1);
  });
}

/**
 * What a front's large rows may call the food, for the person to pick, never to be filled in: the rows together, then
 * each alone, the largest first. `rows`: from the top down.
 */
export function printedNames(
  rows: readonly string[],
  lines: readonly FrontLine[] = [],
  mend: (word: string) => string = (word) => word,
): string[] {
  const squeezed = (text: string) => text.toLowerCase().replace(/\s+/g, "");
  const heightOf = (row: string) =>
    Math.max(
      0,
      ...lines.filter(({ text }) => squeezed(text).includes(squeezed(row))).map((one) => one.height),
    );
  const cut = unclaimedRows(rows);
  // A package of sugar is named by what sweetens any other.
  const left = cut.some(Boolean)
    ? cut
    : unclaimedRows(rows, false).map((name) => (LESS_SUGAR.test(name) ? "" : name));
  const named = left.flatMap((name, i) => (name ? [{ name, height: heightOf(rows[i]!) }] : []));
  const together = named.map(({ name }) => name).join(" ");
  const alone = [...named]
    .sort((a, b) => b.height - a.height)
    .map(({ name }) => name)
    .filter((name) => !IS_PART.test(name));
  const all = [...(together.split(/\s+/).length <= NAME_WORDS ? [together] : []), ...alone];
  return [...new Set(all.filter(Boolean).map((row) => asWritten(row, mend)))];
}
