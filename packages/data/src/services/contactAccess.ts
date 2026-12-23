import type { Provider, Tx } from "../db";
import type { ServiceContext } from "./types";

import { canEditContact } from "../domain/profiles/profileVisibility";
import { isError } from "../errors";
import { careGroupMemberModel } from "../models";
import { isSystemUser, rejectError } from "../permissions";

/**
 * The refusal when the actor may not edit or delete this contact (`canEditContact`): one linked to a member follows
 * that member, an emergency contact is an owner's or admin's. Null when they may, and for a non-member and for a
 * contact that is neither, as every write is scoped in SQL and answers those itself.
 */
export const refuseContactEdit = async (
  ctx: ServiceContext,
  tx: Tx,
  { groupId, memberUserId, emergencyRank }: Pick<Provider, "groupId" | "memberUserId" | "emergencyRank">,
) => {
  if (!ctx.authUser || isSystemUser(ctx.authUser)) return null;
  if (!memberUserId && emergencyRank == null) return null;
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  if (!role) return null;
  const memberRole = memberUserId ? await careGroupMemberModel.getRole(groupId, memberUserId, { tx }) : null;
  if (isError(memberRole)) return memberRole;
  const member = memberRole ? { isSelf: memberUserId === ctx.authUser.id, role: memberRole } : null;
  return canEditContact(role, { emergencyRank, member }) ? null : rejectError(ctx.authUser);
};
