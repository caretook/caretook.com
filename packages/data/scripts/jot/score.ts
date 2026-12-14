import type { AssistantAction } from "../../src/db/schema/assistant/assistantActions";
import type { QuickEntryReading, QuickEntryResult } from "../../src/db/schema/assistant/quickEntry";
import type { VitalReading } from "../../src/db/schema/timeline/vitals";
import type { Entry, JotList, Phrase, Sorted, When } from "./phrases";

import { assistantActionZSchema } from "../../src/db/schema/assistant/assistantActions";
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
    case "logVital":
      return {
        kind: "vital",
        readings: Object.fromEntries(action.readings.map((r) => [r.type, vitalText(r)])),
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

const words = (text: string) =>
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

const NUMBER_WORDS = new Map<string, number>([
  ...["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].map(
    (word, i): [string, number] => [word, i + 1],
  ),
  ["fifteen", 15],
  ["twenty", 20],
  ["half", 0.5],
  ["quarter", 0.25],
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

const numberOf = (word: string) => {
  const fraction = /^(\d+)\/([1-9]\d*)$/.exec(word);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  return /^\d*\.?\d+$/.test(word) ? Number(word) : (NUMBER_WORDS.get(word) ?? null);
};

/** An amount as a number and its unit: "1 1/2 tabs", "half a tablet", "15ml". Null when it isn't one number. */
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
    .filter((w) => w && w !== "of" && w !== "and");
  const articles = tokens.filter((w) => w === "a" || w === "an").length;
  const rest = tokens.filter((w) => w !== "a" && w !== "an");
  const numbers = rest.map(numberOf).filter((n) => n !== null);
  const unit = rest.find((w) => numberOf(w) === null);
  const [first = articles ? 1 : null, second = 0, ...more] = numbers;
  // A second number is only ever a whole one's fraction: "1 1/2", "one and a half".
  if (first === null || more.length || second >= 1) return null;
  return { value: first + second, unit: unit === undefined ? null : unitOf(unit) };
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
  const used = new Set<number>();
  const best = (i: number): { cost: number; pairs: (number | null)[] } => {
    if (i === expected.length) return { cost: 0, pairs: [] };
    let found: { cost: number; pairs: (number | null)[] } | null = null;
    costs[i]!.forEach((cost, j) => {
      if (cost === null || used.has(j)) return;
      used.add(j);
      const rest = best(i + 1);
      used.delete(j);
      if (!found || cost + rest.cost < found.cost)
        found = { cost: cost + rest.cost, pairs: [j, ...rest.pairs] };
    });
    const rest = best(i + 1);
    const without = { cost: UNPAIRED + rest.cost, pairs: [null, ...rest.pairs] };
    return found && (found as typeof without).cost <= without.cost ? found : without;
  };
  return best(0).pairs;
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

/** One line run. */
export type LineResult = {
  id: string;
  list: string;
  voice: JotList["voice"];
  pass: "bare";
  line: string;
  expected: Entry[];
  /** Null when the reader crashed. */
  read: ReadEntry[] | null;
  differences: Difference[];
  right: boolean;
  sorted?: Sorted;
};

/** Reads a phrase on its own and scores it. An exception's second reading is right too. */
export const scorePhrase = (
  list: Pick<JotList, "name" | "voice">,
  phrase: Phrase,
  reader: Reader,
): LineResult => {
  const { id, line, expected, sorted } = phrase;
  let read: ReadEntry[] | null = null;
  let differences: Difference[];
  try {
    read = reader(line);
    differences = scoreLine(read, expected);
    if (sorted?.as === "exception" && !scoreLine(read, sorted.accept).length) differences = [];
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    differences = [{ entry: "line", field: null, mismatch: "crash", index: null, read: why }];
  }
  return {
    id,
    list: list.name,
    voice: list.voice,
    pass: "bare",
    line,
    expected,
    read,
    differences,
    // Nobody has said yet what a question's line should read as.
    right: !differences.length && sorted?.as !== "question",
    ...(sorted && { sorted }),
  };
};

/** A count out of a total. */
export type Rate = { right: number; of: number };
/** A list's rates in one pass, as a whole and by field ("dose amount"). */
export type ListSummary = {
  list: string;
  voice: JotList["voice"];
  version: number;
  pass: LineResult["pass"];
  lines: Rate;
  fields: Record<string, Rate>;
};
export type Problem = {
  signature: string;
  /** New while one of its lines isn't sorted. */
  status: "new" | "sorted";
  count: number;
  /** The backlog items its sorted lines name. */
  items: string[];
  ids: string[];
  examples: { id: string; line: string; expected?: unknown; read?: unknown }[];
};
export type Summary = {
  lists: ListSummary[];
  /** New ones first, then the largest. */
  problems: Problem[];
  /** Lines sorted as a bug that read right now. */
  fixed: { id: string; line: string; item: string }[];
  questions: { id: string; line: string; ask: string }[];
};

/** An exception that still fails was read a third way, which nobody has sorted. */
const isSorted = ({ sorted }: LineResult) => !!sorted && sorted.as !== "exception";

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

const problemsOf = (results: readonly LineResult[]): Problem[] => {
  const groups = new Map<string, { result: LineResult; difference: Difference }[]>();
  for (const result of results) {
    const seen = new Set<string>();
    for (const difference of result.differences) {
      const signature = signatureOf(difference);
      if (seen.has(signature)) continue;
      seen.add(signature);
      groups.set(signature, [...(groups.get(signature) ?? []), { result, difference }]);
    }
  }
  return [...groups]
    .map(([signature, failures]): Problem => {
      const unsorted = failures.filter((f) => !isSorted(f.result));
      return {
        signature,
        status: unsorted.length ? "new" : "sorted",
        count: failures.length,
        items: [
          ...new Set(
            failures.flatMap(({ result: { sorted } }) => (sorted?.as === "bug" ? [sorted.item] : [])),
          ),
        ],
        ids: failures.map((f) => f.result.id),
        // The unsorted ones are what's left to look at.
        examples: [...unsorted, ...failures.filter((f) => isSorted(f.result))]
          .slice(0, EXAMPLES)
          .map(({ result, difference }) => ({
            id: result.id,
            line: result.line,
            expected: difference.expected,
            read: difference.read,
          })),
      };
    })
    .sort((a, b) => Number(a.status === "sorted") - Number(b.status === "sorted") || b.count - a.count);
};

export const summarize = (lists: readonly JotList[], results: readonly LineResult[]): Summary => ({
  lists: lists.map((list) => {
    const mine = results.filter((r) => r.list === list.name);
    return {
      list: list.name,
      voice: list.voice,
      version: list.version,
      pass: "bare",
      lines: { right: mine.filter((r) => r.right).length, of: mine.length },
      fields: fieldRates(mine),
    };
  }),
  problems: problemsOf(results),
  fixed: results.flatMap(({ id, line, sorted, differences }) =>
    sorted?.as === "bug" && !differences.length ? [{ id, line, item: sorted.item }] : [],
  ),
  questions: results.flatMap(({ id, line, sorted }) =>
    sorted?.as === "question" ? [{ id, line, ask: sorted.ask }] : [],
  ),
});
