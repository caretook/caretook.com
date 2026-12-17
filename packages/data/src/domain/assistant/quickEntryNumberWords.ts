// Whole numbers spelled out in words ("eight", "twenty one", "forty-five",
// "a hundred and twenty"), read from a line's words (lowercase, punctuation
// trimmed). Pure and client-safe; English only. Digits aren't read here.

/** A number read from a run of words, and how many words it took. */
export type NumberWords = { value: number; length: number };

const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const digit = (word: string | undefined) => {
  const n = word === undefined ? undefined : UNITS[word];
  return n !== undefined && n >= 1 && n <= 9 ? n : null;
};

/**
 * A number from 0 to 99 starting at word `i`: "seven", "nineteen", "forty",
 * "forty five" (two words) or "forty-five" (one). Null when the word isn't one.
 */
export const spelledUnder100 = (words: readonly string[], i: number): NumberWords | null => {
  const word = words[i];
  if (word === undefined) return null;
  const hyphen = /^([a-z]+)-([a-z]+)$/.exec(word);
  if (hyphen) {
    const tens = TENS[hyphen[1]!];
    const unit = digit(hyphen[2]);
    return tens !== undefined && unit !== null ? { value: tens + unit, length: 1 } : null;
  }
  if (word in UNITS) return { value: UNITS[word]!, length: 1 };
  const tens = TENS[word];
  if (tens === undefined) return null;
  const unit = digit(words[i + 1]);
  return unit === null ? { value: tens, length: 1 } : { value: tens + unit, length: 2 };
};

/** Below a thousand: "three hundred", "a hundred and twenty", "five hundred fifty", or under a hundred. */
const belowThousand = (words: readonly string[], i: number): NumberWords | null => {
  const lead =
    words[i] === "a" && words[i + 1] === "hundred" ? { value: 1, length: 1 } : spelledUnder100(words, i);
  if (!lead) return null;
  if (words[i + lead.length] !== "hundred" || lead.value < 1 || lead.value > 9) return lead;
  const length = lead.length + 1;
  const and = words[i + length] === "and" ? 1 : 0;
  const rest = spelledUnder100(words, i + length + and);
  if (rest && rest.value > 0)
    return { value: lead.value * 100 + rest.value, length: length + and + rest.length };
  return { value: lead.value * 100, length };
};

/**
 * A whole number spelled out, starting at word `i`, up to 999,999: "eight",
 * "twenty one", "a hundred and twenty", "two thousand five hundred". "a" is
 * one only before "hundred" or "thousand". Null when the words aren't one.
 */
export const spelledNumber = (words: readonly string[], i: number): NumberWords | null => {
  const thousands =
    words[i] === "a" && words[i + 1] === "thousand" ? { value: 1, length: 1 } : belowThousand(words, i);
  if (!thousands) return null;
  if (words[i + thousands.length] !== "thousand" || thousands.value < 1) return thousands;
  const length = thousands.length + 1;
  const and = words[i + length] === "and" ? 1 : 0;
  const rest = belowThousand(words, i + length + and);
  if (rest && rest.value > 0)
    return { value: thousands.value * 1000 + rest.value, length: length + and + rest.length };
  return { value: thousands.value * 1000, length };
};
