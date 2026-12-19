import type { LabFlag, LabResult } from "@caretook/data/schema";

import { labResultsDetailsZSchema } from "@caretook/data/schema";

// What the results sheet's fields say, read into a report's values. Pure.
// A typed number is never guessed at: one that could be read two ways is
// refused, and a field left as it opened keeps exactly what was stored.

/** The marks a locale writes numbers with: "1,234.5" in en-US and es-419, "1.234,5" in es-ES. */
export type NumberMarks = { decimal: string; thousands: string };

export const numberMarks = (locale: string | undefined): NumberMarks => {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const mark = (type: "decimal" | "group") => parts.find((part) => part.type === type)?.value ?? "";
  return { decimal: mark("decimal"), thousands: mark("group") };
};

/** A stored number as its field shows it: the locale's decimal mark, no thousands marks. */
export const numberText = (value: number, { decimal }: NumberMarks) =>
  value
    .toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 })
    .replace(".", () => decimal);

/** What was typed: a number, words, or a number that can't be told for sure. */
export type TypedNumber = { is: "number"; value: number } | { is: "words"; text: string } | { is: "unclear" };

/**
 * An optional minus and digits, with at most one decimal mark ("." or ","
 * in any language), is a number. One whose mark is the locale's thousands
 * mark with exactly three digits after it ("1,200" in English), or with
 * several marks, is unclear. Anything else is words.
 */
export const readTyped = (typed: string, { thousands }: NumberMarks): TypedNumber => {
  const text = typed.trim();
  if (!/^[-−]?[\d.,]*\d[\d.,]*$/.test(text)) return { is: "words", text };
  const marks = text.match(/[.,]/g) ?? [];
  if (marks.length > 1) return { is: "unclear" };
  if (marks[0] === thousands && /[.,]\d{3}$/.test(text)) return { is: "unclear" };
  return { is: "number", value: Number(text.replace("−", "-").replace(",", ".")) };
};

/** A value's fields as typed; the result is a number or words, in one field. */
export type ResultDraft = {
  name: string;
  result: string;
  unit: string;
  low: string;
  high: string;
  rangeText: string;
  flag: LabFlag | "";
};
export type ResultField = keyof ResultDraft;

/** One block of the sheet: a stored value (and how its fields opened), or a new one. */
export type ResultBlock = {
  key: number;
  stored: LabResult | null;
  opened: ResultDraft;
  draft: ResultDraft;
};

const BLANK: ResultDraft = { name: "", result: "", unit: "", low: "", high: "", rangeText: "", flag: "" };

export const resultBlock = (key: number, stored: LabResult | null, marks: NumberMarks): ResultBlock => {
  const number = (value: number | null | undefined) => (value == null ? "" : numberText(value, marks));
  const opened: ResultDraft = stored
    ? {
        name: stored.name,
        result: stored.value == null ? (stored.text ?? "") : number(stored.value),
        unit: stored.unit ?? "",
        low: number(stored.low),
        high: number(stored.high),
        rangeText: stored.rangeText ?? "",
        flag: stored.flag ?? "",
      }
    : BLANK;
  return { key, stored, opened, draft: opened };
};

const FIELDS = Object.keys(BLANK) as ResultField[];

/** The sheet's field for a stored one (a value's number and words share one); null if it has none. */
const fieldFor = (storedField: unknown): ResultField | null =>
  storedField === "value" || storedField === "text"
    ? "result"
    : (FIELDS.find((field) => field === storedField) ?? null);

/** The messages that can't come from the values' own rules. */
export type ReadMessages = {
  thousands: string;
  notNumber: string;
  /** For a problem no field of the sheet can show. */
  generic: string;
};

export type ReadResults =
  | { ok: true; results: LabResult[]; /** Whether they differ from the stored ones. */ changed: boolean }
  | {
      ok: false;
      /** A block's first problem per field, by its key. */
      errors: ReadonlyMap<number, Partial<Record<ResultField, string>>>;
      /** A problem with the list itself (too many), or one no field can show. */
      listError: string | null;
    };

/**
 * The report's values from the sheet's blocks, in their order, a blank block
 * left out; or every problem, each on its field. `stored` is what it opened with.
 */
export const readResults = (
  blocks: readonly ResultBlock[],
  stored: readonly LabResult[],
  marks: NumberMarks,
  messages: ReadMessages,
): ReadResults => {
  const errors = new Map<number, Partial<Record<ResultField, string>>>();
  /** A field keeps its first problem. */
  const refuse = (key: number, field: ResultField, message: string) =>
    errors.set(key, { [field]: message, ...errors.get(key) });

  const kept = blocks.filter(({ draft }) => FIELDS.some((field) => draft[field].trim()));
  const results = kept.map(({ key, stored: was, opened, draft }): LabResult => {
    const same = (field: ResultField) => !!was && draft[field] === opened[field];
    if (was && FIELDS.every(same)) return was;

    const typed = readTyped(draft.result, marks);
    if (!same("result") && typed.is === "unclear") refuse(key, "result", messages.thousands);
    const bound = (field: "low" | "high") => {
      if (same(field)) return was?.[field];
      if (!draft[field].trim()) return undefined;
      const read = readTyped(draft[field], marks);
      if (read.is === "number") return read.value;
      refuse(key, field, read.is === "unclear" ? messages.thousands : messages.notNumber);
      return undefined;
    };
    const value = same("result")
      ? { value: was?.value, text: was?.text }
      : typed.is === "words"
        ? { text: typed.text || undefined }
        : // An unclear one is refused above: the number only keeps it from being called missing too.
          { value: typed.is === "number" ? typed.value : 0 };
    const result = {
      name: draft.name.trim(),
      ...value,
      unit: draft.unit.trim(),
      low: bound("low"),
      high: bound("high"),
      rangeText: draft.rangeText.trim(),
      flag: draft.flag,
    };
    // An absent field is left out, never empty; the name stays, for its own message.
    // A stored field the sheet doesn't know (a newer build's) stays too, so it's refused below, never lost.
    return Object.fromEntries([
      ...Object.entries(was ?? {}).filter(([field]) => !fieldFor(field)),
      ...Object.entries(result).filter(([field, v]) => field === "name" || (v != null && v !== "")),
    ]) as LabResult;
  });

  let listError: string | null = null;
  let unshown = false;
  const parsed = results.length ? labResultsDetailsZSchema.safeParse({ results }) : null;
  for (const { path, message } of parsed?.error?.issues ?? []) {
    const [, index, storedField] = path;
    const field = fieldFor(storedField);
    const block = typeof index === "number" ? kept[index] : undefined;
    if (!block) listError ??= message;
    else if (field) refuse(block.key, field, message);
    else unshown = true;
  }
  if (unshown) listError ??= messages.generic;
  if (errors.size || listError) return { ok: false, errors, listError };
  return {
    ok: true,
    results,
    changed: results.length !== stored.length || results.some((result, i) => result !== stored[i]),
  };
};
