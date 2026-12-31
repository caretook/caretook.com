import type { EntryFilters, LocalQuery } from "~/lib/timeline/timeline.sync";

import { HISTORY_ENDS_SQL, SHOWN_KINDS_SQL, toLocalTimestamp } from "~/lib/timeline/timeline.sync";
import { baselineStart, dayKeyIn } from "~/lib/timeline/timelineDays";

/** Where the summaries' rows start: the baseline of the oldest loaded day (today's when nothing is loaded). */
export const summarySince = (oldestLoaded: string | null, cutoff: string, timeZone: string) =>
  baselineStart(dayKeyIn(oldestLoaded ?? cutoff, timeZone));

/** What the day summaries sum up: everything, only the food and drink, or nothing. */
export type SummaryScope = "all" | "nutrition" | "none";

/**
 * Everything while no filter or search is on, only food and drink while the
 * timeline is filtered to Nutrition alone (`nutritionOnly`), else nothing: a
 * narrowed summary would read as the whole day's.
 */
export const summaryScope = (filters: EntryFilters, nutritionOnly: boolean): SummaryScope => {
  if (nutritionOnly) return "nutrition";
  const { kind, author, vital, tag, match, narrow } = filters;
  return kind || author || vital || tag || match || narrow ? "none" : "all";
};

const SCOPE_SQL: Record<SummaryScope, string> = {
  all: "",
  nutrition: "AND kind = 'nutrition'",
  none: "AND 0",
};

/**
 * The day summaries' rows: the live entries of the `scope`'s kinds from `since` up to
 * the history's end (`historyWindow`'s rule), whatever else is filtered, newest first. Whole
 * days, so the oldest loaded day's summary covers all of it even when the
 * page ends partway through, or a When choice starts or ends partway.
 * `before` is a jump's upper bound: a far jump reads only up to its day.
 */
export const daySummaryQuery = (
  groupId: string,
  since: string,
  cutoff: string,
  scope: SummaryScope,
  before?: string | null,
): LocalQuery => ({
  sql: `SELECT * FROM timeline_entry
        WHERE group_id = ? AND deleted_at IS NULL AND ${SHOWN_KINDS_SQL} ${SCOPE_SQL[scope]}
          AND occurred_at >= ? AND (NOT ${HISTORY_ENDS_SQL} OR occurred_at <= ?)${before ? " AND occurred_at < ?" : ""}
        ORDER BY occurred_at DESC, id DESC`,
  params: [
    groupId,
    toLocalTimestamp(since),
    toLocalTimestamp(cutoff),
    ...(before ? [toLocalTimestamp(before)] : []),
  ],
});
