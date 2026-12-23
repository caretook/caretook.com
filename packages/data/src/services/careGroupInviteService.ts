import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { CareGroupInviteModel } from "../models";
import type { InviteState, Language, LinkInviteOptions } from "../db/schema";
import type { JoinMailer } from "./joinRequestService";
import type { ServiceContext, ServiceSelectArgs } from "./types";

import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_PAGE_SIZE, isManagerRole, isOwnerRole, isStaff, SYSTEM_USER } from "../constants";
import { isUniqueRefusal, withTransaction } from "../db";
import {
  CONSENT_VERSION,
  emailKey,
  emailMatches,
  INVITE_TTL_DAYS,
  inviteState,
  linkRoleAllowed,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupConsentModel, careGroupInviteModel, careGroupMemberModel, userModel } from "../models";
import { isSystemUser } from "../permissions";
import { openLinkToken, sealLinkToken } from "../utils/linkToken";
import { getLinkLimits, signupRefusal } from "./appSettingService";
import * as careGroupMemberService from "./careGroupMemberService";
import { groupDisplayName } from "./groupNames";
import * as joinRequestService from "./joinRequestService";
import * as legalAcceptanceService from "./legalAcceptanceService";
import { makerMayStill } from "./inviteMaker";
import * as contactMemberService from "./contactMemberService";
import { demoLocked } from "./demoLock";
import { hasSignUpUse, markSignUpUse } from "./linkSignUpUses";

export { groupDisplayName };

export const schemaName = careGroupInviteModel.schemaName;

type K = typeof schemaName;

export { INVITE_TTL_DAYS };

const system = (tx?: Tx) => ({ authUser: SYSTEM_USER, tx });
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

// Reads and deletes go straight to the model (RBAC: group owners and admins).
export const get = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  careGroupInviteModel.get({ ...ctx, ...opts });

export const getById = (ctx: ServiceContext, id: string) => careGroupInviteModel.getById(id, ctx);

export const list = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  careGroupInviteModel.list({
    ...ctx,
    ...opts,
    paginate: opts.paginate ?? { page: 1, limit: DEFAULT_PAGE_SIZE },
  });

export const remove = (ctx: ServiceContext, opts: ServiceSelectArgs<K>) =>
  careGroupInviteModel.remove({ ...ctx, ...opts });

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------

/** What an invite email says: the new token and the names the invitee will recognise. */
export type InviteEmail = {
  invite: CareGroupInviteModel;
  /** The raw token, for the link. Never stored. */
  token: string;
  /** The group as its members see it: the recipient's preferred name or name, else the group's name. */
  groupName: string;
  inviterName: string | null;
};

/**
 * Queues an invite's email in the service's transaction (the API passes one
 * that calls @caretook/notifications' notify with `tx`), so the invite and its
 * email commit or roll back together. Returns the outbox row's id, to deliver
 * after commit.
 */
export type InviteMailer = (email: InviteEmail, tx: Tx) => Promise<{ id: string } | AppError>;

const newToken = () => randomBytes(32).toString("base64url");
const expiryFromNow = () => new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

/** A user's display name, or null. Unscoped: only for names shown to someone entitled to them. */
const nameOf = async (userId: string | null, tx?: Tx) => {
  if (!userId) return null;
  const user = await userModel.getById(userId, system(tx));
  if (isError(user)) return user;
  return user?.name?.trim() || null;
};

const sendInvite = async (
  invite: CareGroupInviteModel,
  token: string,
  inviterId: string | null,
  tx: Tx,
  mail: InviteMailer | undefined,
) => {
  if (!mail) return null;
  const groupName = await groupDisplayName(invite.groupId, tx);
  if (isError(groupName)) return groupName;
  const inviterName = await nameOf(inviterId, tx);
  if (isError(inviterName)) return inviterName;
  const queued = await mail({ invite, token, groupName, inviterName }, tx);
  if (isError(queued)) return queued;
  return queued.id;
};

// ---------------------------------------------------------------------------
// Inviting
// ---------------------------------------------------------------------------

/** The actor's role in `groupId` (owner for the system), or null. */
const actorRole = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  if (isSystemUser(ctx.authUser)) return "owner" as const;
  if (!ctx.authUser) return null;
  return careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
};

/** Only an owner may invite (or re-invite) an owner. */
const ensureMayInviteRole = async (ctx: ServiceContext, groupId: string, role: GroupRoleName, tx: Tx) => {
  if (!isOwnerRole(role)) return null;
  const mine = await actorRole(ctx, groupId, tx);
  if (isError(mine)) return mine;
  return isOwnerRole(mine) ? null : newError({ code: "careGroupInviteService:ownerOnly" });
};

