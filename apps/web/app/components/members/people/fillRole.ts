import type { EntryRole } from "@caretook/data/domain";
import type { LinkResult } from "~/lib/timeline/entryMembers.sync";

import { refuse } from "~/lib/core/api";
import { getSync } from "~/lib/sync";
import { linkMember } from "~/lib/timeline/entryMembers.sync";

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
