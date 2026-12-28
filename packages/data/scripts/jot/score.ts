import type { AssistantAction } from "../../src/db/schema/assistant/assistantActions";
import type { QuickEntryReading, QuickEntryResult } from "../../src/db/schema/assistant/quickEntry";
import type { VitalReading } from "../../src/db/schema/timeline/vitals";
import type { Entry, JotList, Phrase, Sorted, When } from "./phrases";

import { assistantActionZSchema } from "../../src/db/schema/assistant/assistantActions";
import { labResultLine } from "../../src/db/schema/timeline/labValueText";
import { similarSymptoms } from "../../src/db/schema/timeline/symptomCatalog";
import { toDisplay, VITALS } from "../../src/db/schema/timeline/vitals";
import { FUTURE_DATE_MESSAGE, localDate } from "../../src/domain/core/entryTiming";
import { localTime } from "../../src/domain/todos/todoRules";
import { CAST, DAY_PARTS } from "./phrases";

// How a line's reading is scored against the entries it should make. Pure:
// whoever calls it passes the reader.

// ---------------------------------------------------------------------------
// What was read
// ---------------------------------------------------------------------------

/** Why Save would refuse a reading, and the field it waits on when it is one field's. */
export type Blocked = { field: string | null; why: string };
/** An entry as read, in cast names; `newItem` is a medication or provider to add, which no line here asks for. */
export type ReadEntry = (Entry | { kind: "newItem"; item: string; name: string }) & { blocked?: Blocked };
/** Reads a line as entries. */
export type Reader = (line: string) => ReadEntry[];

const nameOf = <T extends { id: string; name: string }>(rows: readonly T[], id: string): T["name"] => {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`Nothing in the cast has the id ${id}`);
  return row.name;
};

const whenOf = (instant: string): When => ({
  day: localDate(instant, CAST.timeZone),
  at: localTime(instant, CAST.timeZone).slice(0, 5),
});

const vitalText = (reading: VitalReading) => {
  const values = reading as Partial<Record<string, number | string | null>>;
  return VITALS[reading.type].fields
    .map((field) => {
      const value = values[field.key];
      return typeof value === "number" ? String(toDisplay(field, value, CAST.units)) : "";
    })
    .join("/");
};

const entryOf = (action: AssistantAction): Entry => {
  switch (action.type) {
    case "logDose":
      return {
        kind: "dose",
        medication: nameOf(CAST.medications, action.medicationId),
        status: action.status,
        ...(action.amount && { amount: action.amount }),
        ...(action.note && { note: action.note }),
        time: whenOf(action.occurredAt),
      };
    case "logSymptom":
      return {
        kind: "symptom",
        // A name close to one the group has is saved as that one.
        name: similarSymptoms(action.name, CAST.symptoms).similar[0]?.name ?? action.name,
        ...(typeof action.severity === "number" && { severity: action.severity }),
        ...(action.note && { note: action.note }),
        time: whenOf(action.occurredAt),
      };
    case "addTodo":
      return {
        kind: "todo",
        title: action.title,
        ...(action.assigneeId && { for: nameOf(CAST.members, action.assigneeId) }),
        ...(action.dueOn && {
          due: action.dueTime ? { day: action.dueOn, at: action.dueTime.slice(0, 5) } : { day: action.dueOn },
        }),
      };
    case "addEvent": {
      const [provider] = action.providerIds;
      const start = whenOf(action.occurredAt);
      return {
        kind: "event",
        title: action.title,
        ...(action.place && { place: action.place }),
        ...(provider && { provider: nameOf(CAST.providers, provider) }),
        start: action.allDay ? { day: localDate(action.occurredAt, CAST.timeZone) } : start,
        ...(action.endsAt && { end: whenOf(action.endsAt) }),
      };
    }
    case "addNote":
      return { kind: "note", text: [action.title, action.text].filter(Boolean).join("\n") };
    case "logNutrition":
      // No list asks for food or drink yet: one read is scored as the note it would otherwise be.
      return { kind: "note", text: [action.title, action.note].filter(Boolean).join("\n") };
    case "logVital":
      return {
        kind: "vital",
        readings: Object.fromEntries(action.readings.map((r) => [r.type, vitalText(r)])),
      };
    case "addLabResults":
      return {
        kind: "labs",
        results: (action.results ?? []).map((result) => labResultLine(result)),
        day: localDate(action.occurredAt, CAST.timeZone),
      };
    case "givePass":
      return {
        kind: "medTime",
        which: nameOf(CAST.passes, action.passId),
        time: whenOf(action.occurredAt),
      };
  }
};