/**
 * `staffOwner` when `email` delivers to a staff account's inbox (an alias of
 * its address too, as `accept` would match it), a disabled account included.
 */
const staffAddressRefusal = async (email: string, tx: Tx) => {
  const account = await userModel.getWhole({
    ...system(tx),
    filter: { emailKey: { type: "eq", value: emailKey(email) } },
  });
  if (isError(account)) return account;
  return isStaff(account?.roleNames) ? newError({ code: "careGroupInviteService:staffOwner" }) : null;
};

/** Whether `res` is Postgres refusing a second waiting invite to one address in one group. */
const isSecondWaiting = (res: unknown) => isUniqueRefusal(res, ["care_group_invite_pending_unique"]);

/**
 * An invite made for a saved person: one of the group's, not a member
 * (`holdInvited`). The invite or link waiting for them is withdrawn: the new
 * one replaces it.
 */
const forContact = async (groupId: string, contactId: string, tx: Tx) => {
  const contact = await contactMemberService.holdInvited(tx, { groupId, contactId });
  if (isError(contact)) return contact;
  const waiting = await careGroupInviteModel.list({
    ...system(tx),
    filter: waitingFor(groupId, contactId),
    paginate: { page: 1, limit: 100 },
  });
  if (isError(waiting)) return waiting;
  if (!waiting.data.length) return null;
  const revoked = await careGroupInviteModel.update({
    ...system(tx),
    filter: { id: { type: "inArray", value: waiting.data.map(({ id }) => id) } },
    data: { status: "revoked", respondedAt: new Date().toISOString() },
  });
  return isError(revoked) ? revoked : null;
};

/** The invites and links made for a saved person that nobody has answered or withdrawn, expired ones too. */
const waitingFor = (groupId: string, contactId: string) => ({
  groupId: { type: "eq" as const, value: groupId },
  contactId: { type: "eq" as const, value: contactId },
  status: { type: "eq" as const, value: "pending" as const },
});

/**
 * The invite waiting for a saved person, in the actor's scope (owners and
 * admins), or null: one that can still be used, or whose link was used by
 * someone whose request to join hasn't been answered.
 */
export const waitingForContact = async (
  ctx: ServiceContext,
  { groupId, contactId }: { groupId: string; contactId: string },
) => {
  const found = await careGroupInviteModel.list({
    ...ctx,
    filter: waitingFor(groupId, contactId),
    paginate: { page: 1, limit: 100 },
  });
  if (isError(found)) return found;
  for (const invite of found.data) {
    const state = inviteState({ invite });
    if (state === "usable") return invite;
    if (invite.kind !== "link") continue;
    const asked = await joinRequestService.askedWith(invite.id);
    if (isError(asked)) return asked;
    // Used up with no request yet: they signed up with it, and ask next.
    if (asked === "pending" || (state === "usedUp" && !asked)) return invite;
  }
  return null;
};

export type InviteCreateData = {
  groupId: string;
  email: string;
  role: GroupRoleName;
  /**
   * The inviter confirms the care recipient (or their representative) agreed
   * to share with this person (ATTESTATION_TEXT). Required: the invite
   * records who confirmed it, when, and the consent version.
   */
  attested: boolean;
  /**
   * The language the inviter chose for the invitee: the email's when their
   * address has no saved language, and a new account's starting one. Left
   * out: none (the account's own, else English).
   */
  language?: Language;
  /** The saved person it's for: joining links them, and it replaces the invite waiting for them (`forContact`). */
  contactId?: string;
};

/**
 * Invite someone to a group by email (owners and admins; only owners invite
 * owners). Returns the invite, its raw token (for the link; it isn't stored
 * and can't be read back) and the queued email's outbox id, if `mail` was given.
 * Refused while `signup.emailInvites` is off, unless `staffInvite` is set: the
 * staff owner invites (groupAdminService.inviteOwner and
 * staffGroupService.createWithOwnerInvite) aren't members' invites, so the
 * switch doesn't apply to them, and they're refused to a staff account's
 * address (`staffOwner`). The API never sets it.
 */
