import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { LabFlag, LabResult } from "@caretook/data/schema";
import type { ReviewField } from "~/components/scan";
import type { ManyReader } from "~/lib/scan/scanFound";
import type { NumberMarks, ReadMessages, ResultBlock, ResultDraft } from "./labResultsForm";

import { labTarget, weighLabs } from "@caretook/data/domain";
import { LAB_FLAGS, LAB_VALUE_LIMITS, labTestKey } from "@caretook/data/schema";
import { readResults, readTyped, resultBlock } from "./labResultsForm";

// A scanned lab report on its way into an entry's values. Pure. What was scanned is read by the by-hand
// form's own reader, so a scan saves nothing the form would refuse; and what the entry holds already is
// never changed.

/** The reader of a lab report, for a scan's screen. */
export const labReader: ManyReader<"labResults"> = {
  kind: "labResults",
  target: labTarget,
  weigh: (text) => weighLabs(labTarget.readRows(text)),
};

type Values = Partial<Record<LabKey, string>>;

/** The fields a row opens to in the review, named as the by-hand sheet names them. */
export const labReviewFields = (
  label: (field: "test" | "result" | "unit" | "low" | "high" | "rangeText" | "flag") => string,
  flagWord: (flag: LabFlag) => string,
): ReviewField<LabKey>[] => [
  { key: "name", label: label("test"), maxLength: LAB_VALUE_LIMITS.name },
  { key: "result", label: label("result"), maxLength: LAB_VALUE_LIMITS.text },
  { key: "unit", label: label("unit"), maxLength: LAB_VALUE_LIMITS.unit },
  { key: "low", label: label("low") },
  { key: "high", label: label("high") },
  { key: "rangeText", label: label("rangeText"), maxLength: LAB_VALUE_LIMITS.rangeText },
  {
    key: "flag",
    label: label("flag"),
    options: LAB_FLAGS.map((value) => ({ value, label: flagWord(value) })),
  },
];

const isFlag = (flag: string | undefined): flag is LabFlag =>
  (LAB_FLAGS as readonly string[]).includes(flag ?? "");

/** A row's values as the by-hand sheet's fields would hold them. */
const draftOf = (values: Values): ResultDraft => ({
  name: values.name ?? "",
  result: values.result ?? "",
  unit: values.unit ?? "",
  low: values.low ?? "",
  high: values.high ?? "",
  rangeText: values.rangeText ?? "",
  flag: isFlag(values.flag) ? values.flag : "",
});

/** The numbers of a row that the by-hand form would refuse as typed. */
export const unreadNumbers = (values: Values, marks: NumberMarks): LabKey[] => [
  ...(readTyped(values.result ?? "", marks).is === "unclear" ? ["result" as const] : []),
  ...(["low", "high"] as const).filter(
    (bound) => !!values[bound] && readTyped(values[bound], marks).is !== "number",
  ),
];

/**
 * The number a refused one most likely is: what it reads as without the marks that part thousands ("1,200" as
 * "1200"). Null where that reads as no number either. Never taken unasked: the review offers it as an answer.
 */
export const likelyNumber = (printed: string, marks: NumberMarks): string | null => {
  const plain = printed.trim().split(marks.thousands).join("");
  return plain !== printed.trim() && readTyped(plain, marks).is === "number" ? plain : null;
};

/**
 * The scanned rows as the review takes them: one whose number the by-hand form would refuse ("1,200", where the
 * comma may part thousands) is unsure in that value, shown as printed for the person to retype.
 */
export const checkLabRows = (rows: readonly ScanRow[], marks: NumberMarks): ScanRow<LabKey>[] =>
  (rows as readonly ScanRow<LabKey>[]).map((row) => {
    const refused = unreadNumbers(row.reading.values, marks);
    if (!refused.length) return row;
    const unsure = [...new Set([...row.reading.unsure, ...refused])];
    // A row with no other doubt has this one alone: retyped, it is as read.
    return {
      ...row,
      reading: { ...row.reading, unsure },
      doubt: row.doubt ?? ("unsure" as const),
      ...(!row.doubt && { byField: true as const }),
    };
  });

/** A test on a day, as "already here" compares them. */
const onDay = (name: string, day: string) => `${labTestKey(name)}\n${day}`;

/** The group's values as "already here" asks for them: each test on each day it has a value. */
export const labsOnDays = (history: readonly { name: string; day: string }[]): ReadonlySet<string> =>
  new Set(history.map(({ name, day }) => onDay(name, day)));