const blockedOf = (reading: QuickEntryReading): Blocked | null => {
  const warning = reading.warnings.find((w) => w.blocking);
  if (warning) {
    const field = reading.asksAmount ? "amount" : warning.message === FUTURE_DATE_MESSAGE ? "time" : null;
    return { field, why: warning.message };
  }
  return reading.actions.every((a) => assistantActionZSchema.safeParse(a).success)
    ? null
    : { field: null, why: "Not a valid entry" };
};

/** What saving a parser's result as it stands would write: each part's first reading. */
export const entriesOf = (result: QuickEntryResult): ReadEntry[] =>
  result.parts.flatMap((part): ReadEntry[] => {
    const reading = part.readings[0];
    if (!reading) return [];
    if (reading.newItem)
      return [{ kind: "newItem", item: reading.newItem.kind, name: reading.newItem.name ?? "" }];
    const blocked = blockedOf(reading);
    return reading.actions.map((action) => ({ ...entryOf(action), ...(blocked && { blocked }) }));
  });

// ---------------------------------------------------------------------------
// Comparing one field
// ---------------------------------------------------------------------------

export type Mismatch =
  "missing" | "extra" | "unasked" | "wrong" | "too long" | "too short" | "final period" | "blocked" | "crash";

/** A text's words, without case and the punctuation around them. */
export const words = (text: string) =>
  text
    .toLocaleLowerCase("en-US")
    .split(/\s+/)
    .map((w) => w.replace(/^\p{P}+|\p{P}+$/gu, ""))
    .filter(Boolean);

/** Whether `part`'s words all come in `whole`, in order. */
const holds = (whole: readonly string[], part: readonly string[]) => {
  let at = 0;
  for (const w of whole) if (w === part[at]) at++;
  return at === part.length;
};

const endsInPeriod = (text: string) => /(^|[^.])\.$/.test(text.trim());

const compareText = (expected: string, read: string): Mismatch | null => {
  const bare = (text: string) =>
    text
      .toLocaleLowerCase("en-US")
      .replace(/\s+/g, "")
      .replace(/[.,;:!?…]+$/, "");
  if (bare(expected) === bare(read))
    return endsInPeriod(read) && !endsInPeriod(expected) ? "final period" : null;
  const [want, got] = [words(expected), words(read)];
  if (want.length && got.length > want.length && holds(got, want)) return "too long";
  if (got.length && want.length > got.length && holds(want, got)) return "too short";
  return "wrong";
};

/** How near each mismatch of a text is to right, nearest first. */
const NEARNESS: Partial<Record<Mismatch, number>> = { "final period": 1, "too long": 2, "too short": 2 };
const nearness = (mismatch: Mismatch) => NEARNESS[mismatch] ?? 3;

/** A text with several right spellings: right as any, else as near as the nearest. */
const compareAnyText = (expected: string | string[], read: string): Mismatch | null => {
  const found = [expected].flat().map((spelling) => compareText(spelling, read));
  if (found.includes(null)) return null;
  return (found as Mismatch[]).sort((a, b) => nearness(a) - nearness(b))[0] ?? "wrong";
};

