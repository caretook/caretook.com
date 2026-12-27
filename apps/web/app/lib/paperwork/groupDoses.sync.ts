import type { DeviceRow, timelineEntries } from "../sync/schema";

/** Every given dose of the group's: when, and of which medication. */
export type GroupDoseRow = DeviceRow<typeof timelineEntries, "occurred_at"> & {
  medication_id: string | null;
};

export const groupDosesQuery = (groupId: string) => ({
  sql: `SELECT occurred_at, json_extract(details, '$.medicationId') AS medication_id FROM timeline_entry
        WHERE group_id = ? AND kind = 'dose' AND deleted_at IS NULL
          AND json_extract(details, '$.status') = 'given'
        ORDER BY occurred_at, id`,
  params: [groupId],
});
