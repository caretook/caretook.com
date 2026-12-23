import type { z } from "zod";
import type { CareGroupMember, Provider, SharedField, Tx } from "../db";
import type { SharedContact } from "../domain/profiles/profileVisibility";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { contactNoticeAnswerZSchema, memberDetailsZSchema, sharedFieldsZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import {
  careGroupMemberModel,
  memberContactNoticeModel,
  memberContactShareModel,
  providerModel,
  userContactModel,
} from "../models";
import { isSystemUser } from "../permissions";
import { dropMember } from "./emergencyContactService";
import {
  accountDetails,
  canBeEmergencyContact,
  canEditMemberDetails,
  contactDiffers,
  groupDetails,
  heldDetails,
  savedDetails,
  SHARED_FIELDS,
  sharedContact,
  sharesAnything,
} from "../domain/profiles/profileVisibility";
import { invalid } from "./invalid";

// A member's details in each of their care groups (profiles): how they're
// related to the recipient and the group's own phones, email and address for
// them, all on the membership, set by them or the group's owners and admins;
// and the `member_contact_share` projection the group reads. The projection is
// only ever written here, in the same transaction as the change that moves it.
// Here too: the notices that tell a member someone else set a detail that
// differs from their account's.

export const schemaName = memberContactShareModel.schemaName;

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/** A user's account contact details, held. Unscoped. */
const accountOf = async (userId: string, tx: Tx) => {
  const row = await userContactModel.holdForUser(userId, tx);
  if (isError(row)) return row;
  return accountDetails(row);
};

/** What the member's linked contacts say of them (`listNaming`'s rows of the membership's group). Unscoped. */
export const savedOf = async (tx: Tx, { userId, groupId }: { userId: string; groupId: string }) => {
  const contacts = await providerModel.listNaming(userId, tx, groupId);
  return isError(contacts) ? contacts : savedDetails(contacts);
};

/**
 * Bring one membership's share row in step with the group's own details,
 * the member's account and what's saved on the `contacts` linked to them: written when it shows anything, deleted when not. A
 * member left with no phone the group sees drops off the emergency list (and
 * loses the primary flag). Returns whether that happened. The caller holds
 * the group's memberships, or made this one.
 */
const syncShare = async (
  tx: Tx,
  membership: CareGroupMember,
  account: SharedContact,
  contacts: readonly Provider[],
) => {
  const share = sharedContact({
    account,
    sharedFields: membership.sharedFields,
    group: groupDetails(membership),
    saved: savedDetails(contacts),
  });
  const existing = await memberContactShareModel.getById(membership.id, system(tx));
  if (isError(existing)) return existing;

  if (sharesAnything(share)) {
    const res = await memberContactShareModel.upsert({
      ...system(tx),
      data: { id: membership.id, groupId: membership.groupId, userId: membership.userId, ...share },
    });
    if (isError(res)) return res;
  } else if (existing) {
    const res = await memberContactShareModel.remove({
      ...system(tx),
      filter: { id: { type: "eq", value: membership.id } },
    });
    if (isError(res)) return res;
  }

  if (canBeEmergencyContact(share)) return false;
  return dropMember(tx, membership, contacts, canBeEmergencyContact(existing));
};

/**
 * Lock every membership of `userId`'s groups, then their contact details,
 * before those details change: the order a group's own change takes
 * (memberships, then the account's details), so the two wait on each other
 * instead of deadlocking.
 */
export const holdGroupsOf = async (tx: Tx, userId: string) => {
  const memberships = await careGroupMemberModel.listForUser(userId, tx);
  if (isError(memberships)) return memberships;
  const held = await careGroupMemberModel.lockForAccount(
    userId,
    memberships.map((m) => m.groupId),
    tx,
  );
  return isError(held) ? held : userContactModel.lockForUser(userId, tx);
};

/**
 * Rebuild every share of `userId` (after their contact details change), or
 * only `groupId`'s (after that membership is made or changes), and close each
 * notice with no difference left. The caller holds the memberships, as whoever
 * links a contact to the member or edits a linked one does, so what's read of
 * those contacts can't change under it. Returns the groups whose emergency
 * list they left, so managers can be told.
 */
export const rebuildShares = async (tx: Tx, userId: string, groupId?: string) => {
  const account = await accountOf(userId, tx);
  if (isError(account)) return account;
  const memberships = await careGroupMemberModel.listForUser(userId, tx);
  if (isError(memberships)) return memberships;

  const contacts = await providerModel.listNaming(userId, tx, groupId);
  if (isError(contacts)) return contacts;

  const droppedFrom: string[] = [];
  for (const membership of memberships) {
    if (groupId && membership.groupId !== groupId) continue;
    const linked = contacts.filter((c) => c.groupId === membership.groupId);
    const dropped = await syncShare(tx, membership, account, linked);
    if (isError(dropped)) return dropped;
    if (dropped) droppedFrom.push(membership.groupId);
    const settled = await closeSettledNotices(tx, membership, account, savedDetails(linked));
    if (settled) return settled;
  }
  return droppedFrom;
};

/** Where each detail is kept on the membership. */
const GROUP_COLUMN = { phones: "contactPhones", email: "contactEmail", address: "contactAddress" } as const;

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const notFound = () => newError({ code: "memberSharingService:notFound" });

/** The details of the membership whose notice is open. */
const openNotices = async (tx: Tx, membershipId: string) => {
  const row = await memberContactNoticeModel.getById(membershipId, system(tx));
  if (isError(row)) return row;
  return row?.fields ?? [];
};

/** Store which of the membership's notices are open: no row for none. */
const saveNotices = async (tx: Tx, membership: CareGroupMember, fields: readonly SharedField[]) => {
  const before = await openNotices(tx, membership.id);
  if (isError(before)) return before;
  const next = SHARED_FIELDS.filter((field) => fields.includes(field));
  if (sameValue(next, before)) return null;
  const res = next.length
    ? await memberContactNoticeModel.upsert({
        ...system(tx),
        data: { id: membership.id, groupId: membership.groupId, fields: next },
      })
    : await memberContactNoticeModel.remove({
        ...system(tx),
        filter: { id: { type: "eq", value: membership.id } },
      });
  return isError(res) ? res : null;
};

/** Change the membership as the system: the caller has checked the actor and holds the row. */
const saveMembership = async (tx: Tx, membership: CareGroupMember, data: Partial<CareGroupMember>) => {
  if (!Object.keys(data).length) return membership;
  const updated = await careGroupMemberModel.update({
    ...system(tx),
    filter: { id: { type: "eq", value: membership.id } },
    data,
  });
  if (isError(updated)) return updated;
  return updated[0] ?? membership;
};

/** Where each detail is kept on a saved contact, and none of it. */
const CLEARED = { phones: { phones: [] }, email: { email: null }, address: { address: null } } as const;

/** Clear `fields` on the contacts linked to the member, or their old values would show through. */
const clearSaved = async (tx: Tx, { userId, groupId }: CareGroupMember, fields: readonly SharedField[]) => {
  if (!fields.length) return null;
  const contacts = await providerModel.listNaming(userId, tx, groupId);
  if (isError(contacts)) return contacts;
  for (const contact of contacts) {
    const held = fields.filter((field) => savedDetails([contact])[field]);
    if (!held.length) continue;
    const res = await providerModel.update({
      ...system(tx),
      filter: { id: { type: "eq", value: contact.id } },
      data: Object.assign({}, ...held.map((field) => CLEARED[field])) as Partial<Provider>,
    });
    if (isError(res)) return res;
  }
  return null;
};

/**
 * Change how `userId` is related to the recipient and the contact details the
 * group holds for them (`heldDetails`). Fields left out, or as they were, keep
 * their value; empty clears, on the contacts linked to them too. By the
 * member themselves, an owner or admin of the group, or a caretaker
 * (`canEditMemberDetails`); a non-member gets not-found. A value someone else sets that differs from the member's account
 * opens that detail's notice, for the member alone: the result never says so,
 * nor whether the account holds anything.
 */
export const updateDetails = (
  ctx: ServiceContext,
  groupId: string,
  userId: string,
  input: z.input<typeof memberDetailsZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = memberDetailsZSchema.safeParse(input);
    if (!parsed.success) return invalid("memberSharingService:invalid", parsed.error);
    const { authUser } = ctx;
    if (!authUser) return newError({ code: "permissions:unauthenticated" });
    const bySystem = isSystemUser(authUser);
    if (!bySystem) {
      const role = await careGroupMemberModel.getRole(groupId, authUser.id, { tx });
      if (isError(role)) return role;
      if (!role) return notFound();
    }

    // The emergency list's lock, as a lost phone takes them off it; the actor's role can't change under it.
    const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
    if (isError(members)) return members;
    const role = bySystem ? "owner" : members.find((m) => m.userId === authUser.id)?.role;
    const membership = members.find((m) => m.userId === userId);
    if (!role) return notFound();
    const isSelf = userId === authUser.id;
    if (!canEditMemberDetails(role, isSelf, membership?.role))
      return newError({ code: "memberSharingService:notAllowed" });
    if (!membership) return notFound();

    const { relationship } = parsed.data;
    const linked = await savedOf(tx, membership);
    if (isError(linked)) return linked;
    const before = heldDetails(groupDetails(membership), linked);
    const after: SharedContact = {
      phones: parsed.data.phones === undefined ? before.phones : parsed.data.phones,
      email: parsed.data.email === undefined ? before.email : parsed.data.email,
      address: parsed.data.address === undefined ? before.address : parsed.data.address,
    };
    if (!after.phones?.length) after.phones = null;
    const changed = SHARED_FIELDS.filter((field) => !sameValue(after[field], before[field]));

    const saved = await saveMembership(tx, membership, {
      ...(relationship !== undefined && relationship !== membership.relationship ? { relationship } : {}),
      ...Object.fromEntries(changed.map((field) => [GROUP_COLUMN[field], after[field]])),
    });
    if (isError(saved)) return saved;
    const cleared = await clearSaved(
      tx,
      membership,
      changed.filter((field) => !after[field]),
    );
    if (cleared) return cleared;

    let dropped = false;
    if (changed.length) {
      const account = await accountOf(userId, tx);
      if (isError(account)) return account;
      const open = await openNotices(tx, membership.id);
      if (isError(open)) return open;
      // Someone else's relabelled or reformatted value is no new one: its notice stays as it was.
      const rewritten = changed.filter((field) => isSelf || contactDiffers(field, after, before));
      const opened = rewritten.filter(
        (field) => !isSelf && after[field] && account[field] && contactDiffers(field, after, account),
      );
      const noticed = await saveNotices(tx, membership, [
        ...open.filter((field) => !rewritten.includes(field)),
        ...opened,
      ]);
      if (noticed) return noticed;

      const droppedFrom = await rebuildShares(tx, userId, groupId);
      if (isError(droppedFrom)) return droppedFrom;
      dropped = droppedFrom.length > 0;
    }

    const share = await memberContactShareModel.getById(membership.id, system(tx));
    if (isError(share)) return share;
    return {
      groupId,
      userId,
      relationship: saved.relationship,
      ...after,
      share: share ? { phones: share.phones, email: share.email, address: share.address } : null,
      droppedFromEmergencyList: dropped,
    };
  }, ctx);

