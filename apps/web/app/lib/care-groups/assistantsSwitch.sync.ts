import type { SyncDb } from "../sync/index";
import type { DeviceRow, careGroups } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { useLiveQuery } from "../sync/index";
import { readRows } from "../timeline/timeline.sync";

// The owners' Assistants switch on the device:
// `care_group.connectors_enabled`, synced, so group settings → Assistants
// shows it offline and follows another owner's change. Only owners change
// it, online, through `careGroup.update`. `connectors_read_only` is their
// read-only choice and `connectors_files_enabled` their choice that assistants
// see files, read and changed the same way.

export type AssistantsSwitchRow = DeviceRow<
  typeof careGroups,
  "connectors_enabled" | "connectors_read_only" | "connectors_files_enabled"
>;

export const assistantsSwitchQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT connectors_enabled, connectors_read_only, connectors_files_enabled FROM care_group WHERE id = ? LIMIT 1`,
  params: [groupId],
});

/** The switch's rows now (a loader's start for `useAssistantsSetting`). */
export const loadAssistantsSwitch = (db: SyncDb, groupId: string) =>
  readRows<AssistantsSwitchRow>(db, assistantsSwitchQuery(groupId));

/** Whether the group allows assistants, whether they only read and whether they see files, live; off until it has synced. */
export function useAssistantsSetting(groupId: string, initial: AssistantsSwitchRow[]) {
  const q = assistantsSwitchQuery(groupId);
  const rows = useLiveQuery<AssistantsSwitchRow>(q.sql, q.params, initial);
  return {
    enabled: !!rows[0]?.connectors_enabled,
    readOnly: !!rows[0]?.connectors_read_only,
    files: !!rows[0]?.connectors_files_enabled,
  };
}
