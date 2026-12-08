import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { DeviceRow, timelineEntryMembers } from "~/lib/sync/schema";
import type { LinkResult } from "~/lib/timeline/entryMembers.sync";

import { toast } from "~/components/ui";
import { refuse } from "~/lib/core/api";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/** Who fills a role: a member, or a typed name. */
export type Filler = { userId: string } | { name: string };

/**
 * The one write of "Fill it", the People sheet's (Roles needed) and the entry
 * page's (Needs someone): a draft is saved first (`ensureStored`; when it
 * can't be, refused with `notSaved` and nobody is put in), then `person` goes
 * in `role` (`linkMember`). `created` is false when they were in it already
 * (another device put them in first): an Undo then has nothing of its own to take away.
 */
export const fillRole = async (
  entryId: string,
  role: EntryRole,
  person: Filler,
  ensureStored: () => Promise<boolean>,
  notSaved: string,
): Promise<LinkResult> => {
  if (!(await ensureStored())) return refuse(notSaved);
  return linkMember(getSync(), entryId, role, person);
};

/**
 * Undo of a fill: takes out the row `id` only while it is still this user's
 * (`created_by`). A member's row id is derived from the entry, role and
 * person, so two devices filling the same member offline both make it, and
 * once synced it is one row, the first upload's: another user's fill is left
 * in, and nothing went wrong. A row already gone is fine too.
 */
export const undoFill = async (db: SyncDb, id: string): Promise<ActionResult> => {
  const [row] = await readRows<DeviceRow<typeof timelineEntryMembers, "created_by">>(db, {
    sql: "SELECT created_by FROM timeline_entry_member WHERE id = ?",
    params: [id],
  });
  if (!row || row.created_by !== db.userId) return { ok: true };
  return unlinkMember(db, [id]);
};

/**
 * "Fill it" with its toast, on the People sheet and the entry page alike:
 * `fillRole` run as one move (`move(true, …)`), then a toast (`message`,
 * `data-need-filled`) whose Undo takes out the row this fill made
 * (`move(false, …)`, the same move as the fill's; `undoFill`). When it made none (they were in it already), the
 * toast has no Undo. Whether it was filled.
 */
export const fillWithUndo = async ({
  entryId,
  role,
  person,
  ensureStored,
  notSaved,
  message,
  move,
}: {
  entryId: string;
  role: EntryRole;
  person: Filler;
  ensureStored: () => Promise<boolean>;
  notSaved: string;
  message: string;
  /** Runs a write as the caller's move of the role: `claimed` when it puts someone in, else its Undo. */
  move: (claimed: boolean, write: () => Promise<ActionResult>) => Promise<boolean>;
}): Promise<boolean> => {
  const db = getSync();
  // Only a row this fill made is Undo's to take away.
  const made: { id?: string } = {};
  const filled = await move(true, async () => {
    const res = await fillRole(entryId, role, person, ensureStored, notSaved);
    if (res.ok && res.created) made.id = res.id;
    return res;
  });
  if (!filled) return false;
  const { id } = made;
  toast({
    message,
    ...(id !== undefined && { undo: () => void move(false, () => undoFill(db, id)) }),
    data: { "data-need-filled": role },
  });
  return true;
};
