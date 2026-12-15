import type { LocalQuery } from "../timeline/timeline.sync";

import { windowMembersQuery } from "../timeline/entryMembers.sync";
import { windowNeedsQuery } from "../timeline/entryNeeds.sync";
import { toLocalTimestamp, UPCOMING_HORIZON_DAYS } from "../timeline/timeline.sync";
import { windowStart } from "./upcomingQueries.sync";

// The Today card's role lines' local reads (`todayClaims.ts` works them out):
// the group's events still ahead, not cancelled, the people on them and the
// roles they need. Pure query builders.

const DAY_MS = 86_400_000;

/**
 * The group's live, not cancelled events that may still be ahead at `now`,
 * through the visits' horizon (`UPCOMING_HORIZON_DAYS`), soonest first. Built
 * from the start of `now`'s UTC day (`windowStart`), a day back for all-day
 * ones, so the query changes once a day; `todayClaims.ts` drops the past by
 * the live clock.
 */
export const todayRolesWindow = (groupId: string, now: Date | number): LocalQuery => {
  const start = windowStart(now).getTime();
  const from = toLocalTimestamp(new Date(start - DAY_MS));
  return {
    sql: `FROM timeline_entry WHERE group_id = ? AND kind = 'event' AND deleted_at IS NULL AND cancelled_at IS NULL
            AND (occurred_at >= ? OR ends_at > ?) AND occurred_at < ?
          ORDER BY occurred_at ASC, id ASC`,
    params: [groupId, from, from, toLocalTimestamp(new Date(start + (UPCOMING_HORIZON_DAYS + 1) * DAY_MS))],
  };
};

/** The Today card's role lines' three reads: the events, the people on them and their needs. */
export const todayRolesQueries = (
  groupId: string,
  now: Date | number,
): Record<"entries" | "people" | "needs", LocalQuery> => {
  const window = todayRolesWindow(groupId, now);
  return {
    entries: { sql: `SELECT * ${window.sql}`, params: window.params },
    people: windowMembersQuery(window),
    needs: windowNeedsQuery(window),
  };
};