const ONES = [
  ...["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"],
  ...["thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"],
];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const WHOLE_WORDS = new Map<string, number>([
  ...ONES.map((word, i): [string, number] => [word, i + 1]),
  ...TENS.map((word, i): [string, number] => [word, (i + 2) * 10]),
  ["couple", 2],
]);
const FRACTION_WORDS = new Map<string, number>([
  ["half", 0.5],
  ["halves", 0.5],
  ["quarter", 0.25],
  ["quarters", 0.25],
]);

const UNITS: Partial<Record<string, string>> = {
  tab: "tablet",
  pill: "tablet",
  cap: "capsule",
  milligram: "mg",
  microgram: "mcg",
  gram: "g",
  milliliter: "ml",
  millilitre: "ml",
  teaspoon: "tsp",
  tablespoon: "tbsp",
};

const unitOf = (word: string) => {
  const one = word === "patches" ? "patch" : word.replace(/(?<=..)s$/, "");
  return UNITS[one] ?? one;
};

/** A number one token says whole; "1/2" isn't one. */
const wholeOf = (word: string) => (/^\d*\.?\d+$/.test(word) ? Number(word) : WHOLE_WORDS.get(word));

const fractionOf = (word: string) => {
  const digits = /^(\d+)\/([1-9]\d*)$/.exec(word);
  return digits ? Number(digits[1]) / Number(digits[2]) : FRACTION_WORDS.get(word);
};

/**
 * An amount as a number and its unit: "1 1/2 tabs", "half a tablet", "a
 * tablet and a half", "three quarters", "twenty five mg", "15ml". Null when
 * it isn't one number: "40 mg half tablet" is a strength and an amount.
 */
const amountOf = (amount: string) => {
  const tokens = amount
    .toLocaleLowerCase("en-US")
    .replace(/½/g, " 1/2 ")
    .replace(/¼/g, " 1/4 ")
    .replace(/¾/g, " 3/4 ")
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/(\d)(?=[a-z])/g, "$1 ")
    .split(/[\s-]+/)
    .map((w) => w.replace(/[.,;]+$/, ""))
    .filter((w) => w && w !== "of");
  let whole: number | null = null;
  let fraction: number | null = null;
  let unit: string | null = null;
  /** Whether the token before was part of the whole number, so a word can go on with it: "twenty five". */
  let counting = false;
  /** Whether an "and" came since the unit: "a tablet and a half" adds up. */
  let joined = false;
  for (const [i, word] of tokens.entries()) {
    if (word === "and") {
      joined = true;
      continue;
    }
    const next = tokens[i + 1] ?? "";
    if (word === "a" || word === "an") {
      // "a half", "a couple" and "a hundred" are the number's own; "half a tablet" has its number; "a tablet" is one.
      const leads = fractionOf(next) !== undefined || ["couple", "hundred", "thousand"].includes(next);
      if (!leads && whole === null && fraction === null) whole = 1;
      counting = false;
      continue;
    }
    if (word === "hundred" || word === "thousand") {
      if (whole !== null && !counting) return null;
      // "two thousand five hundred": only the five are hundreds.
      const last: number = (whole ?? 0) % 1000;
      const times = word === "hundred" ? 100 : 1000;
      whole = word === "hundred" ? (whole ?? 0) - last + (last || 1) * times : (whole ?? 1) * times;
      counting = true;
      continue;
    }
    const part = fractionOf(word);
    const apart = whole !== null && unit !== null && !joined;
    if (part !== undefined) {
      if (fraction !== null || apart) return null;
      fraction = part;
      counting = false;
      continue;
    }
    const n = wholeOf(word);
    if (n === undefined) {
      // "tablet and a half", with no "a" before it.
      if (whole === null && fraction === null && next === "and") whole = 1;
      unit ??= unitOf(word);
      joined = false;
      counting = false;
      continue;
    }
    if (FRACTION_WORDS.has(next)) {
      // "three quarters", after a whole number too: "one and three quarters". The next token is spent.
      if (fraction !== null || apart) return null;
      fraction = n * FRACTION_WORDS.get(next)!;
      tokens.splice(i + 1, 1);
      counting = false;
      continue;
    }
    if (fraction !== null) return null;
    if (whole === null) whole = n;
    else {
      // A word goes on only with a round number above it: "twenty five", "a hundred twenty", never "1 2".
      const place =
        whole % 1000 === 0 ? 1000 : whole % 100 === 0 ? 100 : whole >= 20 && whole % 10 === 0 ? 10 : 0;
      if (!counting || !WHOLE_WORDS.has(word) || n >= place) return null;
      whole += n;
    }
    counting = true;
  }
  return whole === null && fraction === null ? null : { value: (whole ?? 0) + (fraction ?? 0), unit };
};

