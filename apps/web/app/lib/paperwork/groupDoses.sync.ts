import type { DeviceRow, timelineEntries } from "../sync/schema";

/** Every given dose of the group's: when, and its details, which name its medication. */
export type GroupDoseRow = DeviceRow<typeof timelineEntries, "occurred_at" | "details">;

export const groupDosesQuery = (groupId: string) => ({
  sql: `SELECT occurred_at, details FROM timeline_entry
        WHERE group_id = ? AND kind = 'dose' AND deleted_at IS NULL
          AND json_extract(details, '$.status') = 'given'
        ORDER BY occurred_at, id`,
  params: [groupId],
});
