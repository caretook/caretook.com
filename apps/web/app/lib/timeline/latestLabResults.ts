import type { DatedLabResult } from "./labHistory.sync";

import { labHistoryKey, localDate } from "@caretook/data/domain";
import { labTestKey } from "@caretook/data/schema";

// Each lab test's latest result in a time span, for the booklet and visit
// prep. Pure, so web:unit tests it.

export type LatestLabResult = {
  latest: DatedLabResult;
  /**
   * The test's result on its next older report, from any time: the one of the same saved name there, else the
   * report's first; null with none.
   */
  previous: DatedLabResult | null;
};

/** Whether two results were saved under one name. */
export const isSameName = (a: DatedLabResult, b: DatedLabResult) =>
  labTestKey(a.result.name) === labTestKey(b.result.name);

const ms = (iso: string) => new Date(iso).getTime();

/**
 * At or after `from`; an all-day report on `from`'s own day too, which starts
 * at that day's midnight, before a visit on it. The report's day is its own
 * zone's; `from`'s is `dayZone`'s (the recipient's, B-3102), else the
 * report's zone too.
 */
const since = ({ occurredAt, allDay, timeZone }: DatedLabResult, from: string, dayZone?: string) =>
  ms(occurredAt) >= ms(from) ||
  (allDay && localDate(occurredAt, timeZone) >= localDate(from, dayZone ?? timeZone));

/**
 * For each test (`labHistoryKey`) with a result from `from` to `to` (both ends
 * in; an all-day one on `from`'s day too, that day read in `dayZone` when
 * given), its newest one there and the one before it, however old. A newest
 * report with the test under two names gives both. `dated` may come in any
 * order; the tests come newest result first.
 */
export const latestLabResults = (
  dated: readonly DatedLabResult[],
  { from, to, dayZone }: { from: string; to: string; dayZone?: string },
): LatestLabResult[] => {
  const byTest = new Map<string, DatedLabResult[]>();
  const newestFirst = dated
    .filter(({ occurredAt }) => ms(occurredAt) <= ms(to))
    .sort(
      (a, b) =>
        ms(b.occurredAt) - ms(a.occurredAt) || (a.entryId < b.entryId ? 1 : a.entryId > b.entryId ? -1 : 0),
    );
  for (const one of newestFirst) {
    const key = labHistoryKey(one.result.name);
    byTest.set(key, [...(byTest.get(key) ?? []), one]);
  }
  const found = [...byTest.values()].flatMap((all) => {
    // Not always the first: an all-day report on `from`'s day counts, a timed one earlier that day doesn't.
    const at = all.findIndex((one) => since(one, from, dayZone));
    const newest = all[at];
    if (!newest) return [];
    const older = all.slice(at).filter(({ entryId }) => entryId !== newest.entryId);
    const before = older.filter(({ entryId }) => entryId === older[0]?.entryId);
    return all
      .filter(({ entryId }) => entryId === newest.entryId)
      .map((latest) => ({
        latest,
        previous: before.find((one) => isSameName(one, latest)) ?? before[0] ?? null,
      }));
  });
  return found.sort((a, b) => ms(b.latest.occurredAt) - ms(a.latest.occurredAt));
};

/**
 * The booklet's lab results: each test's latest (`latestLabResults`) in the 12 months to
 * `now`, by name in the sheet's language (`collatorOf`).
 */
export const latestYearByName = (dated: readonly DatedLabResult[], now: Date, collator: Intl.Collator) => {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return latestLabResults(dated, { from: from.toISOString(), to: now.toISOString() })
    .map(({ latest }) => latest)
    .sort((a, b) => collator.compare(a.result.name, b.result.name));
};