/** The same number, and the same unit when both name one. */
const sameAmount = (a: string, b: string) => {
  if (compareText(a, b) === null) return true;
  const [x, y] = [amountOf(a), amountOf(b)];
  return !!x && !!y && x.value === y.value && (!x.unit || !y.unit || x.unit === y.unit);
};

const clockMinutes = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3));
/** Whole days from one ISO date to another. */
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Whether a read time is one the expected time allows: to the minute, anywhere in its part, or any time that day. */
const fitsTime = (expected: When, read: When) => {
  const moment = (when: When): { day: string; at?: string; part?: keyof typeof DAY_PARTS } =>
    when === "now" ? { day: CAST.today, at: CAST.clock } : when;
  const [want, got] = [moment(expected), moment(read)];
  if (want.at) return want.day === got.day && want.at === got.at;
  if (!want.part) return want.day === got.day;
  if (!got.at) return false;
  const [from, to] = DAY_PARTS[want.part];
  const minutes = daysBetween(want.day, got.day) * 24 * 60 + clockMinutes(got.at);
  return minutes >= from * 60 && minutes < to * 60;
};

const sameReadings = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([type, v]) => b[type] === v);

type Compare = (expected: never, read: never) => Mismatch | null;
const same =
  (test: (expected: never, read: never) => boolean): Compare =>
  (expected, read) =>
    test(expected, read) ? null : "wrong";
const exact = same((a: unknown, b: unknown) => a === b);
const time = same(fitsTime);

/** Each kind's fields, the one that says which entry it is first. */
const FIELDS: Record<Entry["kind"], Record<string, Compare>> = {
  dose: { medication: exact, status: exact, amount: same(sameAmount), note: compareText, time },
  symptom: { name: compareAnyText, severity: exact, note: compareText, time },
  todo: { title: compareText, for: exact, due: time },
  event: { title: compareText, place: compareText, provider: exact, start: time, end: time },
  note: { text: compareText },
  vital: { readings: same(sameReadings) },
  medTime: { which: exact, time },
  labs: { results: same((a: string[], b: string[]) => a.join("\n") === b.join("\n")), day: exact },
};

// ---------------------------------------------------------------------------
// Comparing entries
// ---------------------------------------------------------------------------

/**
 * One thing read wrong. `field` is null when it is the whole entry, and
 * `entry` is "line" when the reader crashed. `index` is the expected entry's
 * place, null for an extra one.
 */
export type Difference = {
  entry: ReadEntry["kind"] | "line";
  field: string | null;
  mismatch: Mismatch;
  index: number | null;
  expected?: unknown;
  read?: unknown;
};

const fieldOf = (entry: ReadEntry, field: string) => (entry as Record<string, unknown>)[field];

/** The usual amount of the medication a dose was read as. */
const isUsualAmount = (read: ReadEntry, amount: unknown) => {
  if (read.kind !== "dose" || typeof amount !== "string") return false;
  const usual = CAST.medications.find((m) => m.name === read.medication)?.dose;
  return !!usual && sameAmount(usual, amount);
};

