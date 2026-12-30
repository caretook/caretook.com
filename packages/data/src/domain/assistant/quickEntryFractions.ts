import { AMOUNT_UNITS } from "./quickEntryDoseWords";
import { spelledNumber } from "./quickEntryNumberWords";
import { VITAL_WORDS } from "./quickEntryVitalWords";

// A dose's amount with a fraction in it, said in several words: "1 1/2", "1½", "one and a half", "a quarter
// of a", "a tablet and a half", and in Spanish "una y media", "una tableta y media". Read as one number, so no
// part of it is ever taken for the whole amount. Only a dose's: a unit it is counted in stands with it, or a
// known medication does. Any other number with a half ("172 and a half") is left as it was. Pure.

/** A word as the parser reads it: as typed, and lowercase with its punctuation trimmed. */
export type AmountWord = { raw: string; w: string };
/** Words `from` up to `to` that are one amount, and what they read as: "1.5", "half", or with its unit "1.5tablet". */
export type JoinedAmount = { from: number; to: number; w: string };

type Run = { value: number; length: number };

/** A fraction written as one sign, with what it is. */
export const GLYPHS: Partial<Record<string, number>> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
};
const GLYPH = Object.keys(GLYPHS).join("");
/** Words that end where a token does ("a half-hour" is a time), or before a unit joined to them ("a half-tablet"). */
const said = (words: string) =>
  new RegExp(String.raw`^${words}(?:(?!\S)|(?=-(?:tab(?:let)?|pill|cap(?:sule)?|dose)s?(?!\S)))`);