export const createEmail = async (
  ctx: ServiceContext,
  data: InviteCreateData,
  opts: { mail?: InviteMailer; staffInvite?: boolean } = {},
) => {
  const locked = demoLocked();
  if (locked) return locked;
  return withTransaction(async (tx) => {
    if (!opts.staffInvite) {
      const closed = await signupRefusal("emailInvites");
      if (closed) return closed;
    }
    if (!data.attested) return newError({ code: "careGroupInviteService:notAttested" });
    const inviterId = isSystemUser(ctx.authUser) ? null : (ctx.authUser?.id ?? null);
    // Before any invite row: an expired one may be withdrawn below.
    const held = await careGroupMemberModel.lockForJoin({ userIds: [inviterId], groupId: data.groupId }, tx);
    if (isError(held)) return held;
    const refused = await ensureMayInviteRole(ctx, data.groupId, data.role, tx);
    if (refused) return refused;

    if (opts.staffInvite) {
      const staff = await staffAddressRefusal(data.email, tx);
      if (staff) return staff;
    }

    if (data.contactId) {
      const unfit = await forContact(data.groupId, data.contactId, tx);
      if (unfit) return unfit;
    }

    // Nothing to invite: they're in already, or an invite is waiting.
    const existing = await userModel.getWhole({
      ...system(tx),
      filter: { email: { type: "eq", value: userModel.normalizeEmail(data.email) } },
    });
    if (isError(existing)) return existing;
    if (existing) {
      const role = await careGroupMemberModel.getRole(data.groupId, existing.id, { tx });
      if (isError(role)) return role;
      if (role) return newError({ code: "careGroupInviteService:alreadyMember" });
    }
    const waiting = await careGroupInviteModel.get({
      ...system(tx),
      filter: {
        groupId: { type: "eq", value: data.groupId },
        email: { type: "eq", value: userModel.normalizeEmail(data.email) },
        status: { type: "eq", value: "pending" },
      },
    });
    if (isError(waiting)) return waiting;

    const token = newToken();
    const fields = {
      tokenHash: careGroupInviteModel.hashInviteToken(token),
      expiresAt: expiryFromNow(),
      consentAttestedBy: inviterId,
      consentAttestedAt: new Date().toISOString(),
      consentVersion: CONSENT_VERSION,
    };

    // An expired invite to the same address is replaced, as a resend would.
    if (waiting) {
      if (!waiting.isExpired) return newError({ code: "careGroupInviteService:alreadyInvited" });
      const revoked = await careGroupInviteModel.update({
        ...system(tx),
        filter: byId(waiting.id),
        data: { status: "revoked", respondedAt: new Date().toISOString() },
      });
      if (isError(revoked)) return revoked;
    }

    // Created in the actor's scope: the permissions map decides who may invite.
    const invite = await careGroupInviteModel.create({
      ...ctx,
      tx,
      data: {
        groupId: data.groupId,
        email: data.email,
        role: data.role,
        kind: "email",
        language: data.language ?? null,
        contactId: data.contactId ?? null,
        ...fields,
      },
    });
    // One the read above couldn't see yet (another invite or an undone decline) committed first.
    if (isError(invite))
      return isSecondWaiting(invite) ? newError({ code: "careGroupInviteService:alreadyInvited" }) : invite;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });

    const queued = await sendInvite(invite, token, inviterId, tx, opts.mail);
    if (isError(queued)) return queued;
    return { invite, token, queued };
  }, ctx);
};

/**
 * Send a pending email invite again with a new link. The old link stops
 * working, and the 7 days start again.
 */
export const resend = async (ctx: ServiceContext, id: string, opts: { mail?: InviteMailer } = {}) => {
  const locked = demoLocked();
  if (locked) return locked;
  return withTransaction(async (tx) => {
    const closed = await signupRefusal("emailInvites");
    if (closed) return closed;
    // Read in the actor's scope: only the group's owners and admins see it.
    const current = await careGroupInviteModel.getById(id, { ...ctx, tx });
    if (isError(current)) return current;
    if (!current || current.status !== "pending")
      return newError({ code: "careGroupInviteService:notFound" });
    if (current.kind !== "email") return newError({ code: "careGroupInviteService:wrongKind" });
    const refused = await ensureMayInviteRole(ctx, current.groupId, current.role, tx);
    if (refused) return refused;

    const token = newToken();
    const updated = await careGroupInviteModel.update({
      ...system(tx),
      filter: byId(id),
      data: { tokenHash: careGroupInviteModel.hashInviteToken(token), expiresAt: expiryFromNow() },
    });
    if (isError(updated)) return updated;
    const [invite] = updated;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });

    const inviterId = isSystemUser(ctx.authUser) ? null : (ctx.authUser?.id ?? null);
    const queued = await sendInvite(invite, token, inviterId, tx, opts.mail);
    if (isError(queued)) return queued;
    return { invite, token, queued };
  }, ctx);
};

