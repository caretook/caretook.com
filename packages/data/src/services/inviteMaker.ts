import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { AppError } from "../errors";

import { hasGroupRole, isManagerRole, OWNER_ROLES, SYSTEM_USER } from "../constants";
import { isError } from "../errors";
import { careGroupMemberModel } from "../models";

// The invite maker's recheck, shared by careGroupInviteService (accepting an
// invite, asking with a link) and joinRequestService (approving a request
// that came through a link). Its own module, since careGroupInviteService
// already imports joinRequestService (account-security-2 slice 3, B-1017).

/**
 * Whether the invite's maker may still make it: a member's invite or link
 * works only while they're in the group in a role that may make it (an owner
 * for an owner invite, else an owner or admin). Leaving, removal and
 * demotion revoke them (careGroupMemberService); this catches any made
 * before that, or left behind by a change that skipped the service. Invites
 * the system made (staff's owner invites) are exempt.
 */
export const makerMayStill = async (
  invite: { groupId: string; role: GroupRoleName; createdBy: string },
  tx?: Tx,
): Promise<boolean | AppError> => {
  if (invite.createdBy === SYSTEM_USER.id) return true;
  const role = await careGroupMemberModel.getRole(invite.groupId, invite.createdBy, { tx });
  if (isError(role)) return role;
  return hasGroupRole(OWNER_ROLES, invite.role) ? hasGroupRole(OWNER_ROLES, role) : isManagerRole(role);
};
