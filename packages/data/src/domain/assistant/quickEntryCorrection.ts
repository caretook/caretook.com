import type { TimeSpec } from "./quickEntryTime";

import { spelledNumber } from "./quickEntryNumberWords";
import { findTime } from "./quickEntryTime";
import { IMPLYING_UNITS, UNIT_WORDS, VITAL_WORDS } from "./quickEntryVitalWords";

// A line's self-corrections ("cough is 3 no sorry 4", "Metformin refused at
// 12:30, I mean 12:15", "Donepezil taken, no, she refused it"), settled
// before the line is split: the value said after the correction takes the
// place of the one of its kind before it (a number, time, status, medication,
// symptom, side of the body, blood pressure, or an am or pm alone), and is not read again on its own.
// Pure and client-safe; English only. The parser (quickEntry.ts) runs it.

/**
 * What kind of value a run of words is. A bare number can be several. `symptom`: a word for something
 * felt ("nausea"); `side`: a side of the body ("left", "r"); `pressure`: a whole blood pressure ("130 over 80").
 */
type Kind = "severity" | "amount" | "time" | "number" | "pressure" | "status" | "name" | "symptom" | "side";

type Word = { w: string; start: number; end: number };
/**
 * `hhmm`: four digits that read as a 24-hour time ("1200"). An amount's number
 * ends at `numberTo` before its unit or medication ("10 mg", "two metformin"),
 * or is run together with its `unit` ("500mg").
 */
type Value = {
  kind: Kind;
  from: number;
  to: number;
  n?: number;
  clock?: boolean;
  hhmm?: boolean;
  numberTo?: number;
  unit?: string;
  /** What an amount counts: a unit ("10 mg", "500mg") or a medication ("two metformin"). */
  measure?: "unit" | "name";
  /** An hour on the 24-hour clock said in words ("twenty two hundred"), which needs its "at". */
  hour24?: boolean;
  /** A time that took the number before its part of day as its hour ("ten this morning"). */
  hourWord?: boolean;
};

/**
 * How sure a phrase is to take back what came before. Either way only a
 * value after it is put right ("i mean fair" changes nothing). `sure`: one it
 * can't place keeps the line a note. `maybe`: only a value with one of its
 * kind before it in the sentence, ending its clause ("so sorry all", "no
 * appetite" and "no 8pm dose" change nothing).
 */
type Strength = "sure" | "maybe";

/**
 * `names: false`: no medication after it takes one's place. `setOff`: a correction only after a mark of
 * punctuation ("…, wait, it was 9"; not "she had to wait"). `pause`: said as the person looks again, so it may
 * take back the sentence before ("Tylenol at 3. Hang on. It was 2:30").
 */
type Marker = {
  words: readonly string[];
  strength: Strength;
  names?: false;
  setOff?: true;
  pause?: true;
};

const MARKERS: readonly Marker[] = [
  ...[
    ["no", "sorry"],
    ["no", "i'm", "sorry"],
    ["no", "wait"],
    ["wait", "no"],
    ["i", "mean"],
    ["i", "meant"],
    ["scratch", "that"],
    ["correction"],
    ["i", "misspoke"],
    ["let", "me", "correct", "that"],
    ["let", "me", "fix", "that"],
    ["pardon", "me"],
    ["beg", "pardon"],
    ["beg", "your", "pardon"],
    ["make", "that"],
  ].map((words) => ({ words, strength: "sure" as const })),
  ...[
    ["meant", "to", "say"],
    ["meant"],
    ["i'm", "sorry"],
    ["sorry"],
    ["oops"],
    ["whoops"],
    ["typo"],
    ["excuse", "me"],
    ["nope"],
    ["actually"],
  ].map((words) => ({ words, strength: "maybe" as const })),
  // "no lisinopril" says none was given, never that it was another medication.
  { words: ["no"], strength: "maybe" as const, names: false as const },
  ...[
    ["wait"],
    ["hang", "on"],
    ["hold", "on"],
    ["let", "me", "look", "again"],
    ["let", "me", "check", "again"],
    ["let", "me", "check"],
  ].map((words) => ({ words, strength: "maybe" as const, setOff: true as const, pause: true as const })),
  { words: ["well"], strength: "maybe" as const, setOff: true as const },
].sort((a, b) => b.words.length - a.words.length);

/** Words between a correction and its value ("no, she refused it", "make that a 5"). */
const FILLERS = new Set([
  "a",
  "an",
  "the",
  "uh",
  "um",
  "er",
  "no",
  "it",
  "it's",
  "its",
  "was",
  "is",
  "he",
  "she",
  "he's",
  "she's",
  "says",
  "saying",
  "that",
  "should",
  "be",
  "i",
  "her",
  "his",
  "wait",
  "sorry",
  "i'm",
  "typo",
]);
const MAX_FILLERS = 4;
/** Words that only hedge the value after a correction ("actually just one", "no, more like 11"). */
const HEDGES: readonly (readonly string[])[] = [["just"], ["only"], ["more", "like"], ["closer", "to"]];
const hedgeAt = (words: readonly string[], i: number) =>
  HEDGES.find((hedge) => hedge.every((w, k) => words[i + k] === w))?.length ?? 0;

/** Words that say someone said the "no" after them: "she said no". */
const SAID = new Set(["say", "says", "said", "saying"]);

/**
 * What trails off before a correction (", uh", " no"), dropped with it. One mark at a time:
 * a `+` inside the repeat takes exponential time on a long run of dashes.
 */
const TRAILING_FILLERS = /(?:[\s,:;—–-]|\b(?:uh|um|er|oh|no|wait|sorry|so)\b)+$/i;

const UNITS = new Set([
  "tab",
  "tabs",
  "tablet",
  "tablets",
  "pill",
  "pills",
  "cap",
  "caps",
  "capsule",
  "capsules",
  "mg",
  "mgs",
  "milligram",
  "milligrams",
  "mcg",
  "ml",
  "mls",
  "milliliter",
  "milliliters",
  "cc",
  "drop",
  "drops",
  "puff",
  "puffs",
  "unit",
  "units",
  "tsp",
  "tbsp",
  "teaspoon",
  "teaspoons",
  "spoon",
  "spoons",
  "patch",
  "patches",
  "spray",
  "sprays",
]);

/** A side of the body ("left knee", "r leg"). */
const SIDES = new Set(["left", "right", "l", "r", "lt", "rt"]);
/** "right now", "right away", "left at noon": no side. */
const NOT_A_SIDE_AFTER = new Set([
  "now",
  "away",
  "after",
  "before",
  "there",
  "here",
  "then",
  "back",
  "on",
  "as",
  "when",
  "so",
  "ok",
  "okay",
  "off",
  "in",
  "at",
  "to",
  "with",
  "for",
  "of",
]);
/** Words before a symptom that keep it a symptom's whole name ("has nausea"; not "back pain"). */
const BEFORE_A_SYMPTOM = new Set([
  "has",
  "had",
  "have",
  "having",
  "feels",
  "feeling",
  "felt",
  "with",
  "of",
  "c/o",
]);
const MERIDIEM = /^(?:am|pm|a\.m|p\.m)$/;
const JOINED_MERIDIEM = /^\d{1,2}(?::\d{2})?(am|pm|a\.m|p\.m)$/;
const BREAKS = ["and", "then", "&", "+"];

/** How a dose went, when it was given. */
const GIVEN_WORDS = ["given", "gave", "gvn", "taken", "took"];
const GIVEN = new Set(GIVEN_WORDS);
/** How a dose went, said one way or another ("not given", "didn't give", "refused"). */
const STATUSES: readonly (readonly string[])[] = [
  ["not", "given"],
  ["not", "taken"],
  ["not", "gvn"],
  ["didn't", "give"],
  ["didnt", "give"],
  ["did", "not", "give"],
  ["wasn't", "given"],
  ["was", "not", "given"],
  ...GIVEN_WORDS.map((w) => [w]),
  ["skipped"],
  ["skip"],
  ["held"],
  ["missed"],
  ["refused"],
];

/** Which kinds of value before can a value after replace. */
const REPLACES: Record<Kind, readonly Kind[]> = {
  severity: ["severity", "number"],
  amount: ["amount"],
  time: ["time"],
  number: ["severity", "number", "amount", "time", "pressure"],
  pressure: ["pressure", "number"],
  status: ["status"],
  name: ["name"],
  symptom: ["symptom"],
  side: ["side"],
};

