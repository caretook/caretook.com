import type { EntryRole } from "@caretook/data/domain";
import type { LinkResult, UndoFillResult } from "~/lib/timeline/entryMembers.sync";

import { toast } from "~/components/ui";
import { refuse } from "~/lib/core/api";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkOwnMember } from "~/lib/timeline/entryMembers.sync";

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
 * "Fill it" with its toast, on the People sheet and the entry page alike:
 * `fillRole` run as one move (`move(true, …)`), then a toast (`message`,
 * `data-need-filled`) whose Undo takes out the row this fill made
 * (`move(false, …)`, the same move as the fill's), while it is still this
 * user's (`unlinkOwnMember`; left in, `kept`). When it made none (they were in it already), the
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
  /**
   * Runs a write as the caller's move of the role: `claimed` when it puts
   * someone in, else its Undo (`kept` when another user's fill keeps the row).
   */
  move: (claimed: boolean, write: () => Promise<UndoFillResult>) => Promise<boolean>;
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
    ...(id !== undefined && { undo: () => void move(false, () => unlinkOwnMember(db, id)) }),
    data: { "data-need-filled": role },
  });
  return true;
};
