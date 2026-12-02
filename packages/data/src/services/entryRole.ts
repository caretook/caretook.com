import type { EntryRole, PeopledEntry } from "../domain";
import type { ServiceContext } from "./types";

import { customRoleId, rolesForEntry, takesCustomRoles } from "../domain";
import { isError } from "../errors";
import * as groupRoleService from "./groupRoleService";

/**
 * Whether a role fits an entry: a built-in of its kind, or, on a note or an
 * event, one of its group's own.
 */
export const fitsEntry = async (
  ctx: ServiceContext,
  entry: PeopledEntry & { groupId: string },
  role: EntryRole,
) => {
  const id = customRoleId(role);
  if (id === null) return rolesForEntry(entry).some((one) => one === role);
  if (!takesCustomRoles(entry.kind)) return false;
  const row = await groupRoleService.getInGroup(id, entry.groupId, ctx);
  return isError(row) ? row : row !== null;
};