const compareFields = (expected: Entry, read: ReadEntry, index: number): Difference[] =>
  Object.entries(FIELDS[expected.kind]).flatMap(([field, compare]): Difference[] => {
    const [want, got] = [fieldOf(expected, field), fieldOf(read, field)];
    const mismatch =
      want === undefined
        ? // No amount said: the usual one may be filled in.
          got === undefined || (field === "amount" && isUsualAmount(read, got))
          ? null
          : "unasked"
        : got === undefined
          ? "missing"
          : compare(want as never, got as never);
    return mismatch ? [{ entry: expected.kind, field, mismatch, index, expected: want, read: got }] : [];
  });

/** How unlike two entries of a kind are: which thing it is weighs more than all the rest. */
const unlikeness = (expected: Entry, read: ReadEntry) => {
  const [identity] = Object.keys(FIELDS[expected.kind]);
  return compareFields(expected, read, 0).reduce(
    (sum, d) => sum + (d.field === identity ? 10 * nearness(d.mismatch) : 1),
    read.blocked ? 0.5 : 0,
  );
};

/** More than any pair of one kind costs, so every entry that can have a pair gets one. */
const UNPAIRED = 1000;

/** For each expected entry, the place of the read entry it pairs with (or null): the most alike pairing overall. */
const pairUp = (expected: readonly Entry[], read: readonly ReadEntry[]): (number | null)[] => {
  const costs = expected.map((e) => read.map((r) => (r.kind === e.kind ? unlikeness(e, r) : null)));
  type Pairing = { cost: number; pairs: (number | null)[] };
  // Four phrases can make a dozen entries: each set of used readings is worked out once.
  const known = new Map<string, Pairing>();
  const best = (i: number, used: readonly number[]): Pairing => {
    if (i === expected.length) return { cost: 0, pairs: [] };
    const key = `${i}:${[...used].sort((a, b) => a - b).join()}`;
    const before = known.get(key);
    if (before) return before;
    const without = best(i + 1, used);
    let found: Pairing = { cost: UNPAIRED + without.cost, pairs: [null, ...without.pairs] };
    costs[i]!.forEach((cost, j) => {
      if (cost === null || used.includes(j)) return;
      const rest = best(i + 1, [...used, j]);
      if (cost + rest.cost < found.cost) found = { cost: cost + rest.cost, pairs: [j, ...rest.pairs] };
    });
    known.set(key, found);
    return found;
  };
  return best(0, []).pairs;
};

/** Everything wrong with what was read, the expected entries' first; none when the line is right. */
export const scoreLine = (read: readonly ReadEntry[], expected: readonly Entry[]): Difference[] => {
  const pairs = pairUp(expected, read);
  const paired = expected.flatMap((want, index): Difference[] => {
    const at = pairs[index];
    const got = at === null || at === undefined ? undefined : read[at];
    if (!got) return [{ entry: want.kind, field: null, mismatch: "missing", index, expected: want }];
    const { blocked } = got;
    const refused: Difference[] = blocked
      ? [{ entry: want.kind, field: blocked.field, mismatch: "blocked", index, read: blocked.why }]
      : [];
    // An entry refused whole has no fields to judge; one waiting on a field has the others.
    if (blocked?.field === null) return refused;
    return [...refused, ...compareFields(want, got, index).filter((d) => d.field !== blocked?.field)];
  });
  const extra = read.flatMap((got, j): Difference[] =>
    pairs.includes(j) ? [] : [{ entry: got.kind, field: null, mismatch: "extra", index: null, read: got }],
  );
  return [...paired, ...extra];
};

/** What groups failures into a problem: the entry's kind, the field and the kind of mismatch. */
export const signatureOf = ({ entry, field, mismatch }: Difference) =>
  [entry, field, mismatch].filter((part) => part !== null).join(" · ");