/**
 * Make an invite link (owners and admins): a role of caretaker or viewer
 * only, an expiry (the `invites.linkDefaultDays` setting when none is given,
 * at most `invites.linkMaxDays`) and an optional maximum number of uses (at
 * most `invites.linkMaxUses`). Refused while invite links are switched off.
 * Anyone with it may ask to join, and an owner or admin approves each
 * request. Its token is returned now and kept sealed (INVITE_LINK_KEY), so
 * `copyLink` can give it again while the link is active. One for a saved
 * person (`contactId`) is good for one use and replaces the invite waiting
 * for them.
 */
export const createLink = async (
  ctx: ServiceContext,
  data: { groupId: string; contactId?: string } & LinkInviteOptions,
) => {
  const locked = demoLocked();
  if (locked) return locked;
  return withTransaction(async (tx) => {
    const closed = await signupRefusal("linkInvites");
    if (closed) return closed;
    if (!linkRoleAllowed(data.role)) return newError({ code: "careGroupInviteService:linkRole" });
    // Read before the locks: a cold settings cache has its own connection.
    const limits = await getLinkLimits();
    const held = await careGroupMemberModel.lockForJoin(
      { userIds: [isSystemUser(ctx.authUser) ? null : (ctx.authUser?.id ?? null)], groupId: data.groupId },
      tx,
    );
    if (isError(held)) return held;
    const mine = await actorRole(ctx, data.groupId, tx);
    if (isError(mine)) return mine;
    if (!isManagerRole(mine)) return newError({ code: "careGroupInviteService:notAllowed" });

    const id = randomUUID();
    const token = newToken();
    const sealed = sealLinkToken(token, id);
    if (!sealed) return newError({ code: "careGroupInviteService:linkKeyMissing" });
    const days = data.expiresInDays ?? limits.defaultDays;
    if (days > limits.maxDays) {
      const message = `At most ${limits.maxDays} days`;
      return newError({
        code: "careGroupInviteService:linkTooLong",
        meta: { issues: [{ path: "expiresInDays", message }] },
      });
    }
    if (data.maxUses != null && data.maxUses > limits.maxUses) {
      const message = `At most ${limits.maxUses}, or no limit`;
      return newError({
        code: "careGroupInviteService:tooManyUses",
        meta: { issues: [{ path: "maxUses", message }] },
      });
    }
    if (data.contactId) {
      const unfit = await forContact(data.groupId, data.contactId, tx);
      if (unfit) return unfit;
    }
    const invite = await careGroupInviteModel.create({
      ...ctx,
      tx,
      data: {
        id,
        groupId: data.groupId,
        kind: "link",
        email: null,
        role: data.role,
        tokenHash: careGroupInviteModel.hashInviteToken(token),
        tokenCiphertext: sealed,
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
        maxUses: data.contactId ? 1 : (data.maxUses ?? null),
        contactId: data.contactId ?? null,
      },
    });
    if (isError(invite)) return invite;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });
    return { invite, token };
  }, ctx);
};

/**
 * An active link's token again, for its group's owners and admins (to copy
 * or share it). Expired, used-up and withdrawn links give nothing, and an
 * email invite's token can never be read back: only its hash is kept.
 */
export const copyLink = async (ctx: ServiceContext, id: string) => {
  const locked = demoLocked();
  if (locked) return locked;
  // Read in the actor's scope: only the group's owners and admins see it.
  const invite = await careGroupInviteModel.getById(id, ctx);
  if (isError(invite)) return invite;
  if (!invite) return newError({ code: "careGroupInviteService:notFound" });
  if (invite.kind !== "link") return newError({ code: "careGroupInviteService:notLink" });
  if (inviteState({ invite }) !== "usable") return newError({ code: "careGroupInviteService:linkInactive" });
  const sealed = await careGroupInviteModel.getSealedToken(id);
  if (isError(sealed)) return sealed;
  const token = sealed ? openLinkToken(sealed, id) : null;
  if (!token) return newError({ code: "careGroupInviteService:linkKeyMissing" });
  return { invite, token };
};

/** Withdraw a pending invite. Its link stops working at once. */
export const revoke = async (ctx: ServiceContext, id: string) => {
  const updated = await careGroupInviteModel.update({
    ...ctx,
    filter: { id: { type: "eq", value: id }, status: { type: "eq", value: "pending" } },
    data: { status: "revoked" },
  });
  if (isError(updated)) {
    return updated.code === "baseModel:update:nothingUpdated"
      ? newError({ code: "careGroupInviteService:notFound" })
      : updated;
  }
  return updated[0] ?? newError({ code: "careGroupInviteService:notFound" });
};