/** A detail someone else set for the group that differs from the member's account. */
export type ContactNotice = {
  field: SharedField;
  group: NonNullable<SharedContact[SharedField]>;
  account: NonNullable<SharedContact[SharedField]>;
};

/** The details the group holds for the member, but a saved one only where the account's isn't ticked, which wins over it. */
const shownHeld = (membership: CareGroupMember, saved: SharedContact) => {
  const beaten = (field: SharedField) => membership.sharedFields.includes(field);
  return heldDetails(groupDetails(membership), {
    phones: beaten("phones") ? null : saved.phones,
    email: beaten("email") ? null : saved.email,
    address: beaten("address") ? null : saved.address,
  });
};

/** Of the `open` details, those where both values exist and differ. */
const differing = (
  open: readonly SharedField[],
  membership: CareGroupMember,
  account: SharedContact,
  saved: SharedContact,
): ContactNotice[] => {
  const group = shownHeld(membership, saved);
  return open.flatMap((field): ContactNotice[] => {
    const [groupValue, accountValue] = [group[field], account[field]];
    if (!groupValue || !accountValue || !contactDiffers(field, group, account)) return [];
    return [{ field, group: groupValue, account: accountValue }];
  });
};

const noticesOf = async (tx: Tx, membership: CareGroupMember) => {
  const open = await openNotices(tx, membership.id);
  if (isError(open)) return open;
  if (!open.length) return [];
  const account = await accountOf(membership.userId, tx);
  if (isError(account)) return account;
  const saved = await savedOf(tx, membership);
  if (isError(saved)) return saved;
  return differing(open, membership, account, saved);
};

