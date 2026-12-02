import type { EntryRole, PeopledEntry } from "../domain";
import type { ServiceContext } from "./types";

import { customRole, customRoleId, rolesForEntry, takesCustomRoles } from "../domain";
import { isError } from "../errors";
import * as groupRoleService from "./groupRoleService";

/**
 * The role an upload's `role` is stored as in `groupId`: itself, but for a
 * group's own role made offline under the derived id of a name the group's
 * role was renamed onto (`groupRoleService.renamedOnto`), which is that role.
 * Whether it fits the entry is `fitsEntry`'s.
 */
export const storedRole = async (ctx: ServiceContext, groupId: string, role: EntryRole) => {
  const id = customRoleId(role);
  if (id === null) return role;
  const holder = await groupRoleService.renamedOnto(ctx, groupId, id);
  if (isError(holder)) return holder;
  return holder ? customRole(holder.id) : role;
};

/**
 * Whether a role fits an entry: a built-in of its kind, or, on a note or an
 * event, one of its group's catalog or one of its own here-only roles
 * (never another entry's).
 */
export const fitsEntry = async (
  ctx: ServiceContext,
  entry: PeopledEntry & { id: string; groupId: string },
  role: EntryRole,
) => {
  const id = customRoleId(role);
  if (id === null) return rolesForEntry(entry).some((one) => one === role);
  if (!takesCustomRoles(entry.kind)) return false;
  const row = await groupRoleService.getInGroup(id, entry.groupId, ctx, { entryId: entry.id });
  return isError(row) ? row : row !== null;
};
