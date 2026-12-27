import type { Words } from "@caretook/data/i18n";
import type { TimelineEntry } from "~/lib/core/rpc";

import { dateTimeFormat, startOfDay } from "@caretook/data/domain";

// A condition's "added" entry that carries a since is dated at the start of
// that year or month (a date, not a moment): the timeline shows the year or
// month, not "Jan 1, 12:00 AM". Pure: the row's time and the day's heading use it.

/** A since: its year, and its month (1 to 12) or null for a year alone. */
export type EntrySince = { year: number; month: number | null };

type SinceEntry = Pick<TimelineEntry, "kind" | "details" | "occurredAt" | "timeZone">;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

/**
 * The since an "added" condition entry is dated by, or null: another kind,
 * another change (an edit's since is dated by its save), no since, or a since
 * after the save (which dates the entry by the save).
 */
export const entrySince = (entry: SinceEntry): EntrySince | null => {
  if (entry.kind !== "conditionChange") return null;
  const details = entry.details as {
    change?: unknown;
    after?: { sinceYear?: unknown; sinceMonth?: unknown };
  } | null;
  if (details?.change !== "added") return null;
  const { sinceYear, sinceMonth } = details.after ?? {};
  if (!isCount(sinceYear)) return null;
  const month = isCount(sinceMonth) && sinceMonth >= 1 && sinceMonth <= 12 ? sinceMonth : null;
  const start = startOfDay(
    `${String(sinceYear).padStart(4, "0")}-${String(month ?? 1).padStart(2, "0")}-01`,
    entry.timeZone,
  );
  return start.getTime() === new Date(entry.occurredAt).getTime() ? { year: sinceYear, month } : null;
};

/** "2018", "Mar 2018" (short) or "March 2018" (long), in the words' language. */
export const sinceText = (since: EntrySince, words: Words, style: "short" | "long") => {
  if (since.month == null) return String(since.year);
  return dateTimeFormat(words.locale ?? words.language, {
    month: style === "short" ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(Date.UTC(since.year, since.month - 1, 1, 12));
};

/**
 * A day's heading when all its rows are since entries: the long text when
 * they agree, the year alone when they differ; null when any row has none
 * (a care period marker is passed as null; the day stays) or there are none.
 */
export const sinceHeading = (entries: readonly (SinceEntry | null)[], words: Words): string | null => {
  const sinces = entries.map((entry) => (entry ? entrySince(entry) : null));
  const first = sinces[0];
  if (!first || sinces.some((since) => since === null)) return null;
  const texts = new Set(sinces.map((since) => sinceText(since!, words, "long")));
  return texts.size === 1 ? sinceText(first, words, "long") : String(first.year);
};
