// What a food is called by the words on its front: the group's own foods and a list of plain names, never the largest
// words as they stand, which are a brand or a slogan. Pure: whoever scans gives the names.

/** One printed line of a front. */
export type FrontLine = { text: string; height: number; y: number };
/** `flavor`: it is as often what another food tastes of ("strawberry" on a yogurt). `said`: other ways it is printed. */
export type FoodName = {
  name: string;
  item: "food" | "drink";
  said?: readonly string[];
  flavor?: true;
  own?: true;
};
/** `line`: the printed words that said so. */
export type NamedFood = { name: string; item: FoodName["item"]; line: string };
/** The foods a front's lines name, the likeliest first. */
export type FoodNamer = (lines: readonly FrontLine[]) => readonly NamedFood[];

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
  return (lines) => {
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
}
