import type { GroupRoleName } from "../constants";
import type { CareGroupMemberInsert, Tx } from "../db";
import type { ServiceContext } from "./types";

import {
  GROUP_MANAGER_ROLES,
  hasGroupRole,
  isManagerRole,
  isOwnerRole,
  OWNER_ROLES,
  SYSTEM_USER,
} from "../constants";
import { withTransaction } from "../db";
import { isError, newError } from "../errors";
import {
  appInviteModel,
  careGroupInviteModel,
  careGroupMemberModel,
  providerModel,
  registeredAppGroupModel,
} from "../models";
import { isSystemUser } from "../permissions";
import { getService } from "./baseService";
import { removeForMember as removeCalendarSettings } from "./calendarSettingService";
import { revokeForMember } from "./connectorGrantService";
import { disconnectForMember as disconnectGoogle } from "./googleConnectionService";
import { rebuildShares } from "./memberSharingService";
import { withDeadlockRetry } from "./retryOnDeadlock";
import { releaseAssignee } from "./todoService";

export const schemaName = careGroupMemberModel.schemaName;

// Reads come straight from the model (RBAC: any member of the group).
// Writes add rules the permissions map can't express:
//   - only owners add, promote to, demote from, or remove owners
//   - a group always keeps at least one owner
//   - a member who goes keeps their open todos as a typed-in name (never when their account is deleted)
//   - a member who goes loses their assistants' connections to the group
//   - a member who goes loses their calendar settings, feed and reminder overrides there
//   - a member who goes, or drops below manager, loses their waiting invites and
//     links; an owner who stops being one loses their owner invites
//   - an owner or admin who goes, or drops below admin, loses their roles in
//     the group's apps (a lower role's app roles stay)
export const { get, getById, list } = getService(careGroupMemberModel);

/** Whether the actor may touch owner memberships in `groupId`. */
const actorIsOwner = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  if (isSystemUser(ctx.authUser)) return true;
  if (!ctx.authUser) return false;
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  return isOwnerRole(role);
};

/** Fails when removing one owner from `groupId` would leave it with none. */
const ensureAnotherOwner = async (groupId: string, tx: Tx) => {
  const owners = await careGroupMemberModel.lockOwners(groupId, tx);
  if (isError(owners)) return owners;
  return owners > 1 ? null : newError({ code: "careGroupMemberService:lastOwner" });
};

/**
 * Load a membership the actor can see, inside `tx`, locked first: the role
 * it returns can't change under the owner-only and last-owner checks.
 */
const getTarget = async (ctx: ServiceContext, id: string, tx: Tx) => {
  const locked = await careGroupMemberModel.lockForChange(id, tx);
  if (locked) return locked;
  const target = await careGroupMemberModel.getById(id, { ...ctx, tx });
  if (isError(target)) return target;
  return target ?? newError({ code: "careGroupMemberService:notFound" });
};

/**
 * Withdraw the waiting invites and links `userId` made in `groupId` (only
 * their owner invites with `ownersOnly`), in `tx`: a manager's invites end
 * with the role that let them make them. Declined ones that haven't run out
 * go too, so a decline can't be undone into a waiting invite later. Staff and
 * system invites (made by the system) are never theirs. Their waiting invites
 * to the group from an app go too (not with `ownersOnly`: none makes an owner).
 */
