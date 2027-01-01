import type { Filled } from "~/lib/sync/deviceRow";
import type { DeviceRow, timelineEntries } from "~/lib/sync/schema";
import type { LocalQuery } from "~/lib/timeline/timeline.sync";

import { LEARNED_DAYS } from "~/lib/assistant/easyTiles";
import { toLocalTimestamp } from "~/lib/timeline/timeline.sync";

/** One symptom of the catalog as often as it was logged, and when last. */
export type SymptomCountRow = Filled<
  DeviceRow<typeof timelineEntries, "symptom_type_id" | "occurred_at">,
  "symptom_type_id" | "occurred_at"
> & { count: number };

/** The group's live symptom entries of the `LEARNED_DAYS` before `now`, counted by their catalog row. */
export const symptomCountsQuery = (groupId: string, now: Date): LocalQuery => ({
  sql: `SELECT lower(symptom_type_id) AS symptom_type_id, COUNT(*) AS count, MAX(occurred_at) AS occurred_at
        FROM timeline_entry
        WHERE group_id = ? AND deleted_at IS NULL AND kind = 'symptom' AND symptom_type_id IS NOT NULL
          AND occurred_at >= ? AND occurred_at <= ?
        GROUP BY lower(symptom_type_id)
        ORDER BY lower(symptom_type_id)`,
  params: [
    groupId,
    toLocalTimestamp(new Date(now.getTime() - LEARNED_DAYS * 86_400_000)),
    toLocalTimestamp(now),
  ],
});