const wordsOf = (text: string): Word[] =>
  [...text.matchAll(/\S+/g)].flatMap((m) => {
    const raw = m[0];
    const lead = /^[("'“‘[]*/.exec(raw)![0].length;
    const trail = /(?<![)"'”’\].,!?:;])[)"'”’\].,!?:;]*$/.exec(raw.slice(lead))![0].length;
    const w = raw
      .slice(lead, raw.length - trail)
      .toLowerCase()
      .replace(/’/g, "'");
    return w ? [{ w, start: m.index + lead, end: m.index + raw.length - trail }] : [];
  });

const numberAt = (words: readonly string[], i: number) => {
  const w = words[i];
  // Thousands commas ("1,000") are part of the number.
  if (w && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(w))
    return { n: Number(w.replace(/,/g, "")), length: 1 };
  const spelled = spelledNumber(words, i);
  return spelled ? { n: spelled.value, length: spelled.length } : null;
};

/** Whether two numbers can be a blood pressure's, the upper first; not a strength's ("10/325"). */
const isPressure = (upper: number, lower: number) =>
  isUpper(upper) && lower >= 30 && lower < upper && Number.isInteger(lower);
/** The word a blood pressure's upper number is said after. */
const PRESSURE_WORDS = new Set(["pressure", "bp", "b/p", "systolic"]);
const ROUGHLY = new Set(["about", "around"]);
const isUpper = (n: number) => Number.isInteger(n) && n >= 60 && n <= 260;

/** Words that make a dose one more, never the same one said again ("gave another Tylenol", "one more Tylenol"). */
const ONE_MORE = new Set(["another", "more", "also", "too", "second", "extra", "again"]);
/** Words that tell why a second dose was given, or point back at the first: "because she threw it up", "the other dose". */
const CAME_BACK =
  /^(?:threw|throw(?:s|ing|n)?|vomit\w*|puk(?:ed?|ing)|spit|spat|spits|spitting|dropped|other)$/;
/** Words that carry a time in a clause of its own ("…, at 9, she refused it"). */
const BESIDE_A_TIME = new Set(["at", "about", "around", "oh", "so", "ok", "okay"]);
/** A meal or a rest, which says when after one of `BEFORE_A_MEAL`: "after lunch", "before bed". */
const MEALS_AND_RESTS = [
  ..."bed bedtime breakfast brunch lunch lunchtime dinner dinnertime supper snack meal meals food nap".split(
    " ",
  ),
  ..."sleep shower waking".split(" "),
];
const BEFORE_A_MEAL = "after before with at by during until since".split(" ");
/** Words that say when a dose was, which no clock does: "after lunch", "with dinner", "before bed". */
const SAYS_WHEN = new RegExp(
  `^(?:${[
    ...MEALS_AND_RESTS,
    ...BEFORE_A_MEAL,
    ..."o'clock when while once then later earlier first last next this ago upon".split(" "),
    ..."morning noon afternoon evening night midnight today tonight yesterday".split(" "),
    "(?:mon|tues|wednes|thurs|fri|satur|sun)day",
  ].join("|")})$`,
);
const isNegation = (w: string) => w === "no" || w === "not" || w === "never" || w.endsWith("n't");

/** The blood pressure said whole from word `i` ("130/80", "130 over 80") and how many words it takes, if one is. */
export const wholePressure = (words: readonly string[], i: number) => {
  const joined = /^(\d{2,3})\/(\d{2,3})$/.exec(words[i] ?? "");
  const upper = joined ? { n: Number(joined[1]), length: 0 } : numberAt(words, i);
  if (!upper || (!joined && words[i + upper.length] !== "over")) return null;
  const lower = joined ? { n: Number(joined[2]), length: 0 } : numberAt(words, i + upper.length + 1);
  return lower && isPressure(upper.n, lower.n)
    ? { systolic: upper.n, diastolic: lower.n, length: upper.length + 1 + lower.length }
    : null;
};
const pressureAt = (words: readonly string[], i: number) => wholePressure(words, i)?.length ?? 0;

const ofTen = (words: readonly string[], i: number) => {
  if (words[i] === "/10") return 1;
  if (words[i] === "outta" && /^(?:10|ten)$/.test(words[i + 1] ?? "")) return 2;
  if (words[i] === "of" && /^(?:10|ten)$/.test(words[i + 1] ?? "")) return 2;
  if (words[i] === "out" && words[i + 1] === "of" && /^(?:10|ten)$/.test(words[i + 2] ?? "")) return 3;
  return 0;
};

const statusAt = (words: readonly string[], i: number) =>
  STATUSES.find((s) => s.every((w, k) => words[i + k] === w))?.length ?? 0;

/** A run of words (lowercase, punctuation trimmed) and the ones a mark of punctuation follows. */
type Run = { words: readonly string[]; stops: ReadonlySet<number> };

const runOf = (text: string, words: readonly Word[]): Run => ({
  words: words.map((w) => w.w),
  stops: new Set(
    words.flatMap((w, k) => (/[,.;:!?]/.test(text.slice(w.end, words[k + 1]?.start ?? w.end)) ? [k] : [])),
  ),
});

/** Where the clause word `i` stands in ends: past its mark of punctuation, or at an "and". */
const clauseEndOf = ({ words, stops }: Run, i: number) => {
  let end = i;
  while (end < words.length && !BREAKS.includes(words[end]!)) if (stops.has(end++)) break;
  return end;
};

/**
 * The value that starts at word `i`, if any. A number beside a medication's
 * name is its amount ("tylenol 2", "two Tylenol").
 */
const valueAt = (
  { words, stops }: Run,
  i: number,
  isMedication: (word: string) => boolean,
  isSymptom: (word: string) => boolean,
): Value | null => {
  const w = words[i]!;
  if (/^\d+(?:\.\d+)?\/10$/.test(w))
    return { kind: "severity", from: i, to: i + 1, n: Number(w.split("/")[0]) };
  const pressure = pressureAt(words, i);
  if (pressure) return { kind: "pressure", from: i, to: i + pressure };
  const joined = /^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)([a-z]+)$/.exec(w);
  if (joined && (UNITS.has(joined[2]!) || joined[2]!.startsWith("tab")))
    return {
      kind: "amount",
      from: i,
      to: i + 1,
      n: Number(joined[1]!.replace(/,/g, "")),
      unit: joined[2]!,
      measure: "unit",
    };
  const time = findTime(words.slice(i));
  const number = numberAt(words, i);
  if (number && !stops.has(i + number.length - 1)) {
    const after = i + number.length;
    const tens = ofTen(words, after);
    if (tens) return { kind: "severity", from: i, to: after + tens, n: number.n };
    const next = words[after];
    if (next && (UNITS.has(next) || isMedication(next)))
      return {
        kind: "amount",
        from: i,
        to: after + 1,
        n: number.n,
        numberTo: after,
        measure: UNITS.has(next) ? "unit" : "name",
      };
  }
  if (time) {
    // The words the time took from here on, unbroken ("ten this morning" takes "ten" too).
    let to = i;
    // A number just before a part of day is its hour ("ten this morning"); not "five at 10", "four on Monday".
    const spec = time.spec;
    const hour =
      !!number &&
      number.n <= 12 &&
      "period" in spec &&
      !!spec.period &&
      !spec.clock &&
      !["on", "at"].includes(words[i + 1] ?? "") &&
      time.used.has(1);
    const used = (k: number) => time.used.has(k - i) || (k === i && hour);
    while (to < words.length && used(to)) to++;
    if (to > i) {
      return {
        kind: "time",
        from: i,
        to,
        clock: "clock" in spec && !!spec.clock,
        ...(hour && { hourWord: true }),
      };
    }
  }
  const status = statusAt(words, i);
  if (status) return { kind: "status", from: i, to: i + status };
  if (number) {
    const hhmm = /^\d{4}$/.test(w) && Number(w.slice(0, 2)) < 24 && Number(w.slice(2)) < 60;
    return { kind: "number", from: i, to: i + number.length, n: number.n, ...(hhmm && { hhmm }) };
  }
  if (w.length >= 3 && isMedication(w)) return { kind: "name", from: i, to: i + 1 };
  if (w.length >= 3 && isSymptom(w)) return { kind: "symptom", from: i, to: i + 1 };
  // "r leg", not "500 l" or "all right"; a letter alone sides only a word after it.
  const nextWord = words[i + 1];
  if (
    SIDES.has(w) &&
    !NOT_A_SIDE_AFTER.has(nextWord ?? "") &&
    words[i - 1] !== "all" &&
    (w.length > 2 || (!!nextWord && !stops.has(i) && (i === 0 || !numberAt(words, i - 1))))
  )
    return { kind: "side", from: i, to: i + 1 };
  return null;
};

/** The values in `words`, read left to right; a number just after a medication's name is its amount. */
const valuesIn = (
  run: Run,
  isMedication: (word: string) => boolean,
  isSymptom: (word: string) => boolean,
) => {
  const { words } = run;
  const values: Value[] = [];
  for (let i = 0; i < words.length;) {
    // "at 9am", "on Monday": the time starts after "at" or "on", which stay put when it's replaced.
    // "out of ten" is no value.
    const value =
      words[i] === "at" || words[i] === "on" || words[i - 1] === "of" || words[i - 1] === "outta"
        ? null
        : valueAt(run, i, isMedication, isSymptom);
    if (!value) {
      i++;
      continue;
    }
    const prev = values.at(-1);
    if (
      value.kind === "number" &&
      prev?.kind === "name" &&
      prev.to === value.from &&
      !run.stops.has(prev.to - 1)
    )
      values.push({ ...value, kind: "amount" });
    // "at 7 this evening": the number after "at" is the hour.
    else if (value.hourWord && words[i - 1] === "at") values.push({ ...value, clock: true, hourWord: false });
    else if (
      value.kind === "number" &&
      words[i - 1] === "at" &&
      (value.hhmm || (value.n! >= 1 && value.n! <= 12))
    )
      values.push({ ...value, kind: "time", clock: true });
    // "Lactose syrup": a medication's name in two words is one.
    else if (
      value.kind === "name" &&
      prev?.kind === "name" &&
      prev.to === value.from &&
      !run.stops.has(prev.to - 1)
    )
      prev.to = value.to;
    else values.push(value);
    i = value.to;
  }
  return values;
};

/** Whether a value before can be replaced by one after. A bare number only stands for a hard limit's worth. */
const fits = (before: Value, after: Value) => {
  if (!REPLACES[after.kind].includes(before.kind)) return false;
  // "130, no, 138 over 80": the upper number, said before the whole.
  if (after.kind === "pressure") return before.kind === "pressure" || isUpper(before.n ?? 0);
  if (after.kind !== "number") return true;
  const n = after.n ?? 0;
  // An hour, or a 24-hour time run together ("1200").
  if (before.kind === "time") return !!before.clock && ((n >= 1 && n <= 12) || !!after.hhmm);
  if (before.kind === "severity") return n <= 10;
  if (before.kind === "pressure") return n >= 30 && n <= 260;
  return true;
};

/** Words of a verb phrase that may stand between its negation and "actually": "it was not actually given". */
const VERB_PHRASE = new Set(["was", "is", "were", "has", "have", "had", "been", "be", "did", "do", "does"]);

/**
 * Whether "actually" at `i` is an adverb in a negated verb phrase, not a correction: "it was not actually
 * given", "wasn't actually given", "she never actually took it". Not "pain not 3 actually 4", "gave metformin,
 * no actually lisinopril".
 */
const negatedActually = (words: readonly Word[], i: number) => {
  for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
    const w = words[k]!.w;
    // A "no" just before it opens a correction: "no actually lisinopril".
    if (isNegation(w) && !(w === "no" && k === i - 1)) return true;
    if (!VERB_PHRASE.has(w)) return false;
  }
  return false;
};

/** Words that add to what was said, so "actually" after them corrects nothing: "and also actually lisinopril". */
const ADDING = new Set(["also", "plus"]);

/** Whether a mark of punctuation stands between a word and the one before it. */
const isSetOff = (text: string, words: readonly Word[], i: number) =>
  i > 0 && /[,.;:!?—–\n]|\s-/.test(text.slice(words[i - 1]!.end, words[i]!.start));

const markerAt = (text: string, words: readonly Word[], i: number) =>
  MARKERS.find(
    (m) =>
      m.words.every((w, k) => words[i + k]?.w === w) &&
      (!m.setOff || isSetOff(text, words, i)) &&
      !(
        m.words.length === 1 &&
        m.words[0] === "actually" &&
        (negatedActually(words, i) || ADDING.has(words[i - 1]?.w ?? ""))
      ),
  );

/** What ends a sentence: not an initial's dot, nor "a.m."/"p.m."'s. */
const SENTENCE_BREAK = /(?<![\s.][a-z]|\b[ap]\.m)[.!?]\s+/gi;
/**
 * Where the sentence holding `at` begins, after the last ". ", "! " or "? " before it (not after an
 * initial or "a.m."/"p.m."); with `back`, the sentence that many before it.
 */
const sentenceStart = (text: string, at: number, back = 0) => {
  const starts = [0];
  for (const m of text.slice(0, at).matchAll(SENTENCE_BREAK)) starts.push(m.index + m[0].length);
  return starts[Math.max(0, starts.length - 1 - back)]!;
};

/** Where the sentence holding `at` ends: where the next one starts, or the text's end. */
const sentenceEnd = (text: string, at: number) => {
  return [...text.matchAll(SENTENCE_BREAK)].find((m) => m.index >= at)?.index ?? text.length;
};

/** Words that may stand beside a vital's number ("pulse", "bpm"), none of them a blood pressure's. */
const OTHER_VITAL_WORDS = new Set(
  [
    ...VITAL_WORDS.flatMap(([words, type]) => (type === "bloodPressure" ? [] : words)),
    ...Object.keys(UNIT_WORDS),
    "percent",
  ].filter((w) => !PRESSURE_WORDS.has(w)),
);

/** Which of a sentence's words say when, its "at" or "on" too ("at 8", "this morning"). */
const timesIn = (words: readonly string[]) => {
  const run: Run = { words, stops: new Set() };
  const said = valuesIn(
    run,
    () => false,
    () => false,
  ).filter((v) => v.kind === "time");
  const at = new Set(said.flatMap((v) => Array.from({ length: v.to - v.from }, (_, k) => v.from + k)));
  for (const { from } of said) if (words[from - 1] === "at" || words[from - 1] === "on") at.add(from - 1);
  return at;
};

/**
 * Where the sentence starts that holds the blood pressure a pause puts right: "BP 130/80. Pulse 72. Wait, 138/82"
 * looks back past the ones that hold only other vitals. `from` when none of them holds one.
 */
const pressureReach = (text: string, from: number, limit: number) => {
  let start = from;
  let end = text.length;
  for (;;) {
    const words = wordsOf(text.slice(start, end)).map(({ w }) => w);
    // "Oxygen 97 at 8", "this morning": when it was measured belongs to it.
    const times = timesIn(words);
    if (words.some((_, k) => pressureAt(words, k))) return start;
    const onlyVitals = words.every(
      (w, k) =>
        /^\d/.test(w) ||
        times.has(k) ||
        OTHER_VITAL_WORDS.has(w) ||
        FILLERS.has(w) ||
        ROUGHLY.has(w) ||
        w === "and",
    );
    const before = sentenceStart(text, start, 1);
    if (!onlyVitals || start <= limit || before >= start) return from;
    end = start;
    start = Math.max(limit, before);
  }
};

/** A day ("tuesday") or a time of day ("8am", "this morning"), the two parts of a time said. */
type Part = "day" | "hour";

const partsOf = (spec: TimeSpec | undefined) => ({
  day: !!spec && "day" in spec && !!spec.day,
  hour: !!spec && (("clock" in spec && !!spec.clock) || ("period" in spec && !!spec.period)),
});

/** Which one part a time put right says alone ("8am", "at 8", "twenty two hundred": hour; "tuesday": day), if one. */
const partSaid = (words: readonly string[], value: Value): Part | null => {
  // A number after "at" is a time ("at 9").
  if (value.kind === "number" || value.hour24 || (value.kind === "time" && value.n !== undefined))
    return "hour";
  if (value.kind !== "time") return null;
  const spec = findTime(words.slice(value.from, value.to))?.spec;
  const { day, hour } = partsOf(spec);
  if (day && !hour) return "day";
  return hour && !day && !!spec && "clock" in spec && !!spec.clock ? "hour" : null;
};

/**
 * Where in a time said before (`old`, in `before`) its `part` is, when it also says the other
 * ("yesterday at 7am": "7am" or "yesterday"; "7am on Tuesday": "7am" or "Tuesday"); null when it doesn't.
 */
const partIn = (before: readonly Word[], old: Value, part: Part): { from: number; to: number } | null => {
  const other: Part = part === "day" ? "hour" : "day";
  const words = before.slice(old.from, old.to).map((w) => w.w);
  for (let s = 0; s < words.length; s++) {
    if (words[s] === "at" || words[s] === "on") continue;
    for (let e = words.length; e > s; e--) {
      const sub = words.slice(s, e);
      const found = findTime(sub);
      const said = partsOf(found?.spec);
      // A part of day alone ("morning") is no time to findTime, but is a time of day here.
      const period =
        part === "hour" && sub.length === 1 && /^(?:morning|afternoon|evening|night)$/.test(sub[0]!);
      if (!period && (!found || found.used.size !== sub.length || !said[part] || said[other])) continue;
      const rest = [...words.slice(0, s), ...words.slice(e)].filter((w) => w !== "at" && w !== "on");
      // "monday morning": a part of day alone is a time of day beside the day.
      const restPeriod =
        other === "hour" && rest.length === 1 && /^(?:morning|afternoon|evening|night)$/.test(rest[0]!);
      if (restPeriod || (rest.length && partsOf(findTime(rest)?.spec)[other]))
        return { from: old.from + s, to: old.from + e };
    }
  }
  return null;
};

/**
 * Which half of the day a time said is in, when it says so: its am/pm, an hour on the 24-hour clock
 * ("19:00", "1900"), or a part of day ("this evening"); null when it doesn't.
 */
const meridiemOf = (words: readonly string[]): "am" | "pm" | null => {
  const only = words.filter((w) => w !== "at" && w !== "on");
  if (only.length === 1 && /^\d{4}$/.test(only[0]!)) return Number(only[0]!.slice(0, 2)) >= 12 ? "pm" : "am";
  const spec = findTime(only)?.spec;
  const clock = spec && "clock" in spec ? spec.clock : undefined;
  if (clock?.meridiem) return clock.meridiem;
  if (clock && clock.hour >= 13) return "pm";
  const period = spec && "period" in spec ? spec.period : undefined;
  if (period) return period === "morning" ? "am" : "pm";
  return null;
};

/** An hour said to put a time right with no am/pm or part of day of its own ("8", "at 9", "8:30", "eight", "today at 8"): its hour. */
const bareHour = (words: readonly string[], value: Value): number | null => {
  if (value.hour24 || value.hhmm) return null;
  if (value.kind === "number" || (value.kind === "time" && value.n !== undefined)) return value.n ?? null;
  if (value.kind !== "time") return null;
  const ws = words.slice(value.from, value.to);
  const spec = findTime(ws)?.spec;
  if (!spec || !("clock" in spec) || !spec.clock || spec.period) return null;
  const { hour, meridiem } = spec.clock;
  // "08:30" and "20:00" are on the 24-hour clock.
  if (meridiem || hour > 12 || ws.some((w) => /^0\d/.test(w))) return null;
  return hour;
};

/**
 * Which words of a time `old` said before (in `before`) the value `value` (in `words`) puts right, and
 * what its words need after them: a bare hour keeps the am/pm said before ("7pm, sorry 8" is 8 pm).
 * Null when it can't be placed: a part said alone that can't be found in a time saying both, or a
 * bare 12 after an am or pm (noon or midnight).
 */
const timeSpan = (
  before: readonly Word[],
  old: Value,
  words: readonly string[],
  value: Value,
): { from: number; to: number; suffix: string } | null => {
  const part = partSaid(words, value);
  const inner = part && partIn(before, old, part);
  // An hour on the 24-hour clock puts right only the words after its "at".
  if (part && !inner && !value.hour24) {
    const both = partsOf(findTime(before.slice(old.from, old.to).map((w) => w.w))?.spec);
    if (both.day && both.hour) return null;
  }
  const span = inner ?? old;
  const hour = bareHour(words, value);
  const meridiem = hour === null ? null : meridiemOf(before.slice(span.from, span.to).map((w) => w.w));
  if (!meridiem) return { from: span.from, to: span.to, suffix: "" };
  if (hour === 12) return null;
  // The am/pm must read with the hour ("today at 8 pm"; not "8 today pm").
  const said = [...words.slice(value.from, value.to), meridiem];
  const found = findTime(said);
  const clock = found && "clock" in found.spec ? found.spec.clock : undefined;
  if (
    !found ||
    !clock ||
    clock.meridiem !== meridiem ||
    clock.hour !== hour ||
    found.used.size !== said.length
  )
    return null;
  return { from: span.from, to: span.to, suffix: ` ${meridiem}` };
};

type Step = { text: string } | { note: true } | null;

type Reads = { isMedication: (w: string) => boolean; isSymptom: (w: string) => boolean };

/** A rating said with a symptom, fillers between ("nausea 4", "nausea is a 4"), in its clause. */
const ratingAfter = (run: Run, from: number, { isMedication, isSymptom }: Reads): Value | null => {
  for (let k = from; k < run.words.length && k - from <= MAX_FILLERS && !run.stops.has(k - 1); k++) {
    const v = valueAt(run, k, isMedication, isSymptom);
    if (v) return v.kind === "severity" || (v.kind === "number" && v.n! <= 10) ? v : null;
    if (!FILLERS.has(run.words[k]!)) return null;
  }
  return null;
};

/** Where the words said with a side end ("leg" in "r leg 8"): up to three, to a value, a mark, a filler or "and". */
const tailOf = (run: Run, from: number, { isMedication, isSymptom }: Reads) => {
  let to = from;
  while (
    to < run.words.length &&
    to - from < 3 &&
    !run.stops.has(to - 1) &&
    !BREAKS.includes(run.words[to]!) &&
    !FILLERS.has(run.words[to]!) &&
    !valueAt(run, to, isMedication, isSymptom)
  )
    to++;
  return to;
};

/** Whether two words sound alike, one misheard for the other ("favor", "fever"). */
const alike = (a: string, b: string) => {
  if (a === b || a[0] !== b[0] || a.length < 3 || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let x = 1; x <= a.length; x++) {
    const next = [x];
    for (let y = 1; y <= b.length; y++)
      next.push(Math.min(row[y]! + 1, next[y - 1]! + 1, row[y - 1]! + (a[x - 1] === b[y - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]! <= 2;
};

/**
 * "7:50 pm, sorry, am": an am or pm said alone puts right the am or pm of the clock time before it,
 * or gives one to a time said without ("at 8, sorry pm"). With no such time, a sure correction is a note.
 */
const meridiemStep = (
  text: string,
  before: readonly Word[],
  values: readonly Value[],
  said: Word,
  markerStart: number,
  sure: boolean,
): Step => {
  const unplaced = sure ? { note: true as const } : null;
  const old = values.filter((v) => v.kind === "time" && v.clock).at(-1);
  if (!old) return unplaced;
  const saidText = text.slice(said.start, said.end);
  const oldEnd = before[old.to - 1]!.end;
  let edit: { start: number; end: number; text: string } | null = null;
  for (let k = old.from; k < old.to; k++) {
    const w = before[k]!;
    const joined = JOINED_MERIDIEM.exec(w.w);
    if (MERIDIEM.test(w.w)) edit = { start: w.start, end: w.end, text: saidText };
    else if (joined) edit = { start: w.end - joined[1]!.length, end: w.end, text: saidText };
  }
  if (!edit) {
    const words = before.slice(old.from, old.to).map((w) => w.w);
    if (bareHour(words, { ...old, from: 0, to: words.length }) === null) return unplaced;
    edit = { start: oldEnd, end: oldEnd, text: ` ${saidText}` };
  }
  const between = text.slice(oldEnd, markerStart).replace(TRAILING_FILLERS, "");
  const head = text.slice(0, oldEnd + between.length);
  return { text: head.slice(0, edit.start) + edit.text + head.slice(edit.end) + text.slice(said.end) };
};

/**
 * All that the clause of the blood pressure at word `at` says of when it was ("BP 130/80 at 8 in the morning"): its
 * words, and whether they are one time ("8", "8 am"), not several that make one together.
 */
const pressureTime = (run: Run, at: number, { isMedication, isSymptom }: Reads) => {
  let from = at;
  while (from > 0 && !run.stops.has(from - 1) && !BREAKS.includes(run.words[from - 1]!)) from--;
  const to = clauseEndOf(run, at);
  const times = valuesIn(run, isMedication, isSymptom).filter(
    (v) => v.kind === "time" && v.from >= from && v.to <= to,
  );
  const isIn = (k: number) => times.some((v) => v.from <= k && k < v.to);
  const words = run.words.filter(
    (w, k) => k >= from && k < to && w !== "at" && (isIn(k) || SAYS_WHEN.test(w)),
  );
  return { words, isOne: times.length === 1 && words.length === times[0]!.to - times[0]!.from };
};
/**
 * Whether two readings' times, `one` said before `other`, are one: said in the same words, or each one clock time that reads the same ("8 am" and
 * "8:00"). Any doubt is two times, for both readings to stay.
 */
const isSameTime = (one: ReturnType<typeof pressureTime>, other: ReturnType<typeof pressureTime>) => {
  if (one.words.join(" ") === other.words.join(" ")) return true;
  if (!one.isOne || !other.isOne) return false;
  const [a, b] = [one, other].map(({ words }) => (findTime(["at", ...words]) ?? findTime(words))?.spec);
  if (!a || !b || !("clock" in a) || !("clock" in b) || !a.clock || !b.clock) return false;
  const [half, otherHalf] = [meridiemOf(one.words), meridiemOf(other.words)];
  const dayOf = (spec: TimeSpec) => JSON.stringify("day" in spec ? spec.day : undefined);
  return (
    // A 12 may be noon or midnight.
    a.clock.hour % 12 !== 0 &&
    a.clock.hour % 12 === b.clock.hour % 12 &&
    (a.clock.minute ?? 0) === (b.clock.minute ?? 0) &&
    // A bare hour after "8 pm" is that one; "8 pm" after a bare one may be another.
    (!otherHalf || half === otherHalf) &&
    dayOf(a) === dayOf(b)
  );
};

/** Words that name a vital by themselves ("pulse", "bpm"), not a unit that may be a dose's or a time's ("ml", "hours"). */
const NAMES_VITAL = new Set([...VITAL_WORDS.flatMap(([words]) => words), ...Object.keys(IMPLYING_UNITS)]);
/** Words that only point back at a dose, or hedge when it was ("that was at 9", "I think around 9"). */
const POINTS_BACK = new Set([
  "this",
  "these",
  "those",
  "them",
  "they",
  "one",
  "think",
  "maybe",
  "actually",
  "were",
  "just",
  "right",
  "half",
]);
/** Whether a sentence says nothing but when the dose before it was: "At 9.", "That was after lunch", "She took it at 9". */
const onlySaysWhen = (words: readonly string[]) => {
  const times = timesIn(words);
  return words.every((w, k) => {
    // "after lunch"; "lunch at noon" is told for itself.
    if (MEALS_AND_RESTS.includes(w)) {
      const before = words[FILLERS.has(words[k - 1] ?? "") ? k - 2 : k - 1];
      return BEFORE_A_MEAL.includes(before ?? "");
    }
    return (
      times.has(k) ||
      !!numberAt(words, k) ||
      SAYS_WHEN.test(w) ||
      FILLERS.has(w) ||
      GIVEN.has(w) ||
      BESIDE_A_TIME.has(w) ||
      POINTS_BACK.has(w)
    );
  });
};
/**
 * A sentence of who gave or took the dose before, in words that point back at it as what was given: "Mom took it at 9",
 * "She had that one with her lunch", "That one was given by Dad". Not "She had lunch this afternoon", "had one visitor".
 */
const TELLS_OF_THAT_DOSE = new RegExp(
  [
    `\\b(?:${GIVEN_WORDS.join("|")}|gives?|takes?|had|has|have|got|gets|handed|swallowed)(?: (?:her|him|them|me|mom|dad))?`,
    `(?: it\\b(?! (?:easy|slow|hard|well|badly|rough)\\b)| (?:that one|this one|that|this|one)(?= (?:${BEFORE_A_MEAL.join("|")}|to|for|on|in|around|about|when|once|later|earlier|yesterday|today|tonight|last|this)\\b|$))`,
  ].join("") + `|^(?:it|(?:that|this)(?: one)?) (?:was|got|is) (?:${GIVEN_WORDS.join("|")})\\b`,
);
/**
 * Where what is said of a dose ends, whose own sentence ends at `from`: past each sentence that only says when it was
 * ("At 9."), that tells who gave it ("Mom gave it at 9."), or that says no time ("She is fine."), up to one with an
 * entry or a time of its own.
 */
const toldEnd = (text: string, from: number, { isMedication, isSymptom }: Reads) => {
  let end = from;
  while (end < text.length) {
    const next = sentenceEnd(text, end + 1);
    const words = wordsOf(text.slice(end + 1, next)).map(({ w }) => w);
    const isEntry = (w: string, k: number) =>
      (w.length >= 3 && (isMedication(w) || isSymptom(w))) || NAMES_VITAL.has(w) || pressureAt(words, k) > 0;
    const hasEntry = words.some(isEntry);
    const isOther = hasEntry || timesIn(words).size > 0 || words.some((w) => SAYS_WHEN.test(w));
    if (isOther && !onlySaysWhen(words) && (hasEntry || !TELLS_OF_THAT_DOSE.test(words.join(" ")))) break;
    end = next;
  }
  return end;
};

/** Whether all a run says of how doses went is that they were given. */
const isGivenOnly = (run: Run, { isMedication, isSymptom }: Reads) => {
  const said = valuesIn(run, isMedication, isSymptom).filter((v) => v.kind === "status");
  return (
    said.length > 0 &&
    said.every((v) => GIVEN.has(run.words.slice(v.from, v.to).join(" "))) &&
    !run.words.some(isNegation)
  );
};

/** Whether a run says of its doses only that they were given and how much: no time, no reason, nothing that came after. */
const isBareDoses = (run: Run, reads: Reads) => {
  const amounts = valuesIn(run, reads.isMedication, reads.isSymptom).filter((v) => v.kind === "amount");
  return run.words.every(
    (w, k) =>
      GIVEN.has(w) ||
      FILLERS.has(w) ||
      BREAKS.includes(w) ||
      UNITS.has(w) ||
      (w.length >= 3 && reads.isMedication(w)) ||
      amounts.some((v) => v.from <= k && k < v.to),
  );
};

/**
 * "Gave two Tylenol, wait, gave one Tylenol": one dose, said again with how it went. Only where the one medication
 * said before is the same one, both were given, nothing says when of either ("after lunch" too), nothing else was
 * said between them ("she threw it up"), and the new one isn't one more, nor said to be for the old one's sake: the words
 * of each, for the new ones to take the old ones' place. Null otherwise, for both to stay: a dose too many is seen,
 * one lost isn't. `dose`: the clause after the pause that names it; `how`: that and, past a comma, how it went;
 * `own`: its whole sentence, from the value on; `told`: that from the pause on; `sentence`: that and those that only go on about it, for when it was; `rest`: all that follows the pause.
 */
const sameDoseAgain = (
  before: Run,
  {
    dose,
    how,
    own,
    told,
    sentence,
    rest,
  }: Record<"dose" | "how" | "own" | "told" | "sentence" | "rest", Run>,
  { isMedication, isSymptom }: Reads,
) => {
  const isName = (w: string) => w.length >= 3 && isMedication(w);
  const [old, ...others] = before.words.filter(isName);
  const again = how.words.filter(isName);
  if (!old || others.length || again.length !== 1 || again[0] !== old) return null;
  const valuesOf = (run: Run) => valuesIn(run, isMedication, isSymptom);
  const given = (run: Run) => isGivenOnly(run, { isMedication, isSymptom });
  const timed = (run: Run) =>
    run.words.some((w) => SAYS_WHEN.test(w)) || valuesOf(run).some((v) => v.kind === "time");
  if (!given(before) || !given(how) || timed(before) || timed(sentence)) return null;
  if (rest.words.some((w) => ONE_MORE.has(w) || CAME_BACK.test(w))) return null;
  /** From its first word to its last, all in one clause. */
  const spanOf = (run: Run) => {
    const parts = valuesOf(run).filter(
      (v) =>
        ["status", "amount", "name"].includes(v.kind) ||
        (v.kind === "number" && /^caplets?$/.test(run.words[v.to] ?? "")),
    );
    const from = parts[0]?.from ?? 0;
    let to = parts.at(-1)?.to ?? 0;
    const at = run.words.findIndex(isName);
    // "two tablets of Tylenol", "one caplet of her Tylenol".
    const isOf = at >= to && run.words.slice(to, at).every((w) => OF_A_DOSE.has(w));
    if (isOf) to = at + 1;
    if (at < from || at >= to || clauseEndOf(run, from) < to) return null;
    return { from, to, isOf, amount: parts.some((v) => v.kind === "amount" || v.kind === "number") };
  };
  const was = spanOf(before);
  const now = spanOf(dose);
  if (!was || !now) return null;
  const wasSaid = saidOfDose(before, was.to, isSymptom);
  const nowSaid = saidOfDose(own, now.to, isSymptom);
  if (before.words.slice(wasSaid.to).some((w) => !FILLERS.has(w))) return null;
  // Said in more words ("two tablets of", a reason past a comma), whoever only the new one names may be somebody else.
  const isStrict = was.isOf || now.isOf || wasSaid.isFar || nowSaid.isFar;
  if (isForAnother(before, told, isStrict, { isMedication, isSymptom })) return null;
  // … in all that follows too: "… one tablet of Tylenol and metformin to dad", "… Dad got one too".
  if (isStrict && namesAnother(before.words, rest.words.slice(nowSaid.to))) return null;
  // "to mom, wait, … to dad": somebody else's dose; "to mom for her headache, wait, … to mom" is the same one's.
  // "to her, wait, … to her husband" isn't.
  const [longer, shorter] =
    wasSaid.aim.length > nowSaid.aim.length ? [wasSaid.aim, nowSaid.aim] : [nowSaid.aim, wasSaid.aim];
  if (
    shorter &&
    longer !== shorter &&
    !["to", "for", "and", "&"].some((more) => longer.startsWith(`${shorter} ${more} `))
  )
    return null;
  // An aim too long to read may be somebody else's.
  if (wasSaid.aim && !nowSaid.aim && nowSaid.isLong) return null;
  // "Gave two Tylenol, wait, Tylenol given": how much isn't said again.
  if (!now.amount && was.amount) return null;
  // What the new words leave out is kept from the old: "to mom", "for her headache".
  const sharedAim = nowSaid.to - nowSaid.form;
  const isMoreKept = wasSaid.to - wasSaid.form > sharedAim;
  return {
    was,
    now,
    nowEnd: isMoreKept ? nowSaid.to : nowSaid.form,
    kept: isMoreKept ? { from: wasSaid.form + sharedAim, to: wasSaid.to } : null,
    end: wasSaid.to,
  };
};

const WOMEN = new Set(
  "her she mom mum mommy mama mother wife gran granny grandma nana sister daughter aunt".split(" "),
);
const MEN = new Set("him he his dad daddy papa father husband grandpa brother son uncle".split(" "));
/** Words beside a dose that tell nobody and nothing apart. */
const TELLS_NOTHING = new Set(
  "to for and & then i we she he her his him my the a an it also only just actually".split(" "),
);
const isPerson = (w = "") => WOMEN.has(w) || MEN.has(w) || THEIR_PEOPLE.includes(w);
/** Words without the "her" or "his" that says whose somebody is: "her husband" is no woman. */
const withoutWhose = (words: readonly string[]) =>
  words.filter((w, k) => !(/^(?:her|his)$/.test(w) && isPerson(words[k + 1])));
/** Whether a word is for a woman, and for a man. */
const sexesIn = (words: readonly string[]) =>
  [WOMEN, MEN].map((set) => withoutWhose(words).some((w) => set.has(w)));
/** Whether two runs of words name people, and none of them may be the same: "gave her two, wait, gave him one". */
const isOtherSex = (some: readonly string[], others: readonly string[]) => {
  const [a, b] = [sexesIn(some), sexesIn(others)];
  return a.includes(true) && b.includes(true) && !a.some((is, n) => is && b[n]);
};
/** Whether the words after a dose may say it, or another, was for somebody else than `old` names. */
const namesAnother = (old: readonly string[], words: readonly string[]) =>
  isOtherSex(old, words) ||
  words.some(
    (w) =>
      (isPerson(w) && !/^(?:her|she|his|he|him)$/.test(w) && !old.includes(w)) || w === "to" || w === "for",
  );

/**
 * Whether what is said around two doses of one medicine may make them two people's, or for two reasons, wherever it
 * stands: "gave mom two tablets, wait, gave dad one tablet", "… to mom, wait, … tablet, um, to dad".
 */
const isForAnother = (before: Run, told: Run, isStrict: boolean, { isMedication, isSymptom }: Reads) => {
  const isName = (w: string) => w.length >= 3 && isMedication(w);
  const besides = (run: Run) => {
    const values = valuesIn(run, isMedication, isSymptom).filter((v) => v.kind !== "symptom");
    return withoutWhose(
      run.words.filter(
        (w, k) => !isName(w) && !DOSE_FORMS.has(w) && !values.some((v) => v.from <= k && k < v.to),
      ),
    );
  };
  // Up to a clause that tells something else ("and metformin", "she is fine"), not "and to dad", "and nausea", "to mom
  // and dad".
  const name = told.words.findIndex(isName);
  const end = told.words.findIndex((w, k) => {
    if (k <= name) return false;
    if (/^(?:she|he|i|we|they)$/.test(w)) return true;
    const more = told.words[k + 1] ?? "";
    return (
      BREAKS.includes(w) &&
      !/^(?:to|for)$/.test(more) &&
      !isSymptom(more) &&
      !(isPerson(more) && told.words.slice(name, k).some((one) => /^(?:to|for)$/.test(one)))
    );
  });
  const old = besides(before);
  const now = besides(end < 0 ? told : { words: told.words.slice(0, end), stops: told.stops });
  if (isOtherSex(old, now)) return true;
  const only = (words: readonly string[], others: readonly string[]) =>
    words.filter((w) => !TELLS_NOTHING.has(w) && !FILLERS.has(w) && !others.includes(w));
  const [oldOnly, nowOnly] = [only(old, now), only(now, old)];
  if (old.some(isPerson) && nowOnly.some((w) => isPerson(w))) return true;
  if (isStrict && nowOnly.some((w) => !isSymptom(w))) return true;
  // Whom it was for in the one and why in the other go together: "for her headache, wait, gave mom one".
  const goTogether = (whom: readonly string[], why: readonly string[]) =>
    whom.every(isPerson) && why.every(isSymptom);
  return (
    oldOnly.length > 0 && nowOnly.length > 0 && !goTogether(oldOnly, nowOnly) && !goTogether(nowOnly, oldOnly)
  );
};

/** What may stand between how much and the name: "two tablets of her Tylenol". */
const DOSE_FORMS = new Set([...UNITS, "caplet", "caplets", "of", "the"]);
const OF_A_DOSE = new Set([...DOSE_FORMS, "her", "his"]);

/** What is said of a dose right after it, from word `from`: its form ("tablets"), then whom or what it was for ("to mom", "for her headache"). */
const saidOfDose = (run: Run, from: number, isSymptom: Reads["isSymptom"]) => {
  const opensAim = (k: number) => ["to", "for"].includes(run.words[k] ?? "");
  // "two Tylenol, for her headache": past a comma only what it was for.
  let end = run.stops.has(from - 1) && !opensAim(from) ? from : Math.max(from, clauseEndOf(run, from));
  // "for her headache and nausea"
  if (["and", "&"].includes(run.words[end] ?? "") && opensAim(from) && isSymptom(run.words[end + 1] ?? ""))
    end += 2;
  const isFar = end > from && (run.stops.has(from - 1) || ["and", "&"].includes(run.words[end - 2] ?? ""));
  let form = from;
  while (form < end && OF_A_DOSE.has(run.words[form]!)) form++;
  const isAim =
    opensAim(form) && end - form <= MAX_AIM && !run.words.slice(form, end).some((w) => OPENS_A_CLAUSE.has(w));
  const to = isAim ? end : form;
  return { form, to, aim: run.words.slice(form, to).join(" "), isLong: opensAim(form) && !isAim, isFar };
};
/** The most words that say whom or what a dose was for ("to mom for her headache"); more are a clause of their own. */
const MAX_AIM = 5;
/** … and so are any with these: "for her because she fell". */
const OPENS_A_CLAUSE = new Set([
  "he",
  "she",
  "it",
  "they",
  "i",
  "we",
  "because",
  "since",
  "but",
  "so",
  "that",
]);
/** Words that only say again that a dose was given ("she took it too"). */
const CONFIRMS = new Set(["too", "also", "did", "yes", "yeah", "already"]);
/** A yes of its own clause: "lisinopril, yes, she took it". */
const YES = new Set(["yes", "yeah", "yep"]);
/**
 * What was given, taken, eaten or refused that is no dose: "took a walk", "took her to church", "gave her dinner",
 * "refused lunch", "didn't eat lunch". In doubt it is one.
 */
const TELLS_OF_ELSE = new RegExp(
  `^(?:${[
    [
      "(?:(?:never )?(?:took|taken|gave|given|had|ate|made|got|refused|skipped|missed|declined)",
      "|(?:didn't|did not|wouldn't|would not) (?:eat|want|have|touch|finish|take))",
      "(?: (?:her|him|them|us|mom|dad|an?|the|his|some|any|no|short|long|little|quick|nice|hot|warm))*",
      " (?:walk|nap|bath|shower|break|ride|drive|trip|rest|seat|stroll|picture|photo|dog|car|bus|trash|hug",
      "|massage|haircut|church|appointment|class|therapy|water|tea|juice|snack|breakfast|lunch|dinner|supper)",
    ].join(""),
    "took (?:her|him|them|us|mom|dad) (?:to|out|home|back|outside|shopping|for)",
    "went (?:to|for|out|home|outside|shopping)",
  ].join("|")})(?= |$)`,
);
/** How many words from word `k` tell of something else than a dose, 0 where none do. */
const elseAt = (words: readonly string[], k: number) =>
  TELLS_OF_ELSE.exec(words.slice(k).join(" "))?.[0].split(" ").length ?? 0;
/** Words that point back at a dose said before: "then she threw it up", "two of them". */
const POINTS_AT_IT =
  /^(?:it|its|it's|that|that's|this|these|those|them|one|ones|both|another|again|more|half|doses?|meds?|medicines?|swallow\w*|chew\w*|gag\w*|chok\w*)$/;
/** … and those that go on about it from a sentence's start: "With food", "For her headache". */
const GOES_ON = /^(?:with|without|for|to|by|from|because|since|after|before|around|about|in|on|at|as|so)$/;
/** Words that open another clause: "… so she took two". */
const OPENS_MORE = /^(?:so|then|because|since|after|before)$/;
const opensMore = (w: string) => BREAKS.includes(w) || OPENS_MORE.test(w);
/** Words for the person cared for, as a family or a helper says them. */
export const THEIR_PEOPLE: readonly string[] = (
  "mom mum mommy mama dad daddy papa mother father wife husband gran granny grandma grandpa nana " +
  "client patient resident"
).split(" ");
/** Who a sentence of its own opens with. */
const OPENS_ITS_OWN = new Set(["she", "he", "they", "i", "we", "her", "his", ...THEIR_PEOPLE]);
/** "she didn't", "couldn't": of something done, where "isn't" and "wasn't" are of how someone is. */
const NOT_DONE = /^(?:(?:did|do|does|would|wo|could|ca)n't|cannot)$/;
/** What is not done with a dose: "didn't want to", "wouldn't take". */
const DONE_WITH_A_DOSE = /^(?:take|want|get|give|have|keep|need|finish|try)$/;
/**
 * Whether a sentence with a symptom or a vital says how a dose went or how much too: "She was nauseous and refused",
 * "BP was high so she took two". Not "and refused lunch", "took her BP", "had two headaches", "BP taken at 9".
 */
const goesOnAboutDose = (words: readonly string[], isEntry: (k: number) => boolean) =>
  words.some((w, k) => {
    if (elseAt(words, k)) return false;
    /** Whether what follows word `n`, past "her" or "a", is the symptom, the vital or something else. */
    const isOfEntry = (n: number) => {
      let at = n + 1;
      while (/^(?:her|his|my|the|an?|any|no|usual|daily|morning|evening|nightly)$/.test(words[at] ?? ""))
        at++;
      return at < words.length && isEntry(at);
    };
    const next = words[k + 1];
    if (
      NOT_DONE.test(w) ||
      (w === "not" && /^(?:did|does|do|would|could|can|will)$/.test(words[k - 1] ?? ""))
    )
      return (
        (!next || opensMore(next) || DONE_WITH_A_DOSE.test(next)) &&
        // "the pain didn't get better"
        !/^(?:better|worse)$/.test(words[k + 2] ?? "") &&
        !isOfEntry(k + 1)
      );
    const number = next === undefined ? null : numberAt(words, k + 1);
    if (number && /^(?:had|got|needed|used)$/.test(w)) {
      const past = k + 1 + number.length;
      return past >= words.length || UNITS.has(words[past]!) || opensMore(words[past]!);
    }
    // "two tablets", whatever stands before it.
    const count = numberAt(words, k);
    if (count && UNITS.has(words[k + count.length] ?? "")) return true;
    const status = statusAt(words, k) || (/^(?:declined|withheld|rejected|omitted)$/.test(w) ? 1 : 0);
    // "refused to eat", "refused to get up"; not "refused to", "refused to take", "refused to eat or take".
    if (words[k + status] === "to") {
      const verb = k + status + 1;
      let end = verb;
      while (end < words.length && !opensMore(words[end]!)) end++;
      const isOfDose = words
        .slice(verb, end)
        .some(
          (w, n) =>
            /^(?:take|have|swallow)$/.test(w) && !elseAt(["took", ...words.slice(verb + n + 1, end)], 0),
        );
      if (end > verb && !isOfDose) return false;
    }
    // "held her head": a dose said so is named, or "it".
    if (!status || isOfEntry(k + status - 1) || (w === "held" && /^(?:her|his|my)$/.test(next ?? "")))
      return false;
    // "BP taken at 9": the vital's own.
    let from = k;
    while (from > 0 && !opensMore(words[from - 1]!)) from--;
    return !(
      /^(?:taken|given)$/.test(w) &&
      !number &&
      words.slice(from, k).some((_, n) => isEntry(from + n))
    );
  });

/**
 * Whether the sentence after a dose confirmed tells of something else ("BP 130/80", "She slept well", "Gave Tylenol",
 * "She ate lunch at 12"): nothing in it points back at the dose, and a time or a number in it is an entry's or the
 * other thing's own, not of a medicine said before.
 */
const standsAlone = (
  words: readonly string[],
  said: readonly string[],
  { isMedication, isSymptom }: Reads,
) => {
  if (!words.length) return true;
  if (GOES_ON.test(words[0]!) || words.some((w) => POINTS_AT_IT.test(w) || CAME_BACK.test(w))) return false;
  const isMedicine = (w: string) => w.length >= 3 && isMedication(w);
  if (words.some((w) => isMedicine(w) && said.includes(w))) return false;
  if (words.some(isMedicine)) return true;
  const isEntry = (k: number) =>
    (words[k]!.length >= 3 && isSymptom(words[k]!)) || NAMES_VITAL.has(words[k]!) || pressureAt(words, k) > 0;
  if (words.some((_, k) => isEntry(k))) return !goesOnAboutDose(words, isEntry);
  // With no entry, only a whole sentence of its own or thanks: "Twice", "Crushed in applesauce" and "She refused" go on
  // about the dose.
  if (/^thank(?:s|\b)/.test(words[0]!)) return true;
  const start = words.findIndex((_, k) => elseAt(words, k) > 0);
  if (words.length < 3 || (start < 0 && !OPENS_ITS_OWN.has(words[0]!))) return false;
  // What tells of something else, and the time in its own clause: "ate lunch at 12", not "then took at 1".
  const ofElse = new Set<number>();
  if (start >= 0) {
    const times = timesIn(words);
    const end = start + elseAt(words, start);
    for (let k = start; k < words.length && (k < end || !opensMore(words[k]!)); k++)
      if (k < end || times.has(k)) ofElse.add(k);
  }
  return !words.some(
    (w, k) =>
      !ofElse.has(k) &&
      (statusAt(words, k) > 0 ||
        isNegation(w) ||
        (SAYS_WHEN.test(w) && !(start >= 0 && MEALS_AND_RESTS.includes(w))) ||
        numberAt(words, k) !== null ||
        UNITS.has(w) ||
        /\d/.test(w)),
  );
};

/**
 * "Gave lisinopril and metformin. Wait, lisinopril, she took it too": a dose said given already, and only confirmed
 * by the sentence after the pause. The text without that sentence, for the dose to be offered once; null where it may
 * say more, for both to stay: another time or amount, one more, one that came back up, or words after it that go on
 * about it ("Two of them", "At 9") and would be read with the other medicine.
 */
const confirmedAlready = (
  text: string,
  words: readonly Word[],
  markerStart: number,
  sentence: readonly Word[],
  chunkStart: number,
  reads: Reads,
): string | null => {
  const isName = (w: string) => w.length >= 3 && reads.isMedication(w);
  const plain = sentence.map(({ w }) => w);
  const [name, ...others] = plain.filter(isName);
  // "Wait, gave lisinopril" may be one more; "I already gave lisinopril", "she already had her lisinopril" is the one said.
  const already = plain.includes("already");
  const isGiven = (w: string) => (GIVEN.has(w) && w !== "gave") || (already && (w === "gave" || w === "had"));
  if (!name || others.length || !plain.some(isGiven)) return null;
  const onlyConfirms = plain.every(
    (w) =>
      w === name ||
      isGiven(w) ||
      (already && /^(?:i|we|her|his|my|our)$/.test(w)) ||
      (FILLERS.has(w) && w !== "no" && w !== "should") ||
      CONFIRMS.has(w) ||
      YES.has(w) ||
      BREAKS.includes(w),
  );
  if (!onlyConfirms) return null;
  // "it was the lisinopril, she took it" puts right which was given.
  if (plain.slice(0, plain.indexOf(name)).some((w, k) => w === "it's" || (w === "was" && k > 0))) return null;
  // "Wait, she took lisinopril" may be one she took herself; "she already took lisinopril" is the one given.
  if (plain.findIndex(isGiven) < plain.indexOf(name) && !already) return null;
  // The doses said before, over the sentences that say only doses given: "Gave lisinopril. Gave metformin."
  const runFrom = (start: number, end: number) =>
    runOf(
      text,
      words.filter((w) => w.start >= start && w.end <= end),
    );
  const isDoses = (run: Run) => run.words.some(isName) && isGivenOnly(run, reads) && isBareDoses(run, reads);
  let start = markerStart;
  // The pause may stand in the doses' own sentence ("…, wait, lisinopril, she took it") or open the next.
  const own = Math.max(sentenceStart(text, markerStart), chunkStart);
  if (own < start && runFrom(own, start).words.length) {
    if (!isDoses(runFrom(own, start))) return null;
    start = own;
  }
  for (;;) {
    const from = Math.max(sentenceStart(text, start, 1), chunkStart);
    if (from >= start || !isDoses(runFrom(from, start))) break;
    start = from;
  }
  const before = runFrom(start, markerStart).words;
  if (!before.includes(name)) return null;
  // With no other medicine before, "she took it too" may be one more, and so may one said after an amount.
  if (!before.some((w) => isName(w) && w !== name)) {
    if (plain.some((w) => ONE_MORE.has(w)) || before.some((w, k) => numberAt(before, k) || UNITS.has(w)))
      return null;
  }
  const end = sentence.at(-1)!.end;
  const next = words.filter((w) => w.start >= end && w.end <= sentenceEnd(text, end + 1));
  const nextOwn = next.length ? sentenceEnd(text, next[0]!.start) : end;
  const nextWords = next.filter((w) => w.end <= nextOwn).map(({ w }) => w);
  if (!standsAlone(nextWords, before, reads)) return null;
  const head = text.slice(0, markerStart).replace(TRAILING_FILLERS, "");
  const rest = text.slice(end).replace(/^[\s,.!?]+/, "");
  if (!/[\p{L}\p{N}]/u.test(rest)) return head;
  return `${head}${/[.!?]$/.test(head) ? "" : "."} ${rest}`;
};

/**
 * The correction at word `i` of `text`, applied: the text with the value
 * after it in the place of the one before; `note` when it can't be placed
 * and must not be guessed; null when it isn't a correction.
 */
const correctAt = (
  text: string,
  words: readonly Word[],
  i: number,
  isMedication: (w: string) => boolean,
  isSymptom: (w: string) => boolean,
): Step => {
  const marker = markerAt(text, words, i);
  if (!marker) return null;
  // "she said no, metformin": a "no" someone said is a refusal, not a correction.
  if (marker.names === false && SAID.has(words[i - 1]?.w ?? "")) return null;
  const markerStart = words[i]!.start;
  // A hard break (";", a new line) ends what a correction reaches, either way.
  const chunkStart = Math.max(text.lastIndexOf(";", markerStart), text.lastIndexOf("\n", markerStart)) + 1;
  // A sure one, or a pause to look again, may take back the sentence before ("Her pain is a 5. Pardon me, an 8."),
  // a maybe only its own.
  const reachesBack = marker.strength === "sure" || !!marker.pause;
  let reach = Math.max(chunkStart, sentenceStart(text, markerStart, reachesBack ? 1 : 0));
  const beforeFrom = (start: number) => words.slice(0, i).filter((w) => w.start >= start);
  const j = i + marker.words.length;
  const breakAt = /[;\n]/.exec(text.slice(words[j - 1]!.end));
  const end = breakAt ? words[j - 1]!.end + breakAt.index : text.length;
  const after = words.slice(j).filter((w) => w.end <= end);
  const afterRun = runOf(text, after);
  const plain = afterRun.words;
  const reads = { isMedication, isSymptom };
  if (marker.pause && after.length) {
    const ends = sentenceEnd(text, after[0]!.start);
    const said = after.filter((w) => w.end <= ends);
    const confirmed = confirmedAlready(text, words, markerStart, said, chunkStart, reads);
    if (confirmed !== null) return { text: confirmed };
  }
  // "no lisinopril" says none was given; "Lipi, no, the lisinopril" takes the name back.
  const setOff = /^[,:]/.test(text.slice(words[i + marker.words.length - 1]!.end));
  let skipped = 0;
  let hedged = false;
  let value: Value | null = null;
  for (let k = 0; k < plain.length && skipped <= MAX_FILLERS; k++) {
    // "no one gave it": a bare "no" opens no spelled number, but "no, one" does.
    const bareNo = marker.words.length === 1 && marker.words[0] === "no" && k === 0 && !setOff;
    const found = valueAt(afterRun, k, isMedication, isSymptom);
    if (found && !(bareNo && found.kind === "number" && !/^\d/.test(plain[k]!))) {
      value = found;
      break;
    }
    const hedge = hedgeAt(plain, k);
    if (hedge) {
      hedged ||= hedge === 1;
      k += hedge - 1;
    } else if (!FILLERS.has(plain[k]!) && !markerAt(text, after, k)) break;
    skipped++;
  }
  // "sorry no latanoprost, forgot": a "no" just before a medication says none was given, as after a bare "no".
  const negated =
    (marker.names === false && !setOff) ||
    (!!value?.from && plain[value.from - 1] === "no" && !afterRun.stops.has(value.from - 1));
  // "no nausea", "no right knee pain" say what isn't there.
  if ((value?.kind === "name" || value?.kind === "symptom" || value?.kind === "side") && negated)
    value = null;
  if (!value) {
    // "yesterday morning, I mean evening": a part of day alone may put right the time before, or not; a guess.
    // Not "no evening dose": the part of day ends its clause.
    const k = plain.findIndex((w, n) => !FILLERS.has(w) && !markerAt(text, after, n));
    if (
      k >= 0 &&
      MERIDIEM.test(plain[k]!) &&
      // "sorry, I am": no am.
      plain[k - 1] !== "i" &&
      (k === plain.length - 1 || afterRun.stops.has(k) || BREAKS.includes(plain[k + 1]!))
    )
      return meridiemStep(
        text,
        beforeFrom(reach),
        valuesIn(runOf(text, beforeFrom(reach)), isMedication, isSymptom),
        after[k]!,
        markerStart,
        marker.strength === "sure",
      );
    // "Morning all, well, afternoon" is chatter: "well" puts right only a value.
    const period =
      k >= 0 &&
      marker.words[0] !== "well" &&
      /^(?:morning|afternoon|evening|night|tonight)$/.test(plain[k]!) &&
      (k === plain.length - 1 || afterRun.stops.has(k));
    if (
      period &&
      valuesIn(runOf(text, beforeFrom(reach)), isMedication, isSymptom).some((v) => v.kind === "time")
    )
      return { note: true };
    // Nothing it could put right ("i mean fair"): the words stay as said.
    return null;
  }
  // "at twenty hundred, correction, twenty two hundred": an hour on the 24-hour clock puts right a
  // time; a count said whole ("five hundred") is never put by its first words alone.
  if (value.kind === "number" && plain[value.to] === "hundred") {
    if (value.n! > 23) return { note: true };
    const to = value.to + 1 + (plain[value.to + 1] === "hours" ? 1 : 0);
    value = { kind: "time", from: value.from, to, clock: true, hour24: true };
  }
  // "BP 130/80. Pulse 72. Wait, 138/82": the pressure said before, past the other vitals.
  // One with its own time ("138/82 at 9") may be another reading.
  const ownEnd = sentenceEnd(text, after[value.to - 1]!.end);
  const sentence = after.filter((w) => w.end <= ownEnd);
  const ownTimes = valuesIn(runOf(text, sentence), isMedication, isSymptom).filter((v) => v.kind === "time");
  if (marker.pause && value.kind === "pressure" && !ownTimes.length)
    reach = pressureReach(text.slice(0, markerStart), reach, chunkStart);
  const before = beforeFrom(reach);
  const beforeRun = runOf(text, before);
  // "BP 130/80 at 8. Wait, 138/82 at 9": each with its own time is its own reading.
  const oldPressure = beforeRun.words.map((_, k) => pressureAt(beforeRun.words, k) > 0).lastIndexOf(true);
  if (marker.pause && value.kind === "pressure" && oldPressure >= 0) {
    const mine = pressureTime(afterRun, value.from, reads);
    const theirs = pressureTime(beforeRun, oldPressure, reads);
    if (mine.words.length && theirs.words.length && !isSameTime(theirs, mine)) return null;
  }
  // "Gave metformin. Hold on, lisinopril given", "…, wait, gave lisinopril": a medication with a status of its
  // own after a pause is another dose, and every one before stays; the same one said again too, but where it is
  // plainly the one dose. The status may be said past a comma ("Wait, lisinopril, she refused it").
  const doseEnd = clauseEndOf(afterRun, value.from);
  const dose = plain.slice(value.from, doseEnd);
  const isName = (w: string) => w.length >= 3 && isMedication(w);
  // "No wait" puts a medication right; only one of several said before is that one again, and no other's.
  const doseName = dose.find(isName);
  // Said again whole ("no wait, I gave lisinopril"), it puts right what was given.
  const isOneOfSeveral =
    marker.words.includes("wait") &&
    !plain.slice(0, doseEnd).includes("gave") &&
    beforeRun.words.includes(doseName ?? "") &&
    beforeRun.words.some((w) => isName(w) && w !== doseName);
  if (doseName && (marker.setOff || isOneOfSeveral)) {
    const hasStatus = (ws: readonly string[]) => ws.some((_, k) => statusAt(ws, k) > 0);
    const own = hasStatus(dose);
    // Past a clause that says nothing of how it went, but a time or a strength: "lisinopril, at 9, she refused it".
    const afterValues = valuesIn(afterRun, isMedication, isSymptom).filter(
      (v) => v.kind === "time" || (v.kind === "amount" && v.measure === "unit"),
    );
    const isAside = (from: number, to: number) =>
      plain
        .slice(from, to)
        .every(
          (w, k) =>
            FILLERS.has(w) ||
            YES.has(w) ||
            BESIDE_A_TIME.has(w) ||
            afterValues.some((v) => v.from <= from + k && from + k < v.to),
        );
    // "she didn't take it" says how it went too.
    const saysHow = (ws: readonly string[]) =>
      hasStatus(ws) || ws.some((w, k) => isNegation(w) && /^(?:take|have|want|get)$/.test(ws[k + 1] ?? ""));
    let nextFrom = doseEnd;
    let nextEnd = doseEnd;
    let asideEnd = doseEnd;
    // "lisinopril and she refused it", with no comma, goes on to how it went too.
    while (
      nextEnd < plain.length &&
      (afterRun.stops.has(nextEnd - 1) || (nextEnd === doseEnd && BREAKS.includes(plain[nextEnd]!)))
    ) {
      asideEnd = nextFrom = nextEnd;
      nextEnd = clauseEndOf(afterRun, nextFrom);
      if (nextEnd === nextFrom) {
        // An "and" ends it at once ("lisinopril, and metformin"), but where it goes on to how this one went
        // ("lisinopril, and she refused it").
        let said = nextFrom;
        while (BREAKS.includes(plain[said] ?? "")) said++;
        let saidTo = clauseEndOf(afterRun, said);
        // "…, and, um, she refused it".
        while (
          saidTo > said &&
          saidTo < plain.length &&
          plain.slice(said, saidTo).every((w) => FILLERS.has(w))
        ) {
          said = saidTo;
          saidTo = clauseEndOf(afterRun, said);
        }
        const words = plain.slice(said, saidTo);
        if (saysHow(words) && !words.some(isName)) [nextFrom, nextEnd] = [said, saidTo];
        break;
      }
      if (!isAside(nextFrom, nextEnd)) break;
    }
    const next = plain.slice(nextFrom, nextEnd);
    // "…, wait, it was the lisinopril, she took it with food": which medication is put right, and it was given.
    const putRight =
      plain.slice(0, value.from).some((w) => w === "was" || w === "it's") &&
      next.some((w) => GIVEN.has(w)) &&
      !next.some(isNegation);
    if (own || (saysHow(next) && !next.some(isName) && !putRight)) {
      const from = value.from;
      const upTo = (to?: number) => runOf(text, after.slice(from, to));
      // "… Tylenol. To dad." goes on to whom it was for.
      const goesOnTo = after[sentence.length];
      const ownTo =
        goesOnTo && /^(?:to|for)$/.test(goesOnTo.w)
          ? after.filter((w) => w.end <= sentenceEnd(text, goesOnTo.end)).length
          : sentence.length;
      const again = sameDoseAgain(
        beforeRun,
        {
          dose: upTo(doseEnd),
          how: upTo(own ? doseEnd : nextEnd),
          own: upTo(ownTo),
          told: runOf(text, after.slice(0, ownTo)),
          sentence: upTo(after.filter((w) => w.end <= toldEnd(text, ownEnd, reads)).length),
          rest: upTo(),
        },
        reads,
      );
      // Its own sentence, so that how it went is read with it ("lisinopril, she took it too").
      if (!again && !own) {
        const head = text.slice(0, markerStart).replace(TRAILING_FILLERS, "");
        // What stood between is said with the medication ("lisinopril at 9, she refused it"), a mere filler not at all.
        const aside = after.slice(doseEnd, asideEnd).filter((one) => !FILLERS.has(one.w) && !YES.has(one.w));
        const its = [text.slice(after[from]!.start, after[doseEnd - 1]!.end), ...aside.map((one) => one.w)];
        const tail = `${its.join(" ")}, ${text.slice(after[nextFrom]!.start)}`;
        return { text: `${head}${/[.!?]$/.test(head) || !head ? "" : "."} ${tail}`.trim() };
      }
      if (!again) return null;
      // Without a status of its own ("wait, one Tylenol, I gave it") its amount is put right below.
      if (own) {
        const { was, now, kept, nowEnd, end: wasEnd } = again;
        const between = text.slice(before[wasEnd - 1]!.end, markerStart).replace(TRAILING_FILLERS, "");
        const keptText = kept ? ` ${text.slice(before[kept.from]!.start, before[kept.to - 1]!.end)}` : "";
        return {
          text:
            text.slice(0, before[was.from]!.start) +
            text.slice(after[from + now.from]!.start, after[from + nowEnd - 1]!.end) +
            keptText +
            (/^[.!?]$/.test(between) ? "" : between) +
            text.slice(after[from + nowEnd - 1]!.end),
        };
      }
    }
  }
  const values = valuesIn(beforeRun, isMedication, isSymptom);
  // "at three, no, two thirty": an hour and its minutes in words, which are a time only after one.
  if (value.kind === "number" && values.some((v) => v.kind === "time" && v.clock)) {
    const spoken = findTime(["at", ...plain.slice(value.from)]);
    const clock = spoken && "clock" in spoken.spec ? spoken.spec.clock : undefined;
    let to = value.from;
    while (spoken?.used.has(to - value.from + 1)) to++;
    if (clock?.minute && to > value.to)
      value = { kind: "time", from: value.from, to, clock: true, n: clock.hour };
  }
  const found = value;
  const isLast = (v: Value) => beforeRun.words.slice(v.to).every((w) => FILLERS.has(w));
  // A pulse, oxygen or weight is never a pressure's upper number: only one said alone, or as a blood pressure.
  const standsAsPressure = (v: Value) => {
    const label = beforeRun.words
      .slice(0, v.from)
      .filter((w) => !FILLERS.has(w) && !ROUGHLY.has(w))
      .at(-1);
    return isLast(v) && (label === undefined || PRESSURE_WORDS.has(label));
  };
  const hasPressure = values.some((v) => v.kind === "pressure");
  const fitting = values.filter(
    (v) =>
      fits(v, found) &&
      // "at 8, no, just one": a count, never the hour.
      !(hedged && found.kind === "number" && v.kind === "time") &&
      // "bp 130/80, pulse 72, no, 138/82": the pressure said before, never the pulse.
      !(found.kind === "pressure" && v.kind === "number" && (hasPressure || !standsAsPressure(v))),
  );
  // "at 1300, sorry 1200": four digits put right a time, when there is one.
  const candidates =
    found.hhmm && fitting.some((v) => v.kind === "time") ? fitting.filter((v) => v.kind === "time") : fitting;
  let old = candidates.at(-1);
  const firstOld = old;
  const beforeWords = before.map((w) => w.w);
  // A symptom or side put right takes the words said with it: "pain 3, sorry nausea 4" puts "nausea 4" for
  // "pain 3", "r leg 8, actually l leg" puts "l leg" for "r leg". Only one said just before, with nothing
  // but fillers (and for a side, ratings) between: "rash on her left arm, pain 4, sorry right" puts nothing right.
  const saidLast = (from: number, ratings: boolean) => {
    for (let k = from; k < before.length;) {
      const rating =
        ratings && values.find((v) => v.from === k && (v.kind === "severity" || v.kind === "number"));
      if (rating) k = rating.to;
      else if (FILLERS.has(beforeWords[k]!)) k++;
      else return false;
    }
    return true;
  };
  if (value.kind === "symptom") {
    const oldRating = old && ratingAfter(beforeRun, old.to, reads);
    // Only a symptom's whole name: "back pain 3, sorry nausea 4" may be either pain.
    const prev = old && beforeWords[old.from - 1];
    const whole =
      !!old &&
      (prev === undefined ||
        beforeRun.stops.has(old.from - 1) ||
        FILLERS.has(prev) ||
        BEFORE_A_SYMPTOM.has(prev) ||
        BREAKS.includes(prev) ||
        values.some((v) => v.to === old!.from));
    if (!whole || !saidLast(oldRating?.to ?? old!.to, false)) old = undefined;
    else if (oldRating && ratingAfter(afterRun, value.to, reads)) old = { ...old!, to: oldRating.to };
    if (!old && marker.strength === "sure") {
      // "a favor, I mean a fever": the word said just before the correction, misheard.
      let k = before.length - 1;
      while (k >= 0 && FILLERS.has(beforeWords[k]!)) k--;
      if (
        k >= 0 &&
        !values.some((v) => v.from <= k && k < v.to) &&
        alike(beforeWords[k]!, plain[value.from]!)
      )
        old = { kind: "symptom", from: k, to: k + 1 };
    }
    if (!old) return null;
    value = { ...value, to: ratingAfter(afterRun, value.to, reads)?.to ?? value.to };
  } else if (value.kind === "side") {
    if (!old) return null;
    const newTail = tailOf(afterRun, value.to, reads);
    const oldTail = tailOf(beforeRun, old.to, reads);
    if (!saidLast(oldTail, true)) return null;
    const length = newTail - value.to;
    // "r leg, actually l leg": the same words after it are put with it; other words take the place of those before.
    const same = plain
      .slice(value.to, newTail)
      .every((w, n) => old!.to + n < oldTail && beforeWords[old!.to + n] === w);
    old = { ...old, to: length === 0 ? old.to : same ? old.to + length : oldTail };
    value = { ...value, to: newTail };
  }
  // A maybe taken only because a medication follows its value is no correction where it can't be placed.
  let loose = false;
  if (marker.strength === "maybe") {
    // A maybe ends its clause with the value ("Pain 5, no 8pm dose" is no correction).
    const next = plain[value.to];
    const timed = next === "at" || !!(next && findTime(plain.slice(value.to))?.used.has(0));
    // "metformin at 8am, sorry lisinopril at 9am": a medication with its own time, after one with its own, is its own dose.
    const ownTime =
      (value.kind === "name" || value.measure === "name") &&
      !!old &&
      values.some((v) => v.kind === "time" && v.from >= old.to);
    // "10 mg, sorry 5 her Tylenol": a medication named past a word or two after the value is the next thing said.
    let k = value.to;
    while (k < plain.length && FILLERS.has(plain[k]!) && !afterRun.stops.has(k - 1)) k++;
    const opensNext =
      (value.kind === "number" || value.kind === "severity" || value.kind === "amount") &&
      k > value.to &&
      k < plain.length &&
      !afterRun.stops.has(k - 1) &&
      plain[k]!.length >= 3 &&
      isMedication(plain[k]!);
    const ends =
      value.to === plain.length ||
      /^[,.!?;:]/.test(text.slice(after[value.to - 1]!.end)) ||
      next === "it" ||
      next === "now" ||
      next === "and" ||
      next === "then" ||
      next === "&" ||
      next === "+" ||
      statusAt(plain, value.to) > 0 ||
      (timed && !ownTime);
    loose = !ends && opensNext;
    if (!old || !(ends || opensNext)) return null;
  }
  const unplaced: Step = loose ? null : { note: true };
  if (!old) return unplaced;
  // "130 over 80, no, 138": which of the two it puts right is a guess.
  if (value.kind === "number" && old.kind === "pressure") return unplaced;
  // A bare number that could be a time or a rating before it is a guess ("pain 3 at 8am, I mean 4"); after
  // a sure one, only when the time is the nearer ("Her pain is a 5. Pardon me, an 8" is the rating).
  if (
    value.kind === "number" &&
    (marker.strength === "maybe" || old.kind === "time") &&
    candidates.some((c) => (c.kind === "time") !== (old.kind === "time"))
  )
    return unplaced;
  // "lactulose, bound up, sorry lactulose given": the same name again puts nothing right.
  const spoken = (ws: readonly string[], v: Value) => ws.slice(v.from, v.to).join(" ");
  if (value.kind === "name" && old.kind === "name" && spoken(plain, value) === spoken(beforeWords, old))
    return null;
  // "gave 1 metformin, no 2 lisinopril": a "no" before another medication's count says none was given.
  const named = (ws: readonly string[], from: number, to: number) =>
    ws
      .slice(from, to)
      .filter((w) => w.length >= 3 && isMedication(w))
      .at(-1);
  if (
    negated &&
    value.measure === "name" &&
    named(plain, value.from, value.to) !== named(beforeWords, 0, old.to)
  )
    return null;
  // "10 mg, sorry 5 Atorvastatin": a count of tablets for a weight, or the other way, is a guess.
  if (old.measure && value.measure && old.measure !== value.measure) return unplaced;
  // A bare number puts right only an amount's number: "10 mg, sorry 5" is 5 mg, "two metformin, sorry three" three metformin.
  const numberOnly = value.kind === "number" && old.kind === "amount";
  const placed = old.kind === "time" ? timeSpan(before, old, plain, value) : { ...old, suffix: "" };
  if (!placed) return unplaced;
  const span = placed;
  // "pain 5 this morning, sorry 8am": the number may be a rating or the hour; either way is a guess.
  if (old.hourWord && span.from === old.from) return unplaced;
  // "yesterday at twenty hundred, correction, twenty two hundred": only the hour after its "at".
  let atWord = -1;
  if (value.hour24)
    for (let k = Math.max(0, span.from - 1); k < span.to; k++) if (before[k]!.w === "at") atWord = k;
  const oldFrom = Math.max(span.from, atWord + 1);
  const lead = value.hour24 && atWord < 0 ? "at " : "";
  const oldWords = before.slice(oldFrom, numberOnly && old.numberTo ? old.numberTo : span.to);
  const kept = numberOnly && old.numberTo ? text.slice(oldWords.at(-1)!.end, before[old.to - 1]!.end) : "";
  // "at nine, no, at 10": one "at".
  const said = before[span.from - 1]?.w === "at" && plain[value.from] === "at" ? value.from + 1 : value.from;
  const newWords = after.slice(said, value.to);
  const oldStart = oldWords[0]!.start;
  const oldEnd = before[span.to - 1]!.end;
  // A rating is put as one ("4 outta 10": 4/10), so the words around it stay out of its name and note.
  const replacement =
    value.kind === "severity"
      ? `${value.n}/10`
      : numberOnly && old.unit
        ? `${value.n}${old.unit}`
        : lead + text.slice(newWords[0]!.start, newWords.at(-1)!.end) + placed.suffix + kept;

  // The other values the correction carries in its clause ("I mean lisinopril refused", "sorry 4 today"):
  // each puts right the one of its kind before; one with none before stays where it is said.
  let clauseEnd = value.to;
  if (!afterRun.stops.has(value.to - 1))
    while (clauseEnd < plain.length && !["and", "then", "&", "+"].includes(plain[clauseEnd]!))
      if (afterRun.stops.has(clauseEnd++)) break;
  const extras = valuesIn(runOf(text, after.slice(value.to, clauseEnd)), isMedication, isSymptom).map(
    (e) => ({
      ...e,
      from: e.from + value.to,
      to: e.to + value.to,
    }),
  );
  const edits = [{ start: oldStart, end: oldEnd, text: replacement }];
  const removed: { start: number; end: number }[] = [];
  const used = new Set<Value>([old, ...(firstOld ? [firstOld] : [])]);
  // Only a value in the clause of the one put right ("10 ml of her lactulose, held no wait gave lisinopril"
  // keeps the lactulose; "donepezil and held no wait gave lisinopril" the donepezil).
  const sameClause = (c: Value) => {
    const [from, to] = c.from < old.from ? [c.to - 1, old.from] : [old.to - 1, c.from];
    for (let k = from; k < to; k++)
      if (beforeRun.stops.has(k) || ["and", "then", "&", "+"].includes(beforeWords[k + 1] ?? ""))
        return false;
    return true;
  };
  // Each value said right after it ("lisinopril refused at 9"), until one with nothing of its kind before.
  let next = value.to;
  for (const e of extras) {
    // A symptom or side carried after is said as it is.
    if (e.kind === "symptom" || e.kind === "side") break;
    if (plain.slice(next, e.from).some((w) => !["at", "on", "it"].includes(w))) break;
    // "nine, no wait, ten this morning": a time's other part read with it, when it puts right the whole.
    if (fits(old, e)) {
      if (e.from === next && span.from === old.from && span.to === old.to && !placed.suffix) break;
      // "tuesday 7pm, i mean wednesday 8": two values for the one put right is a guess.
      return unplaced;
    }
    const counterpart = values
      .filter((c) => !used.has(c) && (c.to <= span.from || c.from >= span.to) && sameClause(c) && fits(c, e))
      .at(-1);
    if (!counterpart) break;
    // A bare number beside another value is a guess at what it puts right.
    if (e.kind === "number") return unplaced;
    const where =
      counterpart.kind === "time" ? timeSpan(before, counterpart, plain, e) : { ...counterpart, suffix: "" };
    if (!where || (counterpart.hourWord && where.from === counterpart.from)) return unplaced;
    used.add(counterpart);
    edits.push({
      start: before[where.from]!.start,
      end: before[where.to - 1]!.end,
      text: text.slice(after[e.from]!.start, after[e.to - 1]!.end) + where.suffix,
    });
    // Its "at" or "on" goes with it, and "it" after a status ("refused it").
    const from = ["at", "on"].includes(plain[e.from - 1] ?? "") ? e.from - 1 : e.from;
    next = e.kind === "status" && plain[e.to] === "it" ? e.to + 1 : e.to;
    removed.push({ start: after[from - 1]!.end, end: after[next - 1]!.end });
  }
  // "gave metformin 10 mg, I mean lisinopril": an amount said for one medication isn't another's.
  if (value.kind === "name" && values.some((v) => v.kind === "amount" && !used.has(v) && sameClause(v)))
    return unplaced;

  const untilMark = text.slice(oldEnd, markerStart).replace(TRAILING_FILLERS, "");
  // "at 8. Wait, it was 9.": one period; and none before the new value's own time ("BP 130/80. Wait, 138/82 at 9").
  const goesOn =
    /^\s*(?:[.!?]|$)/.test(text.slice(newWords.at(-1)!.end)) ||
    (value.to < plain.length &&
      !/[.!?]/.test(text.slice(newWords.at(-1)!.end, after[value.to]!.start)) &&
      timesIn(plain.slice(value.to)).has(0));
  const between = /^[.!?]$/.test(untilMark) && goesOn ? "" : untilMark;
  let head = text.slice(0, oldEnd + between.length);
  for (const edit of edits.sort((a, b) => b.start - a.start))
    head = head.slice(0, edit.start) + edit.text + head.slice(edit.end);
  const restStart = newWords.at(-1)!.end;
  let rest = text.slice(restStart);
  // "…, 138/82, at 9": its time, past a comma, where nothing else is said.
  const isOnlyWhen =
    sentence.length > value.to &&
    timesIn(plain.slice(value.to, sentence.length)).size === sentence.length - value.to;
  for (const cut of removed.sort((a, b) => b.start - a.start))
    rest = rest.slice(0, cut.start - restStart) + rest.slice(cut.end - restStart);
  if (goesOn && isOnlyWhen) rest = rest.replace(/^,/, "");
  // "she refused it": the dose is the one before.
  if (value.kind === "status") rest = rest.replace(/^\s+it\b/i, "");
  return { text: head + rest };
};

const MAX_CORRECTIONS = 6;

/**
 * `text` with its self-corrections settled, or null when one can't be
 * placed: the line is then a note, never its first value saved as fact.
 * `isMedication` says whether a word names (or begins the name of) one of the
 * group's medications, `isSymptom` whether it is a word for something felt.
 */
export const settleCorrections = (
  text: string,
  isMedication: (word: string) => boolean,
  isSymptom: (word: string) => boolean = () => false,
): string | null => {
  let line = text;
  for (let n = 0; n < MAX_CORRECTIONS; n++) {
    const words = wordsOf(line);
    let step: Step = null;
    for (let i = 0; i < words.length && !step; i++) step = correctAt(line, words, i, isMedication, isSymptom);
    if (!step) return line;
    if ("note" in step) return null;
    line = step.text;
  }
  return line;
};
