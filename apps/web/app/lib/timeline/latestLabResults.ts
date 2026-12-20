import type { DatedLabResult } from "./labHistory.sync";

import { labTestKey } from "@caretook/data/schema";

// Each lab test's latest result in a time span, for the booklet and visit
// prep. Pure, so web:unit tests it.

export type LatestLabResult = {
  latest: DatedLabResult;
  /** The next older result of the same test, from any time; null with none. */
  previous: DatedLabResult | null;
};

const ms = (iso: string) => new Date(iso).getTime();

/**
 * For each test (`labTestKey`) with a result from `from` to `to` (both ends
 * in), its newest one there and the one before it, however old. `dated` may
 * come in any order; the tests come newest result first.
 */
export const latestLabResults = (
  dated: readonly DatedLabResult[],
  { from, to }: { from: string; to: string },
): LatestLabResult[] => {
  const byTest = new Map<string, DatedLabResult[]>();
  const newestFirst = dated
    .filter(({ occurredAt }) => ms(occurredAt) <= ms(to))
    .sort((a, b) => ms(b.occurredAt) - ms(a.occurredAt) || (a.entryId < b.entryId ? 1 : -1));
  for (const one of newestFirst) {
    const key = labTestKey(one.result.name);
    byTest.set(key, [...(byTest.get(key) ?? []), one]);
  }
  return [...byTest.values()].flatMap(([latest, previous = null]) =>
    latest && ms(latest.occurredAt) >= ms(from) ? [{ latest, previous }] : [],
  );
};
