import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntryMembers } from "../sync/schema";
import type { EntryMemberRow } from "./entryMembers.sync";

import { undoAddAndAssign } from "../providers/assignees.sync";
import { restoreMember, unlinkOwnMember } from "./entryMembers.sync";
import { readRows } from "./timeline.sync";

/** What putting a new person on entries wrote: their rows, and whoever they took the place of. */
export type MadeRows = { ids: readonly string[]; replaced?: readonly EntryMemberRow[] };

/**
 * Undo saving a new person with their place on one or more entries: each row
 * goes (one another writer has filled with them too stays, and so does the
 * person: `undoAddAndAssign`), then whoever they replaced is back, on the
 * entries they were still on.
 */
export const undoEntryPerson = async (
  db: SyncDb,
  person: { id: string; name: string },
  { ids, replaced = [] }: MadeRows,
): Promise<ActionResult> => {
  const rows = await readRows<DeviceRow<typeof timelineEntryMembers, "id" | "entry_id" | "updated_by">>(db, {
    sql: "SELECT id, entry_id, updated_by FROM timeline_entry_member WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id",
    params: [JSON.stringify(ids)],
  });
  const own = rows.filter((row) => row.updated_by === db.userId);
  const undone = await undoAddAndAssign(db, person, async () => {
    for (const { id } of own) {
      const res = await unlinkOwnMember(db, id);
      if (!res.ok) return res;
    }
    return { ok: true };
  });
  if (!undone.ok) return undone;
  for (const entryId of new Set(own.map((row) => row.entry_id))) {
    const back = replaced.filter((row) => row.entry_id === entryId);
    const res = entryId && back.length ? await restoreMember(db, entryId, back) : null;
    if (res && !res.ok) return res;
  }
  return { ok: true };
};
