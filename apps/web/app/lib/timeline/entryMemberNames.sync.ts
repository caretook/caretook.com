import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";

import { and, eq, inArray, ne } from "drizzle-orm";
import { groupRoles, timelineEntryMembers } from "../sync/schema";

// The typed names on an entry, and the names of its here-only roles
// (`group_role` rows with its `entry_id`), over its delete and Undo, on this
// device. The server blanks a deleted entry's names itself
// (`ENTRY_CHILD_SCRUBS`); the device blanks its own copies in the delete's
// transaction, so putting them back is a real change that uploads. The
// blanking PATCH writes nothing there; the restoring one is
// `entryMemberService.restoreName`'s or `groupRoleService.restoreName`'s,
// after the entry's own restore.

type DeviceTx = Pick<SyncDb["drizzle"], "update">;

/** Where a kept name lives: a person's typed name, or a here-only role's. */
export type KeptNameTable = "timeline_entry_member" | "group_role";

/** A name as it was before its entry was deleted. */
export type KeptName = { table: KeptNameTable; id: string; entryId: string; name: string };

type NameRow = Filled<
  DeviceRow<typeof timelineEntryMembers, "id" | "entry_id" | "name">,
  "entry_id" | "name"
> & { table: KeptNameTable };

/** These entries' typed names and here-only role names, read before a delete. */
export const typedNames = async (db: SyncDb, entryIds: readonly string[]): Promise<KeptName[]> => {
  const ids = JSON.stringify(entryIds);
  const rows = await db.powersync.getAll<NameRow>(
    `SELECT 'timeline_entry_member' AS "table", id, entry_id, name, created_at FROM timeline_entry_member
     WHERE entry_id IN (SELECT value FROM json_each(?)) AND trim(COALESCE(name, '')) != ''
     UNION ALL
     SELECT 'group_role' AS "table", id, entry_id, name, created_at FROM group_role
     WHERE entry_id IN (SELECT value FROM json_each(?)) AND trim(COALESCE(name, '')) != ''
     ORDER BY "table" DESC, created_at, id`,
    [ids, ids],
  );
  return rows.map((r) => ({ table: r.table, id: r.id, entryId: r.entry_id, name: r.name }));
};

/** Blank these entries' typed names and here-only role names, in their delete's transaction. */
export const blankNames = async (tx: DeviceTx, entryIds: readonly string[]) => {
  await tx
    .update(timelineEntryMembers)
    .set({ name: "" })
    .where(and(inArray(timelineEntryMembers.entryId, [...entryIds]), ne(timelineEntryMembers.name, "")));
  await tx
    .update(groupRoles)
    .set({ name: "" })
    .where(and(inArray(groupRoles.entryId, [...entryIds]), ne(groupRoles.name, "")));
};

/** Put names back where they're blank, in the Undo's transaction, after their entry. */
export const restoreNames = async (tx: DeviceTx, names: readonly KeptName[]) => {
  for (const { table, id, name } of names)
    if (table === "group_role")
      await tx
        .update(groupRoles)
        .set({ name })
        .where(and(eq(groupRoles.id, id), eq(groupRoles.name, "")));
    else
      await tx
        .update(timelineEntryMembers)
        .set({ name })
        .where(and(eq(timelineEntryMembers.id, id), eq(timelineEntryMembers.name, "")));
};
