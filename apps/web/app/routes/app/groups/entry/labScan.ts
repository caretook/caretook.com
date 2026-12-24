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

/** Whether the by-hand form would take each of a row's numbers as typed. */
const reads = (values: Values, marks: NumberMarks) =>
  readTyped(values.result ?? "", marks).is !== "unclear" &&
  (["low", "high"] as const).every(
    (bound) => !values[bound] || readTyped(values[bound], marks).is === "number",
  );

/**
 * The scanned rows as the review takes them: one whose number the by-hand form would refuse ("1,200", where the
 * comma may part thousands) is unsure, shown as printed for the person to retype.
 */
export const checkLabRows = (rows: readonly ScanRow[], marks: NumberMarks): ScanRow<LabKey>[] =>
  (rows as readonly ScanRow<LabKey>[]).map((row) =>
    reads(row.reading.values, marks) ? row : { ...row, doubt: "unsure" as const },
  );

/** Whether the entry in hand holds this test already. */
export const isLabHere = (values: Values, results: readonly LabResult[]) =>
  !!values.name?.trim() && results.some((result) => labTestKey(result.name) === labTestKey(values.name!));

/** What a save is to write, or the row that stops it. */
export type LabSavePlan =
  | {
      mine: LabResult[];
      /** How many values it adds. */ added: number;
      /** The day a new entry takes. */ day?: string;
    }
  | { failed: string; row?: number };

/**
 * A save of the ticked rows, planned: the entry's values with the new ones after them, read through the
 * by-hand form's reader and held to the values' own rules; or the first row the form would refuse, with its
 * message. A new entry with no values yet takes the report's day.
 */
export function planLabSave({
  ticked,
  entry,
  marks,
  words,
}: {
  ticked: readonly { values: Values }[];
  entry: { isNew: boolean; results: readonly LabResult[] };
  marks: NumberMarks;
  words: ReadMessages & { /** More values than one report holds. */ tooMany: string };
}): LabSavePlan {
  const stored = entry.results.map((result, key) => resultBlock(key, result, marks));
  const scanned = ticked.map(({ values }, i): ResultBlock => ({
    ...resultBlock(stored.length + i, null, marks),
    draft: draftOf(values),
  }));
  if (stored.length + scanned.length > LAB_VALUE_LIMITS.results) return { failed: words.tooMany };
  const read = readResults([...stored, ...scanned], entry.results, marks, words);
  if (!read.ok) {
    const [key, fields] = [...read.errors.entries()].sort(([a], [b]) => a - b)[0] ?? [];
    const message = Object.values(fields ?? {})[0];
    if (key === undefined || !message || key < stored.length)
      return { failed: read.listError ?? words.generic };
    return { failed: message, row: key - stored.length };
  }
  const day =
    entry.isNew && !entry.results.length ? ticked.find(({ values }) => values.day)?.values.day : undefined;
  return { mine: read.results, added: scanned.length, ...(day && { day }) };
}
