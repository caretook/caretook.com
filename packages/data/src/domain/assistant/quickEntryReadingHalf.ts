import type { VitalType } from "../../db/schema/timeline/vitals";
import type { AmountWord, JoinedAmount } from "./quickEntryFractions";

import { AMOUNT_UNITS } from "./quickEntryDoseWords";
import { AFTER_AMOUNT } from "./quickEntryFractions";
import { IMPLYING_UNITS, isUnitOf, UNIT_WORDS, VALUE_LINKS, VITAL_WORDS } from "./quickEntryVitalWords";

// The half said after a reading's number ("She weighs 172 and a half", "temp 99 1/2"), read with it as one number.
// A dose's half ("one and a half tablets") is `quickEntryFractions`'. Pure; English only.

/** Words that go on after a reading, beside those after any amount (`AFTER_AMOUNT`). */
const AFTER_READING = new Set(
  (
    "fasting resting standing sitting lying over under during since until from is was but or up down right both " +
    "mom dad without wearing dressed clothed barefoot oral orally rectal rectally axillary underarm forehead ear " +
    "still total overall ate drank had felt feels"
  ).split(" "),
);
const WHOSE = new Set(["her", "his", "their", "the", "my"]);
/** The least a number is to be a reading by its unit alone: "172 and a half pounds", never "lost 2 and a half pounds". */
const LEAST_ALONE = 30;

const plain = (raw: string | undefined) => !/[,;:.!?)]$/.test(raw ?? "");

/** The vital whose label ends right before `end`, or starts at `start`: the longest there. */
const labelBefore = (words: readonly string[], end: number) =>
  labelOf((said) => said.every((word, k) => words[end - said.length + k] === word));
const labelAt = (words: readonly string[], start: number) =>
  labelOf((said) => said.every((word, k) => words[start + k] === word));
const labelOf = (fits: (said: readonly string[]) => boolean) =>
  VITAL_WORDS.filter(([said]) => fits(said)).sort(([a], [b]) => b.length - a.length)[0];

/** How many words from `at` on say a half: "and a half", "and half", "and 1/2", "1/2", "½"; none, 0. */
const halfAt = (tokens: readonly AmountWord[], at: number) => {
  const and = /^(?:and|&)$/.test(tokens[at]?.w ?? "") ? 1 : 0;
  const sign = /^(?:½|1[/⁄]2)$/.test(tokens[at + and]?.w ?? "");
  if (sign) return and + 1;
  if (!and) return 0;
  const one = /^(?:an?|one)$/.test(tokens[at + 1]?.w ?? "") ? 1 : 0;
  return tokens[at + 1 + one]?.w === "half" ? 2 + one : 0;
};

/**
 * The readings' numbers with a half among a line's words, each to be read as one: "172.5", its unit joined to it.
 * Where what follows may be what the half is of ("172 and a half sandwich", "… metformin"), the words are one with no number to
 * read, so the line is kept as a note and no number is guessed. `begins`: whether the word there begins something
 * else to log ("gave", "pain"); `takesHalf`: whether a kind of reading can have one (a pulse has none).
 */
export const readingHalves = (
  tokens: readonly AmountWord[],
  begins: (i: number) => boolean,
  takesHalf: (type: VitalType) => boolean,
): JoinedAmount[] => {
  const words = tokens.map((token) => token.w);
  const found: JoinedAmount[] = [];
  for (let i = 0; i < words.length; i++) {
    const said = /^(\d{1,3}(?:,\d{3})+|\d+)(½)?([a-z°/]+)?$/.exec(words[i]!);
    if (!said || (said[3] && !Object.hasOwn(UNIT_WORDS, said[3]))) continue;
    const number = said[1]!.replaceAll(",", "");
    // Its unit may stand before the half: "172 pounds and a half".
    const spaced = !said[2] && !said[3] && Object.hasOwn(UNIT_WORDS, words[i + 1] ?? "") ? 1 : 0;
    const from = i + 1 + spaced;
    const length = said[2] ? 0 : halfAt(tokens, from);
    if (!said[2] && !length) continue;
    const to = from + length;
    const unit = said[3] ?? (spaced ? words[i + 1]! : "");
    // "weight 72, 1/2 tablet": only an "and" goes on past a comma ("172, and a half").
    const comma = tokens.slice(i, from).some((token) => !plain(token.raw));
    if (comma && (!/^(?:and|&)$/.test(words[from]!) || !/[\d\p{L}],$/u.test(tokens[from - 1]!.raw))) continue;
    if (tokens.slice(from, to - 1).some((token) => !plain(token.raw))) continue;

    let before = i;
    while (VALUE_LINKS.has(words[before - 1] ?? "")) before--;
    const label = labelBefore(words, before);
    const next = words[to];
    const ends = next === undefined || !plain(tokens[to - 1]!.raw);
    const after = ends ? undefined : next;
    const written = { from: i, to, w: `${number}.5${unit}` };
    if (!label) {
      const own = unit || after || "";
      const type = Object.hasOwn(IMPLYING_UNITS, own) ? IMPLYING_UNITS[own] : undefined;
      if (type && takesHalf(type) && Number(number) >= LEAST_ALONE) found.push(written);
      continue;
    }
    const [[name], type] = label;
    // "fever 3 and a half" is how bad it is, not a temperature.
    if (!takesHalf(type) || (name === "fever" && Number(number) < LEAST_ALONE)) continue;
    if (unit && !isUnitOf(type, unit)) continue;

    const goesOn = (at: number) => !!labelAt(words, at) || begins(at);
    const joins =
      after === undefined ||
      /^\d/.test(after) ||
      isUnitOf(type, after) ||
      goesOn(to) ||
      AFTER_READING.has(after) ||
      (AFTER_AMOUNT.has(after) && after !== "of" && after !== "de") ||
      (WHOSE.has(after) && (to + 1 === words.length || goesOn(to + 1))) ||
      // "72 and a half an hour ago"; "72 and half an hour ago" may be either.
      (/^an? (?:minute|hour|day|week) ago$/.test(words.slice(to, to + 3).join(" ")) &&
        words[to - 2] !== "and");
    // "72 and a half tablet of metformin", "72, and a half sandwich": the half is plainly something else's.
    const others =
      comma ||
      after === "of" ||
      (after !== undefined &&
        (AMOUNT_UNITS.test(after) || /^(?:hours?|hrs?|minutes?|mins?|past)$/.test(after)));
    if (joins) found.push(written);
    else if (!others) found.push({ from: i, to, w: words.slice(i, to).join(" ") });
    if (joins || !others) i = to - 1;
  }
  return found;
};
