import type { EntryRole } from "@caretook/data/domain";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { ActionResult } from "~/lib/core/api";
import type { LinkResult } from "~/lib/timeline/entryMembers.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { refuse } from "~/lib/core/api";
import { textOf } from "~/lib/i18n/text";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkOwnMember } from "~/lib/timeline/entryMembers.sync";

/** `fillRole`'s answer; `person` is the new one it saved on the way. */
type Filled = LinkResult & { person?: { id: string; name: string } };

/**
 * The one write of "Fill it", the People sheet's (Roles needed) and the entry
 * page's (Needs someone): a draft is saved first (`ensureStored`; when it
 * can't be, refused with `notSaved` and nobody is put in), then `person` goes
 * in `role` (`linkMember`), a new one saved in the same write (`addAndAssign`). `created` is false when they were in it already
 * (another device put them in first): an Undo then has nothing of its own to take away.
 */
export const fillRole = async (
  { groupId, entryId, role }: { groupId: string; entryId: string; role: EntryRole },
  person: AssignPick,
  ensureStored: () => Promise<boolean>,
  notSaved: string,
): Promise<Filled> => {
  if (!(await ensureStored())) return refuse(notSaved);
  const db = getSync();
  if (!("newPerson" in person)) return linkMember(db, entryId, role, person);
  // Loaded with the first new person, not with every list.
  const { addAndAssign } = await import("~/lib/providers/assignees.sync");
  return addAndAssign(db, groupId, person.newPerson, (newPerson) =>
    linkMember(db, entryId, role, { newPerson }),
  );
};

/**
 * "Fill it" with its toast, on the People sheet and the entry page alike:
 * `fillRole` run as one move (`move(true, …)`), then a toast (`message`,
 * `data-need-filled`) whose Undo takes out the row this fill made
 * (`move(false, …)`, the same move as the fill's; `unlinkOwnMember`: the
 * server leaves it while another user's fill holds it). When it made none
 * (they were in it already), the toast has no Undo. A new person's toast says
 * they were saved too, and its Undo takes back both. Whether it was filled.
 */
export const fillWithUndo = async ({
  groupId,
  entryId,
  role,
  person,
  ensureStored,
  notSaved,
  message,
  move,
}: {
  groupId: string;
  entryId: string;
  role: EntryRole;
  person: AssignPick;
  ensureStored: () => Promise<boolean>;
  notSaved: string;
  message: string;
  /** Runs a write as the caller's move of the role: `claimed` when it puts someone in, else its Undo. */
  move: (claimed: boolean, write: () => Promise<ActionResult>) => Promise<boolean>;
}): Promise<boolean> => {
  const db = getSync();
  // Only a row this fill made is Undo's to take away.
  const made: { id?: string; person?: { id: string; name: string } } = {};
  const filled = await move(true, async () => {
    const res = await fillRole({ groupId, entryId, role }, person, ensureStored, notSaved);
    if (res.ok && res.created) made.id = res.id;
    made.person = res.person;
    return res;
  });
  if (!filled) return false;
  const { id, person: saved } = made;
  const takeOut = async (rowId: string): Promise<ActionResult> => {
    if (!saved) return unlinkOwnMember(db, rowId);
    const { undoEntryPerson } = await import("~/lib/timeline/entryPerson.sync");
    return undoEntryPerson(db, saved, { ids: [rowId] });
  };
  toast({
    message: saved ? textOf(entryMembersText)("assign.saved", { name: saved.name }) : message,
    ...(id !== undefined && { undo: () => void move(false, () => takeOut(id)) }),
    data: { "data-need-filled": role },
  });
  return true;
};