/**
 * Whether a scanned value is here already: the entry in hand holds the test (an entry holds a test once,
 * whatever day the page prints), or the group has a value for that test on that day in any Lab results entry.
 */
export const isLabHere = (
  values: Values,
  results: readonly LabResult[],
  onDays: ReadonlySet<string> = new Set(),
) =>
  !!values.name?.trim() &&
  (results.some((result) => labTestKey(result.name) === labTestKey(values.name!)) ||
    (!!values.day && onDays.has(onDay(values.name, values.day))));

/** What a save is to write, or the row that stops it. */
export type LabSavePlan =
  | {
      /** The entry in hand's values after the save: its own, then the scanned ones that are its. */
      mine: LabResult[];
      /** How many of the scanned values go into the entry in hand. */ mineAdded: number;
      /** How many values it adds in all. */ added: number;
      /** The day a new entry takes. */ day?: string;
      /** A report for each other date on the page, oldest first: a new entry each. */
      others: { day: string; results: LabResult[] }[];
    }
  | { failed: string; row?: number };

/**
 * A save of the ticked rows, planned: each read through the by-hand form's reader and held to the values' own
 * rules; or the first row the form would refuse, with its message.
 *
 * A page with one date, or none, goes whole into the entry in hand, after the values it has; a new entry with
 * no values yet takes the report's day, a stored one keeps its own. A page with several dates is a report a
 * date: a new entry takes the newest, a stored one the date that is its own day (`entry.day`), and every other
 * date becomes an entry of its own (`others`). A row with no day stays with the entry in hand.
 *
 * Whether the page has several dates is the page's (`days`: every row's, ticked or not), not the ticked rows':
 * with one date left ticked it is still a report a date, and a stored entry of another day takes none of it.
 */
export function planLabSave({
  ticked,
  days: found,
  entry,
  marks,
  words,
}: {
  ticked: readonly { values: Values }[];
  /** The day of every row the page gave that has one, ticked or not. */
  days: readonly string[];
  entry: { isNew: boolean; results: readonly LabResult[]; /** A stored entry's own day. */ day?: string };
  marks: NumberMarks;
  words: ReadMessages & { /** More values than one report holds. */ tooMany: string };
}): LabSavePlan {
  const days = [...new Set(ticked.flatMap(({ values }) => (values.day ? [values.day] : [])))].sort();
  const fresh = entry.isNew && !entry.results.length;
  const several = new Set([...found, ...days]).size > 1;
  const mineDay = !several
    ? days[0]
    : fresh
      ? days.at(-1)
      : days.includes(entry.day ?? "")
        ? entry.day
        : null;
  const isMine = (values: Values) => !several || !values.day || values.day === mineDay;
  /** The rows at `rows` (places among the ticked) read after `held`, or the row that stops them. */
  const read = (rows: readonly number[], held: readonly LabResult[]) => {
    const stored = held.map((result, key) => resultBlock(key, result, marks));
    const scanned = rows.map((row, i): ResultBlock => ({
      ...resultBlock(stored.length + i, null, marks),
      draft: draftOf(ticked[row]!.values),
    }));
    if (stored.length + scanned.length > LAB_VALUE_LIMITS.results)
      return { failed: words.tooMany, ...(several && { row: rows[0]! }) };
    const got = readResults([...stored, ...scanned], held, marks, words);
    if (got.ok) return { results: got.results };
    const [key, fields] = [...got.errors.entries()].sort(([a], [b]) => a - b)[0] ?? [];
    const message = Object.values(fields ?? {})[0];
    if (key === undefined || !message || key < stored.length)
      return { failed: got.listError ?? words.generic };
    return { failed: message, row: rows[key - stored.length]! };
  };
  const places = ticked.map((_, row) => row);
  const mineRows = places.filter((row) => isMine(ticked[row]!.values));
  const mine = read(mineRows, entry.results);
  if ("failed" in mine) return mine;
  const others: { day: string; results: LabResult[] }[] = [];
  for (const day of several ? days.filter((one) => one !== mineDay) : []) {
    const report = read(
      places.filter((row) => ticked[row]!.values.day === day),
      [],
    );
    if ("failed" in report) return report;
    others.push({ day, results: report.results });
  }
  const day = fresh ? (mineDay ?? undefined) : undefined;
  return {
    mine: mine.results,
    mineAdded: mineRows.length,
    added: ticked.length,
    ...(day && { day }),
    others,
  };
}
