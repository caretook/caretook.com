import { SYMPTOM_NAME } from "./sheetMap";

// How a symptom's name prints beside its square: whole in two lines, or shortened to fit them, so that the next
// square stays clear. Pure: the page measures the letters.

/** A name as it prints: its lines, which read one after the other are its text. */
export type SheetName = readonly string[];

const LINES = 2;
const CUT = "…";

/** `text` in lines no wider than a name's room. A word wider than a line breaks between letters. */
const wrap = (text: string, widthOf: (text: string) => number): string[] => {
  const fits = (line: string) => widthOf(line.trimEnd()) <= SYMPTOM_NAME.width;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/(?<= )/)) {
    if (fits(line + word)) {
      line += word;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (line && !fits(line + letter)) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  return [...lines, line];
};

/** The longest of `tries`, longest first, that two lines hold. */
const longest = (tries: readonly string[], widthOf: (text: string) => number) =>
  tries.map((text) => wrap(text, widthOf)).find((lines) => lines.length <= LINES);

const shortened = (name: string, widthOf: (text: string) => number): SheetName => {
  const words = name.split(" ");
  const letters = [...words[0]!];
  return (
    longest(
      [
        name,
        // Whole words off its end, then letters off the one word left.
        ...words.slice(1).map((_, off) => words.slice(0, words.length - 1 - off).join(" ") + CUT),
        ...letters.slice(1).map((_, off) => letters.slice(0, letters.length - 1 - off).join("") + CUT),
      ],
      widthOf,
    ) ?? [CUT]
  );
};

/** The name by both its ends: its first word and as many of its last ones as fit, at least the last. */
const byItsEnd = (name: string, widthOf: (text: string) => number): SheetName | undefined => {
  const words = name.split(" ");
  const ends = words.slice(1).map((_, i) => words.slice(i + 1).join(" "));
  return longest([...ends.map((end) => `${words[0]} ${CUT} ${end}`), `${CUT} ${words.at(-1)}`], widthOf);
};

/** How many words two names begin with alike. */
const alike = (a: string, b: string) => {
  const [one, other] = [a, b].map((name) => name.toLowerCase().split(" ")) as [string[], string[]];
  const differs = one.findIndex((word, i) => word !== other[i]);
  return differs < 0 ? one.length : differs;
};

/** The name from its `from`th word, the first that tells it from another, after its first word where that fits. */
const byItsOwnWord = (name: string, from: number, widthOf: (text: string) => number) => {
  const words = name.split(" ");
  const own = words
    .slice(from)
    .map((_, off) => words.slice(from, words.length - off).join(" ") + (off ? CUT : ""));
  return longest(
    [...own.map((end) => `${words[0]} ${CUT} ${end}`), ...own.map((end) => `${CUT} ${end}`)],
    widthOf,
  );
};

/**
 * Each name as it prints. Too long for two lines, it loses whole words from its end; names that would then read the
 * same keep their last words instead, the first ones left out between; and where those are the same too, the words
 * from the first that differs. `widthOf`: a text's width in the map's units.
 */
export const sheetNames = (
  names: readonly string[],
  widthOf: (text: string) => number,
): readonly SheetName[] => {
  const whole = names.map((name) => name.replace(/\s+/g, " ").trim());
  /** Each that reads as another does, as `better` has it. */
  const apart = (
    cut: readonly SheetName[],
    better: (name: string, others: readonly string[]) => SheetName | undefined,
  ) => {
    const read = cut.map((lines) => lines.join("").toLowerCase());
    return cut.map((lines, i) => {
      const others = whole.filter((_, j) => j !== i && read[j] === read[i]);
      return others.length ? (better(whole[i]!, others) ?? lines) : lines;
    });
  };
  const byEnds = apart(
    whole.map((name) => shortened(name, widthOf)),
    (name) => byItsEnd(name, widthOf),
  );
  return apart(byEnds, (name, others) =>
    byItsOwnWord(name, Math.max(...others.map((other) => alike(name, other))), widthOf),
  );
};