// ---------------------------------------------------------------------------
// The invitee: holding the token is what entitles them to these.
// ---------------------------------------------------------------------------

/**
 * A staff owner invite (groupAdminService.inviteOwner or
 * staffGroupService.createWithOwnerInvite): an owner email invite created by
 * the system, which only those two paths do (members' invites are created in
 * their own scope, so `createdBy` is the member).
 */
const isStaffOwnerInvite = (invite: { kind: string; role: string; createdBy: string }) =>
  invite.kind === "email" && isOwnerRole(invite.role) && invite.createdBy === SYSTEM_USER.id;

/**
 * `settings:signupClosed` while the invite's kind (email or link) is switched
 * off, else null. Staff owner invites aren't members' invites, so the email
 * switch doesn't apply to them.
 */
const kindRefusal = async (invite: { kind: string; role: string; createdBy: string }) =>
  isStaffOwnerInvite(invite) ? null : signupRefusal(invite.kind === "link" ? "linkInvites" : "emailInvites");

/**
 * The invite's state with its maker rechecked: a usable invite whose maker
 * may no longer make it reads as revoked, the same answer a withdrawn one gets.
 */
const currentState = async (invite: CareGroupInviteModel, tx?: Tx) => {
  const state = inviteState({ invite });
  if (state !== "usable") return state;
  const may = await makerMayStill(invite, tx);
  if (isError(may)) return may;
  return may ? state : ("revoked" as const);
};

/**
 * What a token's holder may know before joining: the invite's state, and
 * while it's usable, the group's display name, the inviter's name, the role
 * and (email invites) the address; closed, only its state and kind. Null for
 * a token that matches nothing.
 * `unavailable` while its kind is switched off (admin settings).
 *
 * A link its sign-ups used up still reads usable to the one signed-in person
 * whose own sign-up took a use (`linkStateFor`), so they can go on to ask to
 * join. `viewerId` gives that person's id, and is called only then; everyone
 * else gets the same `usedUp`.
 */
export const preview = async (
  token: string,
  opts: { viewerId?: () => Promise<string | null | undefined> } = {},
) => {
  const invite = await careGroupInviteModel.getByToken(token);
  if (isError(invite)) return invite;
  if (!invite) return null;
  let state = await currentState(invite);
  if (isError(state)) return state;
  if (state === "usedUp" && invite.kind === "link" && opts.viewerId) {
    const userId = await opts.viewerId();
    if (userId) {
      const theirs = await withTransaction((tx) => linkStateFor(invite, userId, tx));
      if (isError(theirs)) return theirs;
      state = theirs;
    }
  }
  // A closed invite says its kind (never its group): an expired link's page can't name an email invite's lifetime.
  if (state !== "usable")
    return { state, kind: invite.kind, invite: null, groupName: null, inviterName: null };
  // Its kind switched off (admin settings): say so, and nothing about the group.
  if (await kindRefusal(invite))
    return {
      state: "unavailable" as const,
      kind: invite.kind,
      invite: null,
      groupName: null,
      inviterName: null,
    };
  const groupName = await groupDisplayName(invite.groupId);
  if (isError(groupName)) return groupName;
  const inviterName = await nameOf(invite.consentAttestedBy ?? invite.createdBy);
  if (isError(inviterName)) return inviterName;
  return { state, kind: invite.kind, invite, groupName, inviterName };
};

/** What accepting an invite did: joined the group, or asked to (a link). */
export type AcceptResult =
  | { status: "joined"; groupId: string; role: GroupRoleName; queued: string[] }
  | {
      status: "requested";
      groupId: string;
      role: GroupRoleName;
      /** The waiting request; left out when asking again within the cooldown (no request is waiting). */
      requestId?: string;
      queued: string[];
    };

const joined = (groupId: string, role: GroupRoleName): AcceptResult => ({
  status: "joined",
  groupId,
  role,
  queued: [],
});

/**
 * Before a new join or join request: an account with a current acceptance
 * passes and writes nothing; without one, `legal` records it in this
 * transaction, and its absence is `legalRequired`.
 */
const ensureLegal = async (userId: string, legal: boolean | undefined, tx: Tx) => {
  const current = await legalAcceptanceService.hasCurrent(userId, tx);
  if (isError(current)) return current;
  if (current) return null;
  if (!legal) return newError({ code: "careGroupInviteService:legalRequired" });
  const recorded = await legalAcceptanceService.record(tx, { userId, source: "invite_accept" });
  return isError(recorded) ? recorded : null;
};

