import type { CareGroupMember, Provider, Tx } from "../db";
import type { ErrorCode } from "../errors";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { canManageEmergencyContacts } from "../domain/profiles/profileVisibility";
import { isError, newError } from "../errors";
import { careGroupMemberModel, providerModel } from "../models";
import { isSystemUser } from "../permissions";

// What the emergency list (profiles) needs under the services that change a
// member's details: who the actor is, and taking a member off the list when
// the group stops seeing a phone of theirs. Saving the list is
// emergencyListService's, which stands on those services.

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/** The actor's role in the group (the system acts as an owner); null for a non-member. */
export const actorRole = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  if (isSystemUser(ctx.authUser)) return "owner" as const;
  if (!ctx.authUser) return null;
  return careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
};

/**
 * The group's memberships, locked, once the actor is known to be an owner or
 * admin of it; else the caller's own refusal (`codes`).
 */
export const lockForManager = async (
  ctx: ServiceContext,
  groupId: string,
  tx: Tx,
  codes: { notFound: ErrorCode; notAllowed: ErrorCode },
) => {
  const role = await actorRole(ctx, groupId, tx);
  if (isError(role)) return role;
  if (!role) return newError({ code: codes.notFound });
  if (!canManageEmergencyContacts(role)) return newError({ code: codes.notAllowed });
  const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
  if (isError(members) || isSystemUser(ctx.authUser)) return members;
  // Judged again as they are now: the actor may have been removed, or lost the role, while this waited.
  const now = members.find((m) => m.userId === ctx.authUser?.id);
  if (!now) return newError({ code: codes.notFound });
  return canManageEmergencyContacts(now.role) ? members : newError({ code: codes.notAllowed });
};

/** Set a saved person's place on the list. Unchecked: the caller has checked the actor and holds the memberships. */
export const setContactRank = async (tx: Tx, contact: Provider, emergencyRank: number | null) => {
  if (contact.emergencyRank === emergencyRank) return null;
  const res = await providerModel.update({
    ...system(tx),
    filter: { id: { type: "eq", value: contact.id } },
    data: { emergencyRank },
  });
  return isError(res) ? res : null;
};

/** Change a membership's part of the list. Unchecked, as `setContactRank`. */
export const setMemberPlace = async (
  tx: Tx,
  member: CareGroupMember,
  data: Partial<Pick<CareGroupMember, "emergencyRank" | "isPrimaryContact" | "emergencyDroppedAt">>,
) => {
  const same = Object.entries(data).every(([key, value]) => member[key as keyof typeof data] === value);
  if (same) return null;
  const res = await careGroupMemberModel.update({
    ...system(tx),
    filter: { id: { type: "eq", value: member.id } },
    data,
  });
  return isError(res) ? res : null;
};

/**
 * Take a member off the list, the saved people linked to them (`contacts`)
 * too, and clear their primary flag: the group sees no phone of theirs. Only
 * one it saw a phone of before (`hadPhone`) was shown on the list: then
 * managers see a note on the profile until they save the list again. Returns
 * whether they were. The rest keep their ranks: gaps are fine. The caller
 * holds the memberships, or made this one.
 */
export const dropMember = async (
  tx: Tx,
  member: CareGroupMember,
  contacts: readonly Provider[],
  hadPhone: boolean,
) => {
  const ranked = contacts.filter((c) => c.emergencyRank != null);
  if (member.emergencyRank == null && !member.isPrimaryContact && !ranked.length) return false;
  for (const contact of ranked) {
    const cleared = await setContactRank(tx, contact, null);
    if (cleared) return cleared;
  }
  const dropped = await setMemberPlace(tx, member, {
    emergencyRank: null,
    isPrimaryContact: false,
    ...(hadPhone && { emergencyDroppedAt: new Date().toISOString() }),
  });
  return dropped ?? hadPhone;
};
