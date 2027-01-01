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

/** A name's words, to compare whatever their case. */
const wordsOf = (name: string) => name.toLowerCase().split(" ");
/** Whether `words` stand in `name` in their order: cut to them, it could be either's. */
const holds = (name: readonly string[], words: readonly string[]) => {
  let at = 0;
  for (const word of name) if (word === words[at]) at += 1;
  return at === words.length;
};

/** Words `from` to before `to`, and what was left out round them. */
type Run = readonly [from: number, to: number];
const cutTo = (words: readonly string[], runs: readonly Run[]) => {
  const parts = runs.flatMap(([from, to], i) => [
    ...(from > (runs[i - 1]?.[1] ?? 0) ? [CUT] : []),
    words.slice(from, to).join(" "),
  ]);
  return parts.join(" ") + (runs.at(-1)![1] < words.length ? CUT : "");
};

/**
 * The name cut to words that no other name has in that order: from the word that tells it from the most alike, else
 * from another that differs, else two such words; after its first word where that fits. Undefined when none fits.
 */
const byItsOwnWords = (name: string, others: readonly string[], widthOf: (text: string) => number) => {
  const words = name.split(" ");
  const own = wordsOf(name);
  const rest = others.map(wordsOf).filter((other) => other.join(" ") !== own.join(" "));
  const firsts = rest.map((other) => own.findIndex((word, i) => word !== other[i])).filter((at) => at >= 0);
  const differing = [...new Set(firsts)].sort((a, b) => b - a);
  const isOwn = (runs: readonly Run[]) => {
    const kept = runs.flatMap(([from, to]) => own.slice(from, to));
    return !rest.some((other) => holds(other, kept));
  };
  const alone = differing.map((from) =>
    words.slice(from).map((_, off): Run[] => [[from, words.length - off]]),
  );
  const two = differing.flatMap((second) =>
    differing
      .filter((first) => first < second)
      .map((first): Run[][] => [
        [
          [first, first + 1],
          [second, second + 1],
        ],
      ]),
  );
  for (const tries of [...alone, ...two]) {
    const all = [
      ...tries.filter(([run]) => run![0] > 0).map((runs): Run[] => [[0, 1], ...runs]),
      ...tries,
    ].filter(isOwn);
    const lines = longest(
      all.map((runs) => cutTo(words, runs)),
      widthOf,
    );
    if (lines) return lines;
  }
  return undefined;
};

/**
 * Each name as it prints. Too long for two lines, it loses whole words from its end; names that would then read the
 * same keep their last words instead, the first ones left out between; and where those are the same too, words that
 * none of the others has. `widthOf`: a text's width in the map's units.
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
    return cut.map((lines, i) =>
      read.some((one, j) => j !== i && one === read[i])
        ? (better(
            whole[i]!,
            whole.filter((_, j) => j !== i),
          ) ?? lines)
        : lines,
    );
  };
  const byEnds = apart(
    whole.map((name) => shortened(name, widthOf)),
    (name) => byItsEnd(name, widthOf),
  );
  return apart(byEnds, (name, others) => byItsOwnWords(name, others, widthOf));
};
