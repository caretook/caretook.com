import type { EntryFilters, LocalQuery } from "../../../../lib/timeline/timeline.sync";
import type { WhenRange } from "../../../../lib/timeline/timelineFilterQuery.sync";

import { upcomingQuery } from "../../../../lib/timeline/timeline.sync";
import { choicesCondition, NO_CHOICES } from "../../../../lib/timeline/timelineFilterQuery.sync";

// What's ahead of the timeline's history: the Today card's appointment row's
// local query, built on `upcomingWindow` at the history's cutoff, so an item
// is in the history or ahead of it, never neither. (One in progress, or an
// all-day item today, is in both, by design.) Pure, so web:unit tests it.

/**
 * The entries ahead (the whole group: it ignores the filter choices, but not
 * the search or the When choice's range, `when`), at `cutoff`
 * (`historyCutoff`). Every When choice (a preset, custom days, a care period)
 * is the same range here, so one ending before the cutoff leaves nothing ahead.
 */
export const aheadQueries = (
  groupId: string,
  filters: EntryFilters,
  cutoff: string,
  when: WhenRange | null = null,
): { next: LocalQuery } => {
  const match = filters.match ?? null;
  const narrow = when && choicesCondition({ ...NO_CHOICES, when });
  return {
    next: upcomingQuery(
      groupId,
      { kind: null, author: null, ...(match && { match }), ...(narrow && { narrow }) },
      new Date(cutoff),
    ),
  };
};
