import type { Provider, Tx } from "../db";
import type { ServiceContext } from "./types";

import { z } from "zod";
import { SYSTEM_USER } from "../constants";
import { isPersonType } from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, providerModel } from "../models";
import { lockForManager } from "./emergencyContactService";
import { invalid } from "./invalid";
import { noticeSaved, rebuildShares } from "./memberSharingService";
import { withDeadlockRetry } from "./retryOnDeadlock";

// A saved person who is a member of the group: the contact names the account
// (`provider.member_user_id`), and nothing given to either moves. The link
// counts only while that account is a member of the contact's group, so
// leaving needs no step here, and joining again finds it. Only this service
// sets or clears it. Locks: the group's memberships, then the contact, then
// the account's details, as every change to what a group sees takes them.

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

const linkZSchema = z.strictObject({ groupId: z.uuid(), contactId: z.uuid(), userId: z.uuid() });
const unlinkZSchema = linkZSchema.omit({ userId: true });

const contactGone = () => newError({ code: "contactMemberService:contactNotFound" });

const forManager = (ctx: ServiceContext, groupId: string, tx: Tx) =>
  lockForManager(ctx, groupId, tx, {
    notFound: "contactMemberService:notFound",
    notAllowed: "contactMemberService:notAllowed",
  });

const setMember = async (tx: Tx, contact: Provider, memberUserId: string | null) => {
  const updated = await providerModel.update({
    ...system(tx),
    filter: { id: { type: "eq", value: contact.id } },
    data: { memberUserId },
  });
  return isError(updated) ? updated : (updated[0] ?? contactGone());
};

const isLinked = (contact: Provider, members: readonly { userId: string }[]) =>
  members.some((m) => m.userId === contact.memberUserId);

/** Set the link and bring what the group sees of the member in step. The caller holds the memberships and the contact. */
const setLink = async (tx: Tx, contact: Provider, membership: Parameters<typeof noticeSaved>[1]) => {
  const saved = await setMember(tx, contact, membership.userId);
  if (isError(saved)) return saved;
  const noticed = await noticeSaved(tx, membership);
  if (noticed) return noticed;
  const shown = await rebuildShares(tx, membership.userId, membership.groupId);
  return isError(shown) ? shown : saved;
};

/**
 * Link the group's saved person to one of its members (owners and admins):
 * what is given to either is the member's, and the contact's own details fill
 * what the group wouldn't otherwise see of them. One that names someone who
 * left can be linked again; one linked to another member is refused. Linking
 * what is linked so already changes nothing.
 */
export const link = (ctx: ServiceContext, input: z.input<typeof linkZSchema>) =>
  withDeadlockRetry(ctx, async (tx) => {
    const parsed = linkZSchema.safeParse(input);
    if (!parsed.success) return invalid("contactMemberService:invalid", parsed.error);
    const { groupId, contactId, userId } = parsed.data;
    const members = await forManager(ctx, groupId, tx);
    if (isError(members)) return members;
    const membership = members.find((m) => m.userId === userId);
    if (!membership) return newError({ code: "contactMemberService:notMember" });
    const contact = await providerModel.lockLive(contactId, tx, "update");
    if (isError(contact)) return contact;
    if (contact?.groupId !== groupId) return contactGone();
    if (!isPersonType(contact.type)) return newError({ code: "contactMemberService:notPerson" });
    if (contact.memberUserId === userId) return contact;
    if (isLinked(contact, members)) return newError({ code: "contactMemberService:taken" });
    return setLink(tx, contact, membership);
  });

/**
 * Take a contact and its member apart (owners and admins), the Undo of `link`
 * too: each has their own things again. A member whose phone came from the
 * contact stops being an emergency contact. Not linked: nothing to do.
 */
export const unlink = (ctx: ServiceContext, input: z.input<typeof unlinkZSchema>) =>
  withDeadlockRetry(ctx, async (tx) => {
    const parsed = unlinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("contactMemberService:invalid", parsed.error);
    const { groupId, contactId } = parsed.data;
    const members = await forManager(ctx, groupId, tx);
    if (isError(members)) return members;
    const contact = await providerModel.lockLive(contactId, tx, "update");
    if (isError(contact)) return contact;
    if (contact?.groupId !== groupId) return contactGone();
    const userId = contact.memberUserId;
    if (!userId) return contact;
    const saved = await setMember(tx, contact, null);
    if (isError(saved)) return saved;
    const shown = await rebuildShares(tx, userId, groupId);
    return isError(shown) ? shown : saved;
  });

/**
 * The saved person an invite is made for, held until `tx` ends: someone live
 * in the group who isn't a member. The caller has checked who invites.
 */
export const holdInvited = async (tx: Tx, { groupId, contactId }: { groupId: string; contactId: string }) => {
  const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
  if (isError(members)) return members;
  const contact = await providerModel.lockLive(contactId, tx, "update");
  if (isError(contact)) return contact;
  if (contact?.groupId !== groupId) return contactGone();
  if (!isPersonType(contact.type)) return newError({ code: "contactMemberService:notInvitable" });
  return isLinked(contact, members) ? newError({ code: "contactMemberService:alreadyMember" }) : contact;
};

/**
 * Someone joined through an invite made from the contact: link them, as the
 * system, in the join's `tx`. Nothing is done (and nothing fails) when the
 * contact is gone, a place, or linked to someone since: they simply join.
 */
export const linkJoined = async (
  tx: Tx,
  { groupId, contactId, userId }: { groupId: string; contactId: string; userId: string },
) => {
  const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
  if (isError(members)) return members;
  const membership = members.find((m) => m.userId === userId);
  const contact = await providerModel.lockLive(contactId, tx, "update");
  if (isError(contact)) return contact;
  if (!membership || contact?.groupId !== groupId || !isPersonType(contact.type)) return null;
  if (isLinked(contact, members)) return null;
  const linked = await setLink(tx, contact, membership);
  return isError(linked) ? linked : null;
};