/** Fractions in words, the longest first. "a" and "one" only lead one: "a half", "one quarter". */
const FRACTION_WORDS: [RegExp, number][] = [
  [said(String.raw`(?:three|3) quarters`), 3 / 4],
  [said(String.raw`tres cuartos`), 3 / 4],
  [said(String.raw`(?:two|2) thirds`), 2 / 3],
  [said(String.raw`(?:(?:an?|one|1) )?half`), 1 / 2],
  [said(String.raw`(?:(?:an?|one|1) )?quarter`), 1 / 4],
  [said(String.raw`(?:an?|one|1) third`), 1 / 3],
  [said(String.raw`medi[ao]`), 1 / 2],
  [said(String.raw`un cuarto`), 1 / 4],
];
const SPANISH_NUMBERS: Partial<Record<string, number>> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
};
const JOINS = new Set(["and", "y", "&", "+", "plus"]);
/** The most of a counted unit one dose holds: "172 and a half tablet" is a reading, then half a tablet. */
const MOST_COUNTED = 20;
const MEASURED = /^(?:mg|mcg|g|mls?|mils|cc|milligrams?|micrograms?|grams?|millilit(?:er|re)s?|units?)$/;
/** Words that may follow an amount said without its unit, or after it: any other may be what the half is of. */
export const AFTER_AMOUNT: ReadonlySet<string> = new Set(
  (
    "of de at for with by this in on to po today tonight yesterday last just now after before because given " +
    "taken around about as and then so when while again already too more extra mas más per every she he they i we"
  ).split(" "),
);
/** Words that go on after "a half of it", telling when or why the dose was given. */
const GOES_ON = new Set(
  "at with today tonight yesterday last this just now after before because for around about when while again".split(
    " ",
  ),
);
/** Words that say no dose was given: "half of it was not taken", "half of it wasn't". */
const NOT = /^(?:not?|never|none|without|cannot|\p{L}+n['’]t|(?:did|was|do|wo|is|could|would|has|have)nt)$/u;
/** What became of a part of a dose that wasn't taken: "half of it was spat out", "half of it fell". */
const LOST =
  /^(?:spat|spit|spits|spilled|spilt|dropped|fell|fallen|lost|left|wasted|vomited|threw|thrown|came|refused|remains?|remaining|missed|stuck|went|crumbled|dribbled|leaked)$/;
/** Words between "of" and the medication: "one and a half of her metformin". */
const WHOSE = new Set(["the", "her", "his", "my", "their"]);

const slashed = (w: string | undefined) => {
  const m = w ? /^(\d)[/⁄](\d)$/.exec(w) : null;
  const value = m && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 0;
  return value > 0 && value < 1 ? value : null;
};

const fractionAt = (words: readonly string[], i: number): Run | null => {
  const w = words[i];
  if (w === undefined) return null;
  const sign = GLYPHS[w] ?? slashed(w);
  if (sign) return { value: sign, length: 1 };
  const ahead = words.slice(i, i + 2).join(" ");
  for (const [said, value] of FRACTION_WORDS) {
    const m = said.exec(ahead);
    if (m) return { value, length: m[0].split(" ").length };
  }
  return null;
};

const STUCK_PART = new RegExp(`^(?:(\\d{1,3})?([${GLYPH}])|(?:(\\d{1,3})-)?(\\d[/⁄]\\d))(\\p{L}+)$`, "u");
/** A fraction stuck to its unit, with its whole number or not: "1½tsp", "1/2tablets", "1-1/2tabs". */
const stuckPart = (w: string | undefined) => {
  const m = STUCK_PART.exec(w ?? "");
  const part = m && (GLYPHS[m[2] ?? ""] ?? slashed(m[4]));
  return part && isUnit(m[5]) ? { value: Number(m[1] ?? m[3] ?? 0) + part, unit: m[5]! } : null;
};

const numberAt = (words: readonly string[], i: number): Run | null => {
  const w = words[i] ?? "";
  if (/^\d{1,3}$/.test(w)) return { value: Number(w), length: 1 };
  const spanish = SPANISH_NUMBERS[w];
  if (spanish) return { value: spanish, length: 1 };
  const spelled = spelledNumber(words, i);
  return spelled && spelled.value > 0 ? spelled : null;
};

const MIXED = new RegExp(`^(\\d{1,3})(?:-?([${GLYPH}])|-(\\d/\\d))$`);
/** A whole number and its fraction: "1 1/2", "one and a half", "1½", "1-1/2"; in words only after an "and". */
export const mixedAt = (words: readonly string[], i: number): Run | null => {
  const one = MIXED.exec(words[i] ?? "");
  if (one) {
    const part = GLYPHS[one[2] ?? ""] ?? slashed(one[3]);
    return part ? { value: Number(one[1]) + part, length: 1 } : null;
  }
  // "one-and-a-half".
  const hyphened = /^([a-z\d]+)-and-(?:a|one)-half$/.exec(words[i] ?? "");
  const count = hyphened && numberAt([hyphened[1]!], 0);
  if (count) return { value: count.value + 1 / 2, length: 1 };
  const whole = numberAt(words, i);
  if (!whole) return null;
  const and = JOINS.has(words[i + whole.length] ?? "") ? 1 : 0;
  const at = i + whole.length + and;
  const part = fractionAt(words, at);
  // "1 and a half-tablets": its unit is in the word, and stays as typed.
  if (!part || /^half-/.test(words[at + part.length - 1]!) || (!and && /^\p{L}/u.test(words[at]!)))
    return null;
  return { value: whole.value + part.value, length: whole.length + and + part.length };
};

/** Whether words say only such an amount, no unit with it: "1 and a half", "½". */
export const isAmountAlone = (words: readonly string[]) =>
  words.length > 0 && (mixedAt(words, 0) ?? fractionAt(words, 0))?.length === words.length;

/** A part of one, said or written: "half", "1/2", "1½", "cuarto". */
export const PART_WORD = new RegExp(
  `^(?:half|halves|quarters?|thirds?|medi[ao]s?|cuartos?|\\d[/⁄]\\d|\\d*[${GLYPH}])$`,
);

/**
 * Whether the part said before `to` is a clock time's: "a quarter after 8", "half past six". A range goes on
 * with a number and its unit ("half to 1 tablet").
 */
export const isClockPart = (words: readonly string[], to: number) =>
  ((words[to - 1] === "half" && words[to] === "past") ||
    (words[to - 1] === "quarter" && /^(?:past|after|to|til|till|before|of)$/.test(words[to] ?? ""))) &&
  (/^(?:noon|midnight)$/.test(words[to + 1] ?? "") ||
    (!!numberAt(words, to + 1) && !isUnit(words[to + 1 + numberAt(words, to + 1)!.length])));

/** One unit's short and long words alike: "tab" and "tablets" are one unit, "tablet" and "ml" two. */
const UNIT_STEMS: Partial<Record<string, string>> = {
  tab: "tablet",
  cap: "capsule",
  tsp: "teaspoon",
  tbsp: "tablespoon",
  gtt: "drop",
  mil: "ml",
  cc: "ml",
};
const unitStem = (unit: string) => {
  const one = unit.replace(/^patches$/, "patch").replace(/s$/, "");
  return UNIT_STEMS[one] ?? one.replace(/^millilit(?:er|re)$/, "ml").replace(/^milligram$/, "mg");
};

const isUnit = (w: string | undefined) => w !== undefined && AMOUNT_UNITS.test(w);
const fits = (value: number, unit: string) => value <= MOST_COUNTED || MEASURED.test(unit);
/** The number as the parser reads one; a half and a quarter alone keep their word, which it reads as a part. */
const written = (value: number) =>
  value === 1 / 2 ? "half" : value === 1 / 4 ? "quarter" : String(Math.round(value * 1000) / 1000);

/**
 * The amounts with a fraction among a part's words, each to be read as one. `isName`: whether the word at an
 * index names a known medication, which a count without a unit must stand beside; `keeps`: whether the number
 * there is something else's own: a clock hour ("at 8 and a half tablet"), a symptom's score, the name's
 * ("omega 3 1/2") or its strength ("lisinopril 10 1/2").
 */
export const joinedAmounts = (
  tokens: readonly AmountWord[],
  isName: (i: number) => boolean = () => false,
  keeps: (i: number) => boolean = () => false,
): JoinedAmount[] => {
  const words = tokens.map((token) => token.w);
  /** Whether a mark of punctuation parts the words: "metformin 1, half a banana" is two things. */
  const parted = (from: number, to: number) =>
    tokens.slice(from, to - 1).some((token) => /[,;:.!?)]$/.test(token.raw));
  const ends = (to: number) => {
    if (to >= words.length || /[,;:.!?)]$/.test(tokens[to - 1]!.raw)) return true;
    // "one and a half an hour ago".
    if (/^an? (?:minute|hour|day|week) ago$/.test(words.slice(to, to + 3).join(" "))) return true;
    // "one and a half ten minutes ago": another number starts something new, unless it has a dose's unit.
    const next = /^\d+$/.test(words[to]!) ? { length: 1 } : numberAt(words, to);
    if (next) return !isUnit(words[to + next.length]) && !JOINS.has(words[to + next.length] ?? "");
    // "one and a half, her pulse is 68", "… pain four": a reading or a score begins.
    const whose = WHOSE.has(words[to]!) ? to + 1 : to;
    if (VITAL_WORDS.some(([said]) => said[0] === words[whose])) return true;
    if (words[whose] === "pain" && [1, 2, 3].some((d) => numberAt(words, whose + d))) return true;
    if (/^(?:@|like|maybe|\d{1,2}(?::?\d\d)?[ap]m)$/.test(words[to]!)) return true;
    if (words[to] !== "of" && words[to] !== "de") return AFTER_AMOUNT.has(words[to]!);
    // "a tablet and a half of it", never "… of her lunch": that half is no dose.
    const of = to + (WHOSE.has(words[to + 1] ?? "") ? 2 : 1);
    if (of >= words.length || !(isName(of) || /^(?:it|them|these|those)$/.test(words[of]!))) return false;
    // "and half of it was spat out", "and half of it is in the cup": what became of a part of it, never more given.
    if (/[,;:.!?)]$/.test(tokens[of]!.raw) || of + 1 === words.length) return true;
    const rest = words.slice(of + 1);
    if (/^(?:was |were )?(?:given|taken)\b/.test(rest.join(" "))) return !rest.some((w) => NOT.test(w));
    // "a tablet and a half of metformin in applesauce": named here first, the half is of the dose itself.
    const first = isName(of) && !words.slice(0, to).some((_, k) => isName(k));
    if (first) return !rest.slice(0, 4).some((w) => LOST.test(w) || NOT.test(w));
    return GOES_ON.has(rest[0]!) && !rest.some((w) => LOST.test(w) || NOT.test(w));
  };
  /**
   * Whether the part of one ending before `to` is a time's: "and half an hour ago", "and a quarter to 8". "A half
   * an hour ago" is a half, an hour ago.
   */
  const isTimes = (to: number) =>
    isClockPart(words, to) ||
    (/^(?:half|quarter)$/.test(words[to - 1]!) &&
      !/^(?:an?|one)$/.test(words[to - 2] ?? "") &&
      /^an? (?:minute|hour|day|week)$/.test(words.slice(to, to + 2).join(" ")));
  const besideName = (from: number, to: number) => {
    let next = to;
    if (words[next] === "of") next++;
    if (WHOSE.has(words[next] ?? "")) next++;
    if (next < words.length && isName(next)) return true;
    return from > 0 && isName(from - 1) && ends(to);
  };

  const found: JoinedAmount[] = [];
  for (let i = 0; i < words.length; i++) {
    const add = (length: number, w: string) => {
      found.push({ from: i, to: i + length, w });
      i += length - 1;
    };
    const w = words[i]!;
    const own = keeps(i);
    // "1½tsp", "1/2tablet", and after its whole number "1 1/2tablets".
    const stuck = stuckPart(w);
    if (stuck) {
      add(1, `${stuck.value}${stuck.unit}`);
      continue;
    }
    const lead = own ? null : numberAt(words, i);
    if (lead) {
      const at = i + lead.length + (JOINS.has(words[i + lead.length] ?? "") ? 1 : 0);
      const tail = stuckPart(words[at]);
      if (tail && tail.value < 1 && fits(lead.value, tail.unit) && !parted(i, at + 1)) {
        add(at + 1 - i, `${lead.value + tail.value}${tail.unit}`);
        continue;
      }
    }
    // ".5 tablet".
    if (/^\.\d+$/.test(w) && isUnit(words[i + 1])) {
      add(1, `0${w}`);
      continue;
    }
    // "a tablet and a half", "2 tablets and a half", "una tableta y media".
    const count = /^an?$/.test(w) ? { value: 1, length: 1 } : numberAt(words, i);
    // "1 full tablet and a half", "one whole tablet and a half".
    const full = count && /^(?:full|whole)$/.test(words[i + count.length] ?? "") ? 1 : 0;
    const whole = count && { value: count.value, length: count.length + full };
    const unit = whole ? words[i + whole.length] : undefined;
    if (
      !own &&
      whole &&
      isUnit(unit) &&
      fits(whole.value, unit!) &&
      JOINS.has(words[i + whole.length + 1] ?? "")
    ) {
      const part = fractionAt(words, i + whole.length + 2);
      // The unit may be said again: "1 tablet and 1/2 tablet".
      const second = part ? words[i + whole.length + 2 + part.length] : undefined;
      const again = isUnit(second) ? 1 : 0;
      const same = !again || unitStem(second!) === unitStem(unit!);
      const length = whole.length + 2 + (part?.length ?? 0) + again;
      // "metformin 1 tablet and a half of lisinopril": the half is the other one's.
      const joiner =
        /^(?:with|plus|and|gave|&|\+)$/.test(words[i - 1] ?? "") || /[,;]$/.test(tokens[i - 1]?.raw ?? "");
      const named = !joiner && words.slice(0, i).some((_, k) => isName(k));
      const others = named && words[i + length] === "of" && besideName(i + 1, i + length);
      if (part && same && !others && !isTimes(i + length) && ends(i + length) && !parted(i, i + length)) {
        add(length, `${written(whole.value + part.value)}${unit}`);
        continue;
      }
    }
    // "1½" and "1-1/2" are one word: no clock hour or score is written so.
    const mixed = own && /^\d+$|^\p{L}+$/u.test(w) ? null : mixedAt(words, i);
    if (mixed && !parted(i, i + mixed.length) && !isTimes(i + mixed.length)) {
      const to = i + mixed.length;
      const next = words[to];
      // "1 1/2 500 mg tablets": the tablets' strength stands between.
      const strength = /^\d[\d,.]*(?:mg|mcg|g)$/.test(next ?? "")
        ? 1
        : /^\d[\d,.]*$/.test(next ?? "") && MEASURED.test(words[to + 1] ?? "")
          ? 2
          : 0;
      const counted = words[to + strength];
      if (
        (isUnit(counted) && fits(mixed.value, counted!)) ||
        (mixed.value <= MOST_COUNTED && besideName(i, to))
      ) {
        add(mixed.length, written(mixed.value));
        continue;
      }
    }
    // A number in Spanish, which the parser has no words for: "dos tabletas".
    if (!own && SPANISH_NUMBERS[w] && isUnit(words[i + 1])) {
      add(1, String(SPANISH_NUMBERS[w]));
      continue;
    }
    // A part of one: "a quarter of a tablet", "one half tablet", "three quarters of a tablet", "media tableta".
    const part = fractionAt(words, i);
    if (!part) continue;
    // "a half-capsule": the unit in the word is the amount's.
    const joined = /-(\p{L}+)$/u.exec(words[i + part.length - 1]!)?.[1];
    if (joined && isUnit(joined) && !parted(i, i + part.length)) {
      add(part.length, `${Math.round(part.value * 1000) / 1000}${joined}`);
      continue;
    }
    let to = i + part.length;
    if (/^(?:of|de)$/.test(words[to] ?? "")) to++;
    if (/^(?:an?|one|una?)$/.test(words[to] ?? "")) to++;
    const alone = i + part.length;
    if (isUnit(words[to]) && !parted(i, to)) {
      // "half a tablet", "1/2 tablet" and "½ tablet" are read as they are.
      const read = /^(?:half|½|\d\/\d)$/.test(w) && (to === alone || (w === "half" && to === alone + 1));
      if (!read) add(to - i, written(part.value));
    } else if (
      !slashed(w) &&
      !isClockPart(words, alone) &&
      !parted(i, alone) &&
      besideName(i, alone) &&
      w !== "half" &&
      w !== "½"
    )
      add(part.length, written(part.value));
  }
  return found;
};
