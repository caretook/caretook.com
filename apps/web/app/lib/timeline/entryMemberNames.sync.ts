import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";

import { and, eq, inArray, ne } from "drizzle-orm";
import { timelineEntryMembers } from "../sync/schema";

// The typed names on an entry, over its delete and Undo, on this device. The
// server blanks a deleted entry's names itself (`ENTRY_CHILD_SCRUBS`); the
// device blanks its own copies in the delete's transaction, so putting them
// back is a real change that uploads. The blanking PATCH writes nothing
// there; the restoring one is `entryMemberService.restoreName`'s, after the
// entry's own restore.

type DeviceTx = Pick<SyncDb["drizzle"], "update">;

/** A typed name as it was before its entry was deleted. */
export type KeptName = { id: string; entryId: string; name: string };

/** These entries' typed names, read before a delete. */
export const typedNames = async (db: SyncDb, entryIds: readonly string[]): Promise<KeptName[]> => {
  const rows = await db.powersync.getAll<
    Filled<DeviceRow<typeof timelineEntryMembers, "id" | "entry_id" | "name">, "entry_id" | "name">
  >(
    `SELECT id, entry_id, name FROM timeline_entry_member
     WHERE entry_id IN (SELECT value FROM json_each(?)) AND trim(COALESCE(name, '')) != ''
     ORDER BY created_at, id`,
    [JSON.stringify(entryIds)],
  );
  return rows.map((r) => ({ id: r.id, entryId: r.entry_id, name: r.name }));
};

/** Blank these entries' typed names, in their delete's transaction. */
export const blankNames = (tx: DeviceTx, entryIds: readonly string[]) =>
  tx
    .update(timelineEntryMembers)
    .set({ name: "" })
    .where(and(inArray(timelineEntryMembers.entryId, [...entryIds]), ne(timelineEntryMembers.name, "")));

/** Put names back where they're blank, in the Undo's transaction, after their entry. */
export const restoreNames = async (tx: DeviceTx, names: readonly KeptName[]) => {
  for (const { id, name } of names)
    await tx
      .update(timelineEntryMembers)
      .set({ name })
      .where(and(eq(timelineEntryMembers.id, id), eq(timelineEntryMembers.name, "")));
};