// ---------------------------------------------------------------------------
// Lines and the summary
// ---------------------------------------------------------------------------

/** A phrase on its own; the drawn combinations that count; the ones that never do; the sorted ones kept. */
export type Pass = "bare" | "fixed" | "random" | "pinned";

/** A combination by its phrases' ids, in order, and what stands between them. */
export type ComboKey = { phrases: string[]; separators: string[] };
export const comboId = ({ phrases }: Pick<ComboKey, "phrases">) => phrases.join(" + ");

/**
 * The smallest part of a combination that fails in some way by itself, down
 * to one phrase; or a phrase sorted as a bug that reads right alone and not
 * in the combination, whose line is then the combination's.
 */
export type Cause = ComboKey & {
  line: string;
  /** What it accounts for of the combination's failure, as the part itself fails. */
  differences: Difference[];
  /** How the phrase was sorted, when it is one. */
  sorted?: Sorted;
};

/** One line run. */
export type LineResult = {
  id: string;
  /** The phrase's list; null for a combination. */
  list: string | null;
  voice: JotList["voice"];
  pass: Pass;
  combo?: ComboKey & { order: "forward" | "reversed" };
  line: string;
  expected: Entry[];
  /** Null when the reader crashed. */
  read: ReadEntry[] | null;
  differences: Difference[];
  right: boolean;
  sorted?: Sorted;
  /** Why a combination failed: together they account for all its differences. */
  causes?: Cause[];
};

/**
 * A pinned combination, and the signatures it marks as sorted: its joining's,
 * while that still fails as it was sorted. Fixed once the joining breaks
 * nothing, whatever its phrases do alone.
 */
export type PinResult = LineResult & { sorts: string[]; fixed: boolean };

/**
 * Reads a line and scores it against each of its right answers: right as
 * any, else by the nearest. The first is the one it counts as, so a line's
 * fields are the same ones however it was read right.
 */
export const readAndScore = (
  line: string,
  answers: readonly [Entry[], ...Entry[][]],
  reader: Reader,
): Pick<LineResult, "line" | "expected" | "read" | "differences"> => {
  const [first, ...others] = answers;
  try {
    const read = reader(line);
    let best = { expected: first, differences: scoreLine(read, first) };
    for (const expected of others) {
      if (!best.differences.length) break;
      const differences = scoreLine(read, expected);
      if (differences.length < best.differences.length)
        best = { expected: differences.length ? expected : first, differences };
    }
    return { line, read, ...best };
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    const crash: Difference = { entry: "line", field: null, mismatch: "crash", index: null, read: why };
    return { line, expected: first, read: null, differences: [crash] };
  }
};

/** Every right answer of a phrase: what it should make, and an exception's second reading. */
export const answersOf = ({ expected, sorted }: Phrase): [Entry[], ...Entry[][]] => [
  expected,
  ...(sorted?.as === "exception" ? [sorted.accept] : []),
];

/** Reads a phrase on its own and scores it. An exception's second reading is right too. */
export const scorePhrase = (
  list: Pick<JotList, "name" | "voice">,
  phrase: Phrase,
  reader: Reader,
): LineResult => {
  const { id, line, sorted } = phrase;
  const scored = readAndScore(line, answersOf(phrase), reader);
  return {
    id,
    list: list.name,
    voice: list.voice,
    pass: "bare",
    ...scored,
    // Nobody has said yet what a question's line should read as.
    right: !scored.differences.length && sorted?.as !== "question",
    ...(sorted && { sorted }),
  };
};

