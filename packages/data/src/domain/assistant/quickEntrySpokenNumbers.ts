import { spelledNumber } from "./quickEntryNumberWords";

// A line's numbers said in words, as the digits they stand for: "seventy two" is 72, "at seven thirty" 730,
// "pulse one ten" 110, "ninety nine point one" 99.1. So what a number beside a dose may be is asked once, of
// digits, however the number was said. Pure; English only.

type Word = { raw: string; w: string };

/** A small number in words stays: it may be a count ("two of the lasix"), and is read as one. */
const MOST_COUNT = 4;
const TIME_UNIT = /^(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)$/;
const LINKS = /^(?:is|was|at|of|about|around|now|reads?|reading)$/;

/** A number at `i`: spelled out, or already digits. */
const numberFrom = (words: readonly string[], i: number) =>
  /^\d+$/.test(words[i] ?? "") ? { value: Number(words[i]), length: 1 } : spelledNumber(words, i);

/**
 * The words with each number said in words as one word of digits, and where each word went (`at`). `apart`: whether
 * two neighbours belong to different things (a dose's count and a time), never to one number. `leads`: whether the
 * word at an index leads an hour or a reading, whose number is said in two halves ("one thirty").
 */
export const spokenAsDigits = (
  tokens: readonly Word[],
  { apart, leads }: { apart: (a: number, b: number) => boolean; leads: (i: number) => boolean },
): { tokens: Word[]; at: number[] } | null => {
  const words = tokens.map((token) => token.w);
  const together = (from: number, to: number) => {
    for (let k = from + 1; k < to; k++)
      if (apart(k - 1, k) || /[,;.!?]$/.test(tokens[k - 1]!.raw)) return false;
    return true;
  };
  const isLed = (i: number) => {
    let k = i - 1;
    while (LINKS.test(words[k] ?? "") && !leads(k)) k--;
    return k >= 0 && leads(k);
  };
  const runAt = (i: number): { said: string; length: number } | null => {
    const whole = numberFrom(words, i);
    // "seventy, two": the first word is a number of its own.
    const first = whole && !together(i, i + whole.length) ? numberFrom([words[i]!], 0) : whole;
    if (!first) return null;
    let { length } = first;
    let said = String(first.value);
    // "seven thirty", "nine oh five", "one eighteen": hours and minutes, or hundreds and the rest.
    const oh = /^(?:oh|o)$/.test(words[i + length] ?? "") ? 1 : 0;
    const second = first.value > 0 && first.value < 30 ? numberFrom(words, i + length + oh) : null;
    const fits = second && (oh ? second.value < 10 : second.value >= 10 && second.value < 100);
    const to = second ? i + length + oh + second.length : i;
    if (
      fits &&
      together(i, to) &&
      !TIME_UNIT.test(words[to] ?? "") &&
      (first.value > MOST_COUNT || isLed(i)) &&
      !/^\d/.test(words[i]!)
    ) {
      said += String(second.value).padStart(2, "0");
      length = to - i;
    }
    // "ninety nine point one".
    if (words[i + length] === "point") {
      let k = i + length + 1;
      let decimals = "";
      for (let n = numberFrom(words, k); n && n.value < 10; n = numberFrom(words, k)) {
        decimals += String(n.value);
        k += n.length;
      }
      if (decimals && together(i, k)) return { said: `${said}.${decimals}`, length: k - i };
    }
    return { said, length };
  };

  const read: Word[] = [];
  const at: number[] = [];
  let changed = false;
  for (let i = 0; i < words.length;) {
    const run = runAt(i);
    const digits = run && (run.length > 1 || (Number(run.said) > MOST_COUNT && !/^\d/.test(words[i]!)));
    const length = digits ? run.length : 1;
    if (digits) {
      const end = /[,;:.!?)]*$/.exec(tokens[i + length - 1]!.raw)![0];
      read.push({ raw: run.said + end, w: run.said });
      changed = true;
    } else read.push(tokens[i]!);
    for (let k = 0; k < length; k++) at.push(read.length - 1);
    i += length;
  }
  return changed ? { tokens: read, at } : null;
};
