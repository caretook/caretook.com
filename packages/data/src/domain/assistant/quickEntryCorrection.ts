import type { TimeSpec } from "./quickEntryTime";

import { spelledNumber } from "./quickEntryNumberWords";
import { findTime } from "./quickEntryTime";

// A line's self-corrections ("cough is 3 no sorry 4", "Metformin refused at
// 12:30, I mean 12:15", "Donepezil taken, no, she refused it"), settled
// before the line is split: the value said after the correction takes the
// place of the one of its kind before it, and is not read again on its own.
// Pure and client-safe; English only. The parser (quickEntry.ts) runs it.

/** What kind of value a run of words is. A bare number can be several. */
type Kind = "severity" | "amount" | "time" | "number" | "status" | "name";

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

const MARKERS: readonly { words: readonly string[]; strength: Strength; names?: false }[] = [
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
  ].map((words) => ({ words, strength: "maybe" as const })),
  // "no lisinopril" says none was given, never that it was another medication.
  { words: ["no"], strength: "maybe" as const, names: false as const },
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

/** Words that say someone said the "no" after them: "she said no". */
const SAID = new Set(["say", "says", "said", "saying"]);

/** What trails off before a correction (", uh", " no"), dropped with it. */
const TRAILING_FILLERS = /(?:[\s,:;—–-]+|\b(?:uh|um|er|oh|no|wait|sorry|so)\b)+$/i;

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
  ["given"],
  ["gave"],
  ["gvn"],
  ["taken"],
  ["took"],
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
  number: ["severity", "number", "amount", "time"],
  status: ["status"],
  name: ["name"],
};