/**
 * Using a link: a member already is one; anyone else gets a pending join
 * request (one per person: asking again returns it), which an owner or admin
 * approves. Until then they see nothing of the group. Only a new request
 * asks for the legal acceptance.
 */
const askWithLink = async (
  invite: CareGroupInviteModel,
  userId: string,
  legal: boolean | undefined,
  tx: Tx,
  mail: JoinMailer | undefined,
): Promise<AcceptResult | AppError> => {
  const current = await careGroupMemberModel.getRole(invite.groupId, userId, { tx });
  if (isError(current)) return current;
  if (current) return joined(invite.groupId, current);
  // A request already waiting is still waiting, even once the link has closed.
  const waiting = await joinRequestService.requestWithLink({ invite, userId }, tx, mail, {
    existingOnly: true,
  });
  if (isError(waiting)) return waiting;
  if (waiting) return requested(invite, waiting.request);
  const state = await linkStateFor(invite, userId, tx);
  if (isError(state)) return state;
  const closed = await kindRefusal(invite);
  if (closed) return closed;
  if (state !== "usable") return newError({ code: "careGroupInviteService:unusable", meta: { state } });
  const refused = await ensureLegal(userId, legal, tx);
  if (refused) return refused;
  const asked = await joinRequestService.requestWithLink({ invite, userId }, tx, mail);
  if (isError(asked)) return asked;
  if (!asked) return newError({ code: "careGroupInviteService:notFound" });
  // Within the cooldown no request is waiting: "requested", with no id (B-1018).
  return { ...requested(invite, asked.request), queued: asked.queued };
};

/**
 * A link's state for `userId`'s join request. A link used up by sign-ups is
 * still usable for someone whose own sign-up through it took one of those
 * uses (`useLinkForSignUp`): their request counts nothing more.
 */
const linkStateFor = async (invite: CareGroupInviteModel, userId: string, tx: Tx) => {
  if (inviteState({ invite }) === "usedUp") {
    const user = await userModel.getWholeById(userId, system(tx));
    if (isError(user)) return user;
    if (user && (await hasSignUpUse(tx, invite.id, user.email))) {
      const may = await makerMayStill(invite, tx);
      if (isError(may)) return may;
      return may ? ("usable" as const) : ("revoked" as const);
    }
  }
  return currentState(invite, tx);
};

/** "requested", with the invite's group and role, and the request's id when one is waiting. */
const requested = (invite: CareGroupInviteModel, request: { id: string } | null): AcceptResult => ({
  status: "requested",
  groupId: invite.groupId,
  role: invite.role,
  ...(request ? { requestId: request.id } : {}),
  queued: [],
});

/**
 * Accept an invite as the signed-in user, who agreed to CONSENT_TEXT
 * (`consent`). For an email invite their email must be the invite's. In one
 * transaction, as the system: the membership with the invite's role, a
 * consent row, the email marked verified (accepting proves the address), and
 * the invite accepted. Accepting again returns the same result. For a link,
 * it asks to join instead (`askWithLink`), emailing owners and admins
 * through `joinMail`. The accounts and the group are held before the invite
 * (`lockForJoin`). An account without a current legal acceptance must
 * give `legal`, recorded in the same transaction (`legalRequired` otherwise).
 * A staff account can't join by a staff owner invite (`staffOwner`).
 */
