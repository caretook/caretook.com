import type { SyncDb } from "../sync/index";
import type { DeviceRow, providers } from "../sync/schema";

import { isPersonType } from "@caretook/data/schema";
import { readRows } from "../timeline/timeline.sync";

// The saved person (a provider) a row names by its `contact_id`: a todo's
// assignee, someone in an entry's role.

/** The saved person a row names, as its query reads them. */
export type HeldContact = { name: string; type: string };

/**
 * What a query selects as `contact`: who `alias.contact_id` names, as
 * `{ name, type }` JSON; null when there's none or they were deleted.
 */
export const contactSql = (alias: string) =>
  `(SELECT json_object('name', person.name, 'type', person.type) FROM provider person
    WHERE person.id = ${alias}.contact_id AND person.deleted_at IS NULL) AS contact`;

/** `contactSql`'s column, read. */
export const contactOf = (json: string | null | undefined): HeldContact | null => {
  if (!json) return null;
  const { name, type } = JSON.parse(json) as { name: string | null; type: string | null };
  return { name: name ?? "", type: type ?? "" };
};

/** Whether `contactId` is a live saved person of the group, never a place: who may be given something. */
export const isLivePerson = async (db: SyncDb, groupId: string, contactId: string) => {
  const [row] = await readRows<DeviceRow<typeof providers, "group_id" | "type" | "deleted_at">>(db, {
    sql: "SELECT group_id, type, deleted_at FROM provider WHERE id = ?",
    params: [contactId],
  });
  return row?.group_id === groupId && !row.deleted_at && isPersonType(row.type ?? "");
};
