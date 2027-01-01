import type { SyncDb } from "../sync/index";
import type { DeviceRow, providers, timelineEntries } from "../sync/schema";
import type { ProviderRow } from "../providers/providerPlaces.sync";
import type { LocalQuery } from "./timeline.sync";

import { providerColumns } from "../providers/providerPlaces.sync";
import { readRows } from "./timeline.sync";

// The entry page's device queries: the stored entry (read by its loader and
// kept live by the page), a new appointment's provider from `?provider=`, a
// draft's providers before it is saved, and the event a cancelled one was
// rescheduled to.

/** A stored entry, every column. */
export type EntryPageRow = DeviceRow<typeof timelineEntries>;

/** The stored entry: live, in its group, not deleted. */
export const entrySql = "SELECT * FROM timeline_entry WHERE id = ? AND group_id = ? AND deleted_at IS NULL";

/** The stored entry's row (`entrySql`), or none. */
export const readEntryRows = (db: SyncDb, entryId: string, groupId: string) =>
  readRows<EntryPageRow>(db, { sql: entrySql, params: [entryId, groupId] });

/** Whether the entry was stored on this device and is deleted. */
export const entryDeleted = async (db: SyncDb, entryId: string): Promise<boolean> =>
  (
    await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
      sql: "SELECT id FROM timeline_entry WHERE id = ? AND deleted_at IS NOT NULL",
      params: [entryId],
    })
  ).length > 0;

/** The provider's id when it is live in this group, else null. */
export const readLiveProviderId = async (db: SyncDb, providerId: string, groupId: string) => {
  const [provider] = await readRows<DeviceRow<typeof providers, "id">>(db, {
    sql: "SELECT id FROM provider WHERE id = ? AND group_id = ? AND deleted_at IS NULL",
    params: [providerId, groupId],
  });
  return provider?.id ?? null;
};

/** A draft's provider, every column. */
export type PendingProviderRow = ProviderRow;

/** A draft's providers (live, in the group, not deleted), in the order given. */
export const pendingProvidersQuery = (groupId: string, ids: readonly string[]): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")} FROM json_each(?) j JOIN provider p ON p.id = j.value
        WHERE p.group_id = ? AND p.deleted_at IS NULL ORDER BY j.key`,
  params: [JSON.stringify(ids), groupId],
});

/** The event a cancelled one was rescheduled to: its id and time. */
export type RescheduledTargetRow = DeviceRow<typeof timelineEntries, "id" | "occurred_at">;

/** The event by id, when it is here and not deleted (`""` matches nothing). */
export const rescheduledTargetQuery = (entryId: string): LocalQuery => ({
  sql: "SELECT id, occurred_at FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
  params: [entryId],
});

/** An entry's kind, for a todo page's Back label ("Note", "Event"; `todoOrigin.ts`). */
export type EntryKindRow = DeviceRow<typeof timelineEntries, "kind">;

/** The entry's kind, in its group (deleted too: the label still names it). */
export const entryKindQuery = (entryId: string, groupId: string): LocalQuery => ({
  sql: "SELECT kind FROM timeline_entry WHERE id = ? AND group_id = ?",
  params: [entryId, groupId],
});
