import type { Filled } from "~/lib/sync/deviceRow";
import type { DeviceRow, sheetChoices, symptomTypes } from "~/lib/sync/schema";
import type { LocalQuery } from "~/lib/timeline/timeline.sync";

// What the group chose its Timeline sheet to show, and the catalog its symptoms are in, from the device's copy.
// Nothing here writes: a choice is saved by the API (`booklet.saveSheetChoice`) and syncs back.

/** `choice` is JSON text. */
export type SheetChoiceRow = DeviceRow<typeof sheetChoices, "choice">;

/** The group's choice: no row for the standard sheet. */
export const sheetChoiceQuery = (groupId: string): LocalQuery => ({
  sql: "SELECT choice FROM sheet_choice WHERE group_id = ? LIMIT 1",
  params: [groupId],
});

/** A catalog row as SQLite returns it: `archived` is 0 or 1; a tombstone has `replacedById`. */
export type SheetCatalogRow = Filled<DeviceRow<typeof symptomTypes, "id" | "name">, "name"> & {
  archived: number;
  replacedById: string | null;
};

/** The group's whole catalog, archived rows and tombstones too, A to Z by key. */
export const sheetCatalogQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, name, archived_at IS NOT NULL AS archived, replaced_by_id AS "replacedById" FROM symptom_type
    WHERE group_id = ? ORDER BY name_key, id`,
  params: [groupId],
});