/** A count out of a total. */
export type Rate = { right: number; of: number };
/** A list's rates on its own lines, as a whole and by field ("dose amount"). */
export type ListSummary = {
  list: string;
  voice: JotList["voice"];
  version: number;
  lines: Rate;
  fields: Record<string, Rate>;
};
/** A voice's rates in a set of combinations, by how many phrases a line has, and by field over them all. */
export type SetSummary = {
  voice: JotList["voice"];
  pass: "fixed" | "random";
  sizes: Record<string, Rate>;
  /** Lines with a failure none of their phrases has alone. */
  joining: number;
  fields: Record<string, Rate>;
};
export type Problem = {
  signature: string;
  /** New while one of its phrases or combinations isn't sorted. */
  status: "new" | "sorted";
  count: number;
  /** The backlog items its sorted lines name. */
  items: string[];
  /** The phrases and the smallest combinations that fail so. */
  ids: string[];
  examples: { id: string; line: string; expected?: unknown; read?: unknown }[];
};
export type Summary = {
  lists: ListSummary[];
  sets: SetSummary[];
  /** Of all that counts. New ones first, then the largest. */
  problems: Problem[];
  /** Of the random set, which never counts. */
  randomProblems: Problem[];
  /** Phrases that read right now and pinned combinations whose joining does: their sorting can go. */
  fixed: { id: string; line: string; item?: string; pinned?: true }[];
  /** Phrases sorted as a bug that read right alone but not in counted combinations: their sorting stays. */
  unreached: { id: string; line: string; item: string; lines: number; example: string }[];
  questions: { id: string; line: string; ask: string }[];
};

/** Rates by field, over the expected entries that name it. An entry that wouldn't be saved has none right. */
const fieldRates = (results: readonly LineResult[]) => {
  const rates: Record<string, Rate> = {};
  for (const { expected, differences } of results)
    expected.forEach((entry, index) => {
      const mine = differences.filter((d) => d.index === index || d.mismatch === "crash");
      for (const field of Object.keys(FIELDS[entry.kind])) {
        if (fieldOf(entry, field) === undefined) continue;
        const rate = (rates[`${entry.kind} ${field}`] ??= { right: 0, of: 0 });
        rate.of++;
        if (!mine.some((d) => d.field === null || d.field === field)) rate.right++;
      }
    });
  return rates;
};

const EXAMPLES = 3;

const rateOf = (results: readonly LineResult[]): Rate => ({
  right: results.filter((r) => r.right).length,
  of: results.length,
});

/** A cause of two phrases or more: they fail by being joined. */
export const isJoining = ({ phrases }: ComboKey) => phrases.length > 1;

const problemsOf = (results: readonly LineResult[], pins: readonly PinResult[]): Problem[] => {
  type Failure = {
    id: string;
    line: string;
    difference: Difference;
    sorted: boolean;
    items: string[];
    /** The line run, which can have several causes. */
    result: LineResult;
  };
  const groups = new Map<string, Failure[]>();
  const add = (
    result: LineResult,
    id: string,
    line: string,
    differences: readonly Difference[],
    marksFor: (signature: string) => Sorted[],
  ) => {
    const seen = new Set<string>();
    for (const difference of differences) {
      const signature = signatureOf(difference);
      if (seen.has(signature)) continue;
      seen.add(signature);
      const marks = marksFor(signature);
      const items = marks.flatMap((mark) => (mark.as === "bug" ? [mark.item] : []));
      const failure: Failure = { id, line, difference, sorted: marks.length > 0, items, result };
      const group = groups.get(signature);
      if (group) group.push(failure);
      else groups.set(signature, [failure]);
    }
  };
  // An exception that still fails was read a third way, which nobody has sorted.
  const own = (sorted: Sorted | undefined) => (sorted && sorted.as !== "exception" ? [sorted] : []);
  for (const result of results) {
    if (!result.causes) {
      add(result, result.id, result.line, result.differences, () => own(result.sorted));
      continue;
    }
    // A combination fails as its smallest failing parts do.
    for (const cause of result.causes)
      add(result, comboId(cause), cause.line, cause.differences, (signature) =>
        isJoining(cause)
          ? pins.flatMap((pin) => (pin.sorts.includes(signature) && pin.sorted ? [pin.sorted] : []))
          : own(cause.sorted),
      );
  }
  return [...groups]
    .map(([signature, failures]): Problem => {
      const unsorted = failures.filter((f) => !f.sorted);
      // The unsorted ones are what's left to look at, each once however many lines it fails.
      const distinct = new Map<string, Failure>();
      for (const f of [...unsorted, ...failures.filter((f) => f.sorted)])
        if (!distinct.has(f.id)) distinct.set(f.id, f);
      return {
        signature,
        status: unsorted.length ? "new" : "sorted",
        count: new Set(failures.map((f) => f.result)).size,
        items: [...new Set(failures.flatMap((f) => f.items))],
        ids: [...distinct.keys()],
        examples: [...distinct.values()].slice(0, EXAMPLES).map(({ id, line, difference }) => ({
          id,
          line,
          expected: difference.expected,
          read: difference.read,
        })),
      };
    })
    .sort((a, b) => Number(a.status === "sorted") - Number(b.status === "sorted") || b.count - a.count);
};