const revokeInvitesOf = async (
  groupId: string,
  userId: string,
  tx: Tx,
  { ownersOnly = false }: { ownersOnly?: boolean } = {},
) => {
  const revokeWhen = async (when: "pending" | "declined") => {
    const revoked = await careGroupInviteModel.update({
      authUser: SYSTEM_USER,
      tx,
      filter: {
        groupId: { type: "eq", value: groupId },
        createdBy: { type: "eq", value: userId },
        status: { type: "eq", value: when },
        ...(when === "declined" ? { expiresAt: { type: "gt", value: new Date().toISOString() } } : {}),
        ...(ownersOnly ? { role: { type: "inArray", value: [...OWNER_ROLES] } } : {}),
      },
      data: { status: "revoked" },
    });
    return isError(revoked) && revoked.code !== "baseModel:update:nothingUpdated" ? revoked : null;
  };
  const revokeAppInvites = async () => {
    if (ownersOnly) return null;
    const revoked = await appInviteModel.update({
      authUser: SYSTEM_USER,
      tx,
      filter: {
        groupId: { type: "eq", value: groupId },
        sentBy: { type: "eq", value: userId },
        status: { type: "eq", value: "pending" },
      },
      data: { status: "revoked", respondedAt: new Date().toISOString() },
    });
    return isError(revoked) && revoked.code !== "baseModel:update:nothingUpdated" ? revoked : null;
  };
  return (await revokeWhen("pending")) ?? (await revokeWhen("declined")) ?? revokeAppInvites();
};

/**
 * Add a user to a group directly. Normal sign-ups come through invites;
 * this is for staff tools, tests and accepting an invite. The group sees
 * none of their account's contact details until they tick them for it, but
 * what is saved on a contact that names them already (they were a member
 * before): those contacts are locked first, so an edit of one under way ends
 * before it's read. A caller that locks the group's memberships too does it
 * before this.
 */
export const create = (ctx: ServiceContext, data: CareGroupMemberInsert) =>
  withTransaction(async (tx) => {
    if (isOwnerRole(data.role)) {
      const isOwner = await actorIsOwner(ctx, data.groupId, tx);
      if (isError(isOwner)) return isOwner;
      if (!isOwner) return newError({ code: "careGroupMemberService:ownerOnly" });
    }
    const created = await careGroupMemberModel.create({ ...ctx, tx, data });
    if (isError(created)) return created;
    const naming = await providerModel.listNaming(data.userId, tx, data.groupId);
    if (isError(naming)) return naming;
    if (naming.length) {
      const ids = naming.map(({ id }) => id);
      const held = await providerModel.lockLiveMany(data.groupId, ids, tx);
      if (isError(held)) return held;
    }
    const shown = await rebuildShares(tx, data.userId, data.groupId);
    return isError(shown) ? shown : created;
  }, ctx);

/** Change a member's group role. */
export const updateRole = (ctx: ServiceContext, { id, role }: { id: string; role: GroupRoleName }) =>
  withTransaction(async (tx) => {
    const target = await getTarget(ctx, id, tx);
    if (isError(target)) return target;
    if (target.role === role) return target;

    if (isOwnerRole(target.role) || isOwnerRole(role)) {
      const isOwner = await actorIsOwner(ctx, target.groupId, tx);
      if (isError(isOwner)) return isOwner;
      if (!isOwner) return newError({ code: "careGroupMemberService:ownerOnly" });
    }

    if (isOwnerRole(target.role)) {
      const lastOwner = await ensureAnotherOwner(target.groupId, tx);
      if (lastOwner) return lastOwner;
    }

    const updated = await careGroupMemberModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
      data: { role },
    });
    if (isError(updated)) return updated;
    const [changed] = updated;
    if (!changed) return newError({ code: "careGroupMemberService:notFound" });

    // Their app roles end with a manager's role; a lower role's stay.
    if (isManagerRole(target.role) && !isManagerRole(role)) {
      const ended = await registeredAppGroupModel.endRolesOf(tx, target);
      if (ended) return ended;
    }

    // Their invites end with the role that let them make them.
    if (!isManagerRole(role)) {
      const withdrawn = await revokeInvitesOf(target.groupId, target.userId, tx);
      if (withdrawn) return withdrawn;
    } else if (hasGroupRole(OWNER_ROLES, target.role) && !hasGroupRole(OWNER_ROLES, role)) {
      const withdrawn = await revokeInvitesOf(target.groupId, target.userId, tx, { ownersOnly: true });
      if (withdrawn) return withdrawn;
    }
    return changed;
  }, ctx);