const wordsOf = (text: string): Word[] =>
  [...text.matchAll(/\S+/g)].flatMap((m) => {
    const raw = m[0];
    const lead = /^[("'“‘[]*/.exec(raw)![0].length;
    const trail = /[)"'”’\].,!?:;]*$/.exec(raw.slice(lead))![0].length;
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

/**
 * The value that starts at word `i`, if any. A number beside a medication's
 * name is its amount ("tylenol 2", "two Tylenol").
 */
const valueAt = ({ words, stops }: Run, i: number, isMedication: (word: string) => boolean): Value | null => {
  const w = words[i]!;
  if (/^\d+(?:\.\d+)?\/10$/.test(w))
    return { kind: "severity", from: i, to: i + 1, n: Number(w.split("/")[0]) };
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
  return null;
};

/** The values in `words`, read left to right; a number just after a medication's name is its amount. */
const valuesIn = (run: Run, isMedication: (word: string) => boolean) => {
  const { words } = run;
  const values: Value[] = [];
  for (let i = 0; i < words.length;) {
    // "at 9am", "on Monday": the time starts after "at" or "on", which stay put when it's replaced.
    // "out of ten" is no value.
    const value =
      words[i] === "at" || words[i] === "on" || words[i - 1] === "of" || words[i - 1] === "outta"
        ? null
        : valueAt(run, i, isMedication);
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
  if (after.kind !== "number") return true;
  const n = after.n ?? 0;
  // An hour, or a 24-hour time run together ("1200").
  if (before.kind === "time") return !!before.clock && ((n >= 1 && n <= 12) || !!after.hhmm);
  if (before.kind === "severity") return n <= 10;
  return true;
};

const markerAt = (words: readonly Word[], i: number) =>
  MARKERS.find((m) => m.words.every((w, k) => words[i + k]?.w === w));

/**
 * Where the sentence holding `at` begins, after the last ". ", "! " or "? " before it (not after an
 * initial or "a.m."/"p.m."); with `back`, the sentence that many before it.
 */
const sentenceStart = (text: string, at: number, back = 0) => {
  const starts = [0];
  for (const m of text.slice(0, at).matchAll(/(?<![\s.][a-z]|\b[ap]\.m)[.!?]\s+/gi))
    starts.push(m.index + m[0].length);
  return starts[Math.max(0, starts.length - 1 - back)]!;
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
): Step => {
  const marker = markerAt(words, i);
  if (!marker) return null;
  // "she said no, metformin": a "no" someone said is a refusal, not a correction.
  if (marker.names === false && SAID.has(words[i - 1]?.w ?? "")) return null;
  const markerStart = words[i]!.start;
  // A hard break (";", a new line) ends what a correction reaches, either way.
  const chunkStart = Math.max(text.lastIndexOf(";", markerStart), text.lastIndexOf("\n", markerStart)) + 1;
  // A sure one may take back the sentence before ("Her pain is a 5. Pardon me, an 8."), a maybe only its own.
  const reach = Math.max(chunkStart, sentenceStart(text, markerStart, marker.strength === "sure" ? 1 : 0));
  const before = words.slice(0, i).filter((w) => w.start >= reach);
  const j = i + marker.words.length;
  const breakAt = /[;\n]/.exec(text.slice(words[j - 1]!.end));
  const end = breakAt ? words[j - 1]!.end + breakAt.index : text.length;
  const after = words.slice(j).filter((w) => w.end <= end);
  const afterRun = runOf(text, after);
  const plain = afterRun.words;
  let skipped = 0;
  let value: Value | null = null;
  for (let k = 0; k < plain.length && skipped <= MAX_FILLERS; k++) {
    // "no one gave it": a bare "no" opens no spelled number.
    const bareNo = marker.words.length === 1 && marker.words[0] === "no" && k === 0;
    const found = valueAt(afterRun, k, isMedication);
    if (found && !(bareNo && found.kind === "number" && !/^\d/.test(plain[k]!))) {
      value = found;
      break;
    }
    if (!FILLERS.has(plain[k]!) && !markerAt(after, k)) break;
    skipped++;
  }
  // "no lisinopril" says none was given; "Lipi, no, the lisinopril" takes the name back.
  const setOff = /^[,:]/.test(text.slice(words[i + marker.words.length - 1]!.end));
  // "sorry no latanoprost, forgot": a "no" just before a medication says none was given, as after a bare "no".
  const negated =
    (marker.names === false && !setOff) ||
    (!!value?.from && plain[value.from - 1] === "no" && !afterRun.stops.has(value.from - 1));
  if (value?.kind === "name" && negated) value = null;
  if (!value) {
    // "yesterday morning, I mean evening": a part of day alone may put right the time before, or not; a guess.
    // Not "no evening dose": the part of day ends its clause.
    const k = plain.findIndex((w, n) => !FILLERS.has(w) && !markerAt(after, n));
    const period =
      k >= 0 &&
      /^(?:morning|afternoon|evening|night|tonight)$/.test(plain[k]!) &&
      (k === plain.length - 1 || afterRun.stops.has(k));
    if (period && valuesIn(runOf(text, before), isMedication).some((v) => v.kind === "time"))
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
  const found = value;
  const beforeRun = runOf(text, before);
  const values = valuesIn(beforeRun, isMedication);
  const fitting = values.filter((v) => fits(v, found));
  // "at 1300, sorry 1200": four digits put right a time, when there is one.
  const candidates =
    found.hhmm && fitting.some((v) => v.kind === "time") ? fitting.filter((v) => v.kind === "time") : fitting;
  const old = candidates.at(-1);
  if (marker.strength === "maybe") {
    // A maybe ends its clause with the value ("Pain 5, no 8pm dose" is no correction).
    const next = plain[value.to];
    const timed = next === "at" || !!(next && findTime(plain.slice(value.to))?.used.has(0));
    // "metformin at 8am, sorry lisinopril at 9am": a medication with its own time, after one with its own, is its own dose.
    const ownTime =
      (value.kind === "name" || value.measure === "name") &&
      !!old &&
      values.some((v) => v.kind === "time" && v.from >= old.to);
    const ends =
      value.to === plain.length ||
      /^[,.!?;:]/.test(text.slice(after[value.to - 1]!.end)) ||
      next === "it" ||
      next === "and" ||
      next === "then" ||
      next === "&" ||
      next === "+" ||
      statusAt(plain, value.to) > 0 ||
      (timed && !ownTime);
    if (!old || !ends) return null;
  }
  if (!old) return { note: true };
  // A bare number that could be a time or a rating before it is a guess ("pain 3 at 8am, I mean 4"); after
  // a sure one, only when the time is the nearer ("Her pain is a 5. Pardon me, an 8" is the rating).
  if (
    value.kind === "number" &&
    (marker.strength === "maybe" || old.kind === "time") &&
    candidates.some((c) => (c.kind === "time") !== (old.kind === "time"))
  )
    return { note: true };
  // "lactulose, bound up, sorry lactulose given": the same name again puts nothing right.
  const beforeWords = before.map((w) => w.w);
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
  if (old.measure && value.measure && old.measure !== value.measure) return { note: true };
  // A bare number puts right only an amount's number: "10 mg, sorry 5" is 5 mg, "two metformin, sorry three" three metformin.
  const numberOnly = value.kind === "number" && old.kind === "amount";
  const placed = old.kind === "time" ? timeSpan(before, old, plain, value) : { ...old, suffix: "" };
  if (!placed) return { note: true };
  const span = placed;
  // "pain 5 this morning, sorry 8am": the number may be a rating or the hour; either way is a guess.
  if (old.hourWord && span.from === old.from) return { note: true };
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
  const extras = valuesIn(runOf(text, after.slice(value.to, clauseEnd)), isMedication).map((e) => ({
    ...e,
    from: e.from + value.to,
    to: e.to + value.to,
  }));
  const edits = [{ start: oldStart, end: oldEnd, text: replacement }];
  const removed: { start: number; end: number }[] = [];
  const used = new Set<Value>([old]);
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
    if (plain.slice(next, e.from).some((w) => !["at", "on", "it"].includes(w))) break;
    // "nine, no wait, ten this morning": a time's other part read with it, when it puts right the whole.
    if (fits(old, e)) {
      if (e.from === next && span.from === old.from && span.to === old.to && !placed.suffix) break;
      // "tuesday 7pm, i mean wednesday 8": two values for the one put right is a guess.
      return { note: true };
    }
    const counterpart = values
      .filter((c) => !used.has(c) && (c.to <= span.from || c.from >= span.to) && sameClause(c) && fits(c, e))
      .at(-1);
    if (!counterpart) break;
    // A bare number beside another value is a guess at what it puts right.
    if (e.kind === "number") return { note: true };
    const where =
      counterpart.kind === "time" ? timeSpan(before, counterpart, plain, e) : { ...counterpart, suffix: "" };
    if (!where || (counterpart.hourWord && where.from === counterpart.from)) return { note: true };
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
    return { note: true };

  const between = text.slice(oldEnd, markerStart).replace(TRAILING_FILLERS, "");
  let head = text.slice(0, oldEnd + between.length);
  for (const edit of edits.sort((a, b) => b.start - a.start))
    head = head.slice(0, edit.start) + edit.text + head.slice(edit.end);
  const restStart = newWords.at(-1)!.end;
  let rest = text.slice(restStart);
  for (const cut of removed.sort((a, b) => b.start - a.start))
    rest = rest.slice(0, cut.start - restStart) + rest.slice(cut.end - restStart);
  // "she refused it": the dose is the one before.
  if (value.kind === "status") rest = rest.replace(/^\s+it\b/i, "");
  return { text: head + rest };
};

const MAX_CORRECTIONS = 6;

/**
 * `text` with its self-corrections settled, or null when one can't be
 * placed: the line is then a note, never its first value saved as fact.
 * `isMedication` says whether a word names (or begins the name of) one of the
 * group's medications.
 */
export const settleCorrections = (text: string, isMedication: (word: string) => boolean): string | null => {
  let line = text;
  for (let n = 0; n < MAX_CORRECTIONS; n++) {
    const words = wordsOf(line);
    let step: Step = null;
    for (let i = 0; i < words.length && !step; i++) step = correctAt(line, words, i, isMedication);
    if (!step) return line;
    if ("note" in step) return null;
    line = step.text;
  }
  return line;
};