const setsOf = (results: readonly LineResult[]): SetSummary[] =>
  (["fixed", "random"] as const).flatMap((pass) =>
    (["typed", "dictated"] as const).flatMap((voice): SetSummary[] => {
      const mine = results.filter((r) => r.pass === pass && r.voice === voice);
      if (!mine.length) return [];
      const sizes = [...new Set(mine.map((r) => r.combo?.phrases.length ?? 1))].sort((a, b) => a - b);
      return [
        {
          voice,
          pass,
          sizes: Object.fromEntries(
            sizes.map((size) => [size, rateOf(mine.filter((r) => r.combo?.phrases.length === size))]),
          ),
          joining: mine.filter((r) => r.causes?.some(isJoining)).length,
          fields: fieldRates(mine),
        },
      ];
    }),
  );

export const summarize = (
  lists: readonly JotList[],
  results: readonly LineResult[],
  pins: readonly PinResult[] = [],
): Summary => {
  const bare = results.filter((r) => r.pass === "bare");
  const random = results.filter((r) => r.pass === "random");
  /** The failures counted combinations put down to one phrase, by its id. */
  const failsIn = new Map<string, Cause[]>();
  for (const { causes } of [...results.filter((r) => r.pass === "fixed"), ...pins])
    for (const cause of causes ?? [])
      if (!isJoining(cause)) failsIn.set(comboId(cause), [...(failsIn.get(comboId(cause)) ?? []), cause]);
  return {
    lists: lists.map((list) => {
      const mine = bare.filter((r) => r.list === list.name);
      return {
        list: list.name,
        voice: list.voice,
        version: list.version,
        lines: rateOf(mine),
        fields: fieldRates(mine),
      };
    }),
    sets: setsOf(results),
    problems: problemsOf([...results.filter((r) => r.pass !== "random"), ...pins], pins),
    randomProblems: problemsOf(random, pins),
    fixed: [
      ...bare.flatMap(({ id, line, sorted, differences }) =>
        sorted?.as === "bug" && !differences.length && !failsIn.has(id)
          ? [{ id, line, item: sorted.item }]
          : [],
      ),
      ...pins.flatMap(({ id, line, sorted, fixed }) =>
        sorted && sorted.as !== "question" && fixed
          ? [{ id, line, pinned: true as const, ...(sorted.as === "bug" && { item: sorted.item }) }]
          : [],
      ),
    ],
    unreached: bare.flatMap(({ id, line, sorted, differences }) => {
      const combined = failsIn.get(id);
      return sorted?.as === "bug" && !differences.length && combined
        ? [{ id, line, item: sorted.item, lines: combined.length, example: combined[0]!.line }]
        : [];
    }),
    questions: [...bare, ...pins].flatMap(({ id, line, sorted }) =>
      sorted?.as === "question" ? [{ id, line, ask: sorted.ask }] : [],
    ),
  };
};