/**
 * Everything of `userId`'s that ends with their membership of `groupId`, as
 * the system in `tx`; the membership row is the caller's to remove. With
 * `keepName` their open todos keep their name as a typed-in assignee; without
 * it (their account is being deleted) todos are left alone, and
 * `assignee_id` empties when the account row goes. With `removeCalendar` their
 * Google calendar for the group is deleted too, after commit.
 */
export const leaveSteps = async (
  tx: Tx,
  {
    groupId,
    userId,
    keepName,
    removeCalendar = false,
  }: { groupId: string; userId: string; keepName: boolean; removeCalendar?: boolean },
) => {
  if (keepName) {
    const released = await releaseAssignee(tx, groupId, userId);
    if (isError(released)) return released;
  }
  // Their AI assistants' access to the group ends with the membership.
  const disconnected = await revokeForMember(tx, groupId, userId);
  if (disconnected) return disconnected;
  // Their reminders, feed and details consent end with it too.
  const forgotten = await removeCalendarSettings(tx, groupId, userId);
  if (forgotten) return forgotten;
  // And their Google calendar stops updating (revoked after commit; the calendar stays unless it's to go).
  const unsynced = await disconnectGoogle(tx, groupId, userId, { removeCalendar });
  if (unsynced) return unsynced;
  // The invites and links they made stop working.
  return revokeInvitesOf(groupId, userId, tx);
};

/**
 * Remove a member. Owners can only be removed by an owner (or themselves).
 * Run again if a deadlock undid it: a write of several todos can lock one
 * before the membership of another's assignee (`holdMember`).
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withDeadlockRetry(ctx, async (tx) => {
    const target = await getTarget(ctx, id, tx);
    if (isError(target)) return target;

    if (isOwnerRole(target.role)) {
      const isSelf = target.userId === ctx.authUser?.id;
      if (!isSelf) {
        const isOwner = await actorIsOwner(ctx, target.groupId, tx);
        if (isError(isOwner)) return isOwner;
        if (!isOwner) return newError({ code: "careGroupMemberService:ownerOnly" });
      }
      const lastOwner = await ensureAnotherOwner(target.groupId, tx);
      if (lastOwner) return lastOwner;
    }

    const removed = await careGroupMemberModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (isError(removed)) return removed;
    if (isManagerRole(target.role)) {
      const ended = await registeredAppGroupModel.endRolesOf(tx, target);
      if (ended) return ended;
    }
    const left = await leaveSteps(tx, { groupId: target.groupId, userId: target.userId, keepName: true });
    if (left) return left;
    return removed;
  });

/** The actor leaves `groupId`. The last owner must hand over ownership first. */
export const leave = async (ctx: ServiceContext, groupId: string) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const membership = await careGroupMemberModel.get({
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: ctx.authUser.id } },
  });
  if (isError(membership)) return membership;
  if (!membership) return newError({ code: "careGroupMemberService:notFound" });
  return remove(ctx, membership.id);
};

/**
 * Whether each member of `groupId` has confirmed their email, and when they
 * last signed in (their latest remaining session; null when none is left).
 * Owners and admins only: a non-member gets `notFound`, any other member
 * `managersOnly`. The model scopes the rows in SQL too. Never the email.
 */
export const accountStatuses = async (ctx: ServiceContext, groupId: string) => {
  if (isSystemUser(ctx.authUser)) return careGroupMemberModel.accountStatuses(groupId, null);
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id);
  if (isError(role)) return role;
  if (!role) return newError({ code: "careGroupMemberService:notFound" });
  if (!GROUP_MANAGER_ROLES.some((managerRole) => managerRole === role))
    return newError({ code: "careGroupMemberService:managersOnly" });
  return careGroupMemberModel.accountStatuses(groupId, ctx.authUser.id);
};