export const accept = (
  ctx: ServiceContext,
  { token, consent, legal }: { token: string; consent: boolean; legal?: boolean },
  opts: { joinMail?: JoinMailer } = {},
) =>
  withTransaction(async (tx) => {
    const userId = ctx.authUser?.id;
    if (!userId || isSystemUser(ctx.authUser)) return newError({ code: "permissions:unauthenticated" });
    if (!consent) return newError({ code: "careGroupInviteService:noConsent" });

    // Read for whom to lock (an invite's group and maker don't change), then
    // locked and read again once they are. A link's ask writes nothing of its maker's.
    const found = await careGroupInviteModel.getByToken(token, { tx });
    if (isError(found)) return found;
    if (!found) return newError({ code: "careGroupInviteService:notFound" });
    const maker = found.kind === "link" ? null : found.consentAttestedBy;
    const held = await careGroupMemberModel.lockForJoin(
      { userIds: [userId, maker], groupId: found.groupId },
      tx,
    );
    if (isError(held)) return held;
    if (!held.includes(userId)) return newError({ code: "permissions:unauthenticated" });
    // The memberships before the invite, as the contact's next invite takes them (`forContact`).
    if (found.contactId && found.kind === "email") {
      const members = await careGroupMemberModel.lockGroupMembers(found.groupId, tx);
      if (isError(members)) return members;
    }

    const invite = await careGroupInviteModel.getByToken(token, { tx, lock: true });
    if (isError(invite)) return invite;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });
    if (invite.kind === "link") return askWithLink(invite, userId, legal, tx, opts.joinMail);

    const user = await userModel.getWholeById(userId, system(tx));
    if (isError(user)) return user;
    if (!user) return newError({ code: "permissions:unauthenticated" });
    if (!emailMatches(invite, user)) return newError({ code: "careGroupInviteService:wrongEmail" });

    const current = await careGroupMemberModel.getRole(invite.groupId, userId, { tx });
    if (isError(current)) return current;

    // Already accepted by this user: the same answer again.
    if (invite.status === "accepted" && invite.acceptedBy === userId) {
      return joined(invite.groupId, current ?? invite.role);
    }
    const state = await currentState(invite, tx);
    if (isError(state)) return state;
    if (state !== "usable") return newError({ code: "careGroupInviteService:unusable", meta: { state } });
    const closed = await kindRefusal(invite);
    if (closed) return closed;
    // Read from the account's row: it may have been made staff since the invite, or the session, began.
    if (!current && isStaffOwnerInvite(invite) && isStaff(user.roleNames))
      return newError({ code: "careGroupInviteService:staffOwner" });
    const refused = await ensureLegal(userId, legal, tx);
    if (refused) return refused;

    if (!current) {
      const member = await careGroupMemberService.create(system(tx), {
        groupId: invite.groupId,
        userId,
        role: invite.role,
        invitedBy: invite.consentAttestedBy,
      });
      if (isError(member)) return member;
    }
    // Made for a saved person: they're one now, a member before it too.
    if (invite.contactId) {
      const unlinked = await contactMemberService.linkJoined(tx, {
        groupId: invite.groupId,
        contactId: invite.contactId,
        userId,
      });
      if (unlinked) return unlinked;
    }

    const consented = await careGroupConsentModel.create({
      ...system(tx),
      data: {
        groupId: invite.groupId,
        userId,
        kind: "joiner",
        consentVersion: CONSENT_VERSION,
        inviteId: invite.id,
        ...careGroupConsentModel.attestationOf(invite),
      },
    });
    if (isError(consented)) return consented;

    if (!user.emailVerified) {
      const verified = await userModel.update({
        ...system(tx),
        filter: byId(userId),
        data: { emailVerified: true },
      });
      if (isError(verified)) return verified;
    }

    const accepted = await careGroupInviteModel.update({
      ...system(tx),
      filter: byId(invite.id),
      data: { status: "accepted", acceptedBy: userId, respondedAt: new Date().toISOString() },
    });
    if (isError(accepted)) return accepted;

    return joined(invite.groupId, current ?? invite.role);
  }, ctx);

/**
 * Decline an email invite. Anyone holding the link may, signed in or not
 * (the invited person may have no account), so the inviter sees it declined.
 */
export const decline = (token: string) =>
  withTransaction(async (tx) => {
    const invite = await careGroupInviteModel.getByToken(token, { tx, lock: true });
    if (isError(invite)) return invite;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });
    if (invite.kind !== "email") return newError({ code: "careGroupInviteService:wrongKind" });
    if (invite.status === "declined") return { groupId: invite.groupId };
    const state = inviteState({ invite });
    if (state !== "usable") return newError({ code: "careGroupInviteService:unusable", meta: { state } });
    const declined = await careGroupInviteModel.update({
      ...system(tx),
      filter: byId(invite.id),
      data: { status: "declined", respondedAt: new Date().toISOString() },
    });
    if (isError(declined)) return declined;
    return { groupId: invite.groupId };
  });

/**
 * Take back the decline of an email invite, so it waits again with its role
 * and expiry as they were. Anyone holding the link may, as with `decline`;
 * one already waiting answers the same. Refused as `unusable`, with the
 * state: accepted, withdrawn or run out; its maker may no longer make it; or
 * the group invited the address again since, even if that one was withdrawn
 * (an older role must not come back over a newer answer): both `revoked`.
 *
 * The locks are `accept`'s. They don't hold off a `createEmail` running now,
 * whose invite can't be read until it commits: the unique index on waiting
 * invites refuses this one then.
 */