/**
 * Close the membership's notices the member settled on their account (the
 * same value there now, or none), so a later change of their own opens none.
 */
const closeSettledNotices = async (
  tx: Tx,
  membership: CareGroupMember,
  account: SharedContact,
  saved: SharedContact,
) => {
  const open = await openNotices(tx, membership.id);
  if (isError(open)) return open;
  const left = differing(open, membership, account, saved).map(({ field }) => field);
  return left.length === open.length ? null : saveNotices(tx, membership, left);
};

/**
 * A contact was just linked to the member: open the notice of each detail it
 * now gives the group that differs from their account's (which isn't ticked,
 * nor the group's own set); only of `fields`, where given. The caller holds
 * the memberships, and rebuilds the shares after.
 */
export const noticeSaved = async (
  tx: Tx,
  membership: CareGroupMember,
  fields: readonly SharedField[] = SHARED_FIELDS,
) => {
  const account = await accountOf(membership.userId, tx);
  if (isError(account)) return account;
  const saved = await savedOf(tx, membership);
  if (isError(saved)) return saved;
  const own = groupDetails(membership);
  const opened = differing(
    fields.filter((field) => !own[field]),
    membership,
    account,
    saved,
  ).map(({ field }) => field);
  if (!opened.length) return null;
  const open = await openNotices(tx, membership.id);
  if (isError(open)) return open;
  return saveNotices(tx, membership, [...open, ...opened]);
};