export const undoDecline = (token: string) =>
  withTransaction(async (tx) => {
    const unusable = (state: InviteState) =>
      newError({ code: "careGroupInviteService:unusable", meta: { state } });

    // Read for whom to lock, then locked and read again, as `accept` does.
    const found = await careGroupInviteModel.getByToken(token, { tx });
    if (isError(found)) return found;
    if (!found) return newError({ code: "careGroupInviteService:notFound" });
    if (found.kind !== "email") return newError({ code: "careGroupInviteService:wrongKind" });
    const held = await careGroupMemberModel.lockForJoin(
      { userIds: [found.consentAttestedBy], groupId: found.groupId },
      tx,
    );
    if (isError(held)) return held;
    const invite = await careGroupInviteModel.getByToken(token, { tx, lock: true });
    if (isError(invite)) return invite;
    if (!invite) return newError({ code: "careGroupInviteService:notFound" });

    if (invite.status !== "declined") {
      const state = inviteState({ invite });
      return state === "usable" ? { groupId: invite.groupId } : unusable(state);
    }

    // What it would be if it were waiting.
    const { expiresAt, maxUses, useCount } = invite;
    const state = inviteState({ invite: { status: "pending", expiresAt, maxUses, useCount } });
    if (state !== "usable") return unusable(state);
    const may = await makerMayStill(invite, tx);
    if (isError(may)) return may;
    if (!may) return unusable("revoked");

    if (invite.email === null) return newError({ code: "careGroupInviteService:wrongKind" });
    const later = await careGroupInviteModel.get({
      ...system(tx),
      filter: {
        groupId: { type: "eq", value: invite.groupId },
        email: { type: "eq", value: invite.email },
        createdAt: { type: "gt", value: invite.createdAt },
      },
    });
    if (isError(later)) return later;
    if (later) return unusable("revoked");
    // Their saved contact was invited again since, by another address or a link.
    if (invite.contactId) {
      const again = await careGroupInviteModel.get({
        ...system(tx),
        filter: {
          groupId: { type: "eq", value: invite.groupId },
          contactId: { type: "eq", value: invite.contactId },
          createdAt: { type: "gt", value: invite.createdAt },
        },
      });
      if (isError(again)) return again;
      if (again) return unusable("revoked");
    }

    const undone = await careGroupInviteModel.update({
      ...system(tx),
      filter: byId(invite.id),
      data: { status: "pending", respondedAt: null },
    });
    if (isError(undone)) return isSecondWaiting(undone) ? unusable("revoked") : undone;
    return { groupId: invite.groupId };
  });

/**
 * For `signUpWithTicket`: the usable invite behind `token` (an email invite,
 * whose address the account must use, or a link), or why it can't create an
 * account. Unscoped (the token is the entitlement).
 */
export const ticketFor = async (token: string, tx?: Tx) => {
  const invite = await careGroupInviteModel.getByToken(token, { tx });
  if (isError(invite)) return invite;
  if (!invite) return newError({ code: "ticket:invalid" });
  const state = await currentState(invite, tx);
  if (isError(state)) return state;
  if (state !== "usable") return newError({ code: "ticket:invalid" });
  const closed = await kindRefusal(invite);
  if (closed) return closed;
  if (invite.kind === "email" && !invite.email) return newError({ code: "ticket:invalid" });
  return invite;
};

/**
 * A link's sign-up counts a use toward its `max_uses` (B-333), with the
 * link's row locked so two sign-ups can't both take its last use. An address
 * whose sign-up through this link already counted counts nothing more (a
 * second try, or its later join request: `joinRequestService` takes the
 * marker instead of counting). A link that's no longer usable, or not a
 * link, is `ticket:invalid`, as `ticketFor` says. Called for a new address
 * and one with an account alike, so the two answer the same.
 */
export const useLinkForSignUp = (token: string, email: string) =>
  withTransaction(async (tx) => {
    const invite = await careGroupInviteModel.getByToken(token, { tx, lock: true });
    if (isError(invite)) return invite;
    if (!invite || invite.kind !== "link") return newError({ code: "ticket:invalid" });
    if (await hasSignUpUse(tx, invite.id, email)) return { counted: false };
    const state = await currentState(invite, tx);
    if (isError(state)) return state;
    if (state !== "usable") return newError({ code: "ticket:invalid" });
    const used = await careGroupInviteModel.update({
      ...system(tx),
      filter: byId(invite.id),
      data: { useCount: invite.useCount + 1 },
    });
    if (isError(used)) return used;
    await markSignUpUse(tx, invite.id, email, invite.expiresAt);
    return { counted: true };
  });