/**
 * Someone other than the member edited a contact linked to them: open the
 * notice of each detail whose saved value (`before`, then) really changed, as
 * `noticeSaved` does. One the member left alone stays closed. The caller holds
 * the memberships, and rebuilds the shares after.
 */
export const noticeSavedChange = async (tx: Tx, membership: CareGroupMember, before: SharedContact) => {
  const after = await savedOf(tx, membership);
  if (isError(after)) return after;
  return noticeSaved(
    tx,
    membership,
    SHARED_FIELDS.filter((field) => contactDiffers(field, after, before)),
  );
};

/** The actor's own membership of the group, its whole list locked; not-found for a non-member. */
const ownMembership = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const { id } = ctx.authUser;
  const role = await careGroupMemberModel.getRole(groupId, id, { tx });
  if (isError(role)) return role;
  if (!role) return notFound();
  const held = await holdGroupsOf(tx, id);
  if (held) return held;
  const membership = await careGroupMemberModel.get({
    ...system(tx),
    filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: id } },
  });
  if (isError(membership)) return membership;
  return membership ?? notFound();
};

/**
 * Set which of the actor's account details this group sees (`fields`, all of
 * them): theirs alone to choose, and no other group's view changes. A detail
 * the account lacks can be ticked: it shows once there is one. A group left
 * seeing no phone of theirs takes them off its emergency list.
 */
export const setSharedFields = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof sharedFieldsZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = sharedFieldsZSchema.safeParse(input);
    if (!parsed.success) return invalid("memberSharingService:invalid", parsed.error);
    const membership = await ownMembership(ctx, groupId, tx);
    if (isError(membership)) return membership;
    const sharedFields = SHARED_FIELDS.filter((field) => parsed.data.includes(field));
    if (!sameValue(sharedFields, membership.sharedFields)) {
      const saved = await saveMembership(tx, membership, { sharedFields });
      if (isError(saved)) return saved;
    }
    const droppedFrom = await rebuildShares(tx, membership.userId, groupId);
    if (isError(droppedFrom)) return droppedFrom;
    return { groupId, sharedFields, droppedFromEmergencyList: droppedFrom.length > 0 };
  }, ctx);

/** The actor's own unanswered notices in the group: per detail, the group's value and their account's. */
export const contactNotices = (ctx: ServiceContext, groupId: string) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const membership = await careGroupMemberModel.get({
      ...ctx,
      tx,
      filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: ctx.authUser.id } },
    });
    if (isError(membership)) return membership;
    if (!membership) return notFound();
    return noticesOf(tx, membership);
  }, ctx);

/**
 * Answer one of the actor's notices: show the `account`'s value in this group
 * (the group's goes), `copy` the group's to their account (which shows it to
 * no other group that couldn't see it), or `leave` both. Nothing is written
 * when the notice is gone or the group's value isn't the one they were shown.
 * Returns whether it was answered, and the notices left.
 */
export const answerContactNotice = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof contactNoticeAnswerZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = contactNoticeAnswerZSchema.safeParse(input);
    if (!parsed.success) return invalid("memberSharingService:invalid", parsed.error);
    const { field, choice, groupValue } = parsed.data;

    const membership = await ownMembership(ctx, groupId, tx);
    if (isError(membership)) return membership;
    const notices = await noticesOf(tx, membership);
    if (isError(notices)) return notices;
    const notice = notices.find((n) => n.field === field);
    if (!notice || !sameValue(notice.group, groupValue)) return { answered: false, notices };

    let current = membership;
    if (choice === "account") {
      const saved = await saveMembership(tx, membership, {
        [GROUP_COLUMN[field]]: null,
        sharedFields: SHARED_FIELDS.filter((f) => f === field || membership.sharedFields.includes(f)),
      });
      if (isError(saved)) return saved;
      current = saved;
    } else if (choice === "copy") {
      const copied = await userContactModel.update({
        ...ctx,
        tx,
        filter: { userId: { type: "eq", value: membership.userId } },
        data: { [field === "email" ? "contactEmail" : field]: notice.group },
      });
      if (isError(copied)) return copied;
    }
    if (choice !== "leave") {
      const rebuilt = await rebuildShares(tx, membership.userId, choice === "account" ? groupId : undefined);
      if (isError(rebuilt)) return rebuilt;
    }
    const open = await openNotices(tx, membership.id);
    if (isError(open)) return open;
    const closed = await saveNotices(
      tx,
      membership,
      open.filter((f) => f !== field),
    );
    if (closed) return closed;
    const left = await noticesOf(tx, current);
    if (isError(left)) return left;
    return { answered: true, notices: left };
  }, ctx);
