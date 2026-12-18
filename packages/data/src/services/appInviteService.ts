import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { AppInviteModel } from "../models";
import type { PublicRegisteredApp } from "./registeredAppService";
import type { ServiceContext } from "./types";

import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { isManagerRole, SYSTEM_USER } from "../constants";
import { dbMayFail, isUniqueRefusal, txOrDb, withTransaction } from "../db";
import {
  appInviteDaySchema,
  appInviteSchema,
  appRoleZSchema,
  careGroupMemberSchema,
  CONSENT_VERSION,
  emailKey,
  emailMatches,
  INVITE_TTL_DAYS,
  inviteEmailZ,
  inviteState,
  registeredAppGroupSchema,
  registeredAppMemberSchema,
  registeredAppSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { appInviteModel, careGroupConsentModel, careGroupMemberModel, userModel } from "../models";
import { isSystemUser } from "../permissions";
import { roleIn } from "./appGroupService";
import { signupRefusal } from "./appSettingService";
import * as careGroupMemberService from "./careGroupMemberService";
import { demoLocked } from "./demoLock";
import { groupDisplayName } from "./groupNames";
import { invalid } from "./invalid";
import * as registeredAppService from "./registeredAppService";

// Invites by email to make a Caretook account in an app's name (or to sign
// in to the app with one already made). The tables are the system's only:
// this service is the one way to them. `send`, `ticketFor` and `accept` don't
// ask who may send; the `…AsAdmin` functions are the app admins' way in, and
// answer anyone who isn't one of the app's admins as they answer an unknown app,
// and reach only invites to the app itself (no group).
//
// An invite to a care group (`sendToGroup`) comes from one of its owners or
// admins in an app that is on for it, and gives a role there on accepting:
// `admin` a membership of the group in Caretook (with the joiner's consent),
// any other the app's own role. It works only while the app stays on for the
// group and its sender stays an owner or admin there.

/** The most invite emails one app may send in a UTC day, resends included. */
export const APP_INVITES_PER_DAY = 100;

/** How many invites an admin's list shows at most per page. */
export const APP_INVITE_PAGE_SIZE = 50;

const QUERY = "appInviteService:query" as const;

const system = (tx?: Tx) => ({ authUser: SYSTEM_USER, tx });
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const notFound = () => newError({ code: "appInviteService:notFound" });
const unknownApp = () => newError({ code: "registeredAppService:notFound" });
const groupNotFound = () => newError({ code: "appGroupService:notFound" });
const noGroup = { groupId: { type: "isNull" as const } };

/**
 * The role a group invite gives: `admin` (a membership in Caretook) or the
 * app's own word. Never `owner`, so `isManagerRole` tells an `admin` one.
 */
const groupInviteRoleZ = z.union([z.literal("admin"), appRoleZSchema]);

/** What makes an invite one to a care group: the group, the role, and an `admin` one's attestation. */
type GroupPart = {
  groupId: string;
  role: string;
  attestedAt: string | null;
  attestedVersion: string | null;
};

/** What an invite email says: the new token, the app and who sent it. */
export type AppInviteEmail = {
  invite: AppInviteModel;
  /** The raw token, for the link. Never stored. */
  token: string;
  app: PublicRegisteredApp;
  senderName: string | null;
  /** To a care group: its name as its members see it; else null. */
  groupName: string | null;
};

/**
 * Queues an invite's email in the invite's transaction, so the two commit or
 * roll back together. Returns the outbox row's id, to deliver after commit.
 */
export type AppInviteMailer = (email: AppInviteEmail, tx: Tx) => Promise<{ id: string } | AppError>;

const newToken = () => randomBytes(32).toString("base64url");
const expiryFromNow = () => new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

/** A user's display name, or null. Unscoped: only for names shown to someone entitled to them. */
const nameOf = async (userId: string | null, tx?: Tx) => {
  if (!userId) return null;
  const user = await userModel.getById(userId, system(tx));
  if (isError(user)) return user;
  return user?.name?.trim() || null;
};

/** The app with id `appId` as an invite shows it (no secret, no admins, no logo bytes), or null. */
const appById = async (appId: string, tx?: Tx) => {
  const app = registeredAppSchema;
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({
          id: app.id,
          slug: app.slug,
          name: app.name,
          homeUrl: app.homeUrl,
          hasLogo: sql<boolean>`${app.logo} IS NOT NULL`,
          termsUrl: app.termsUrl,
          privacyUrl: app.privacyUrl,
          termsVersion: app.termsVersion,
          disabledAt: app.disabledAt,
        })
        .from(app)
        .where(eq(app.id, appId))
        .limit(1),
    QUERY,
  );
  if (isError(rows)) return rows;
  const row = rows[0];
  if (!row) return null;
  const { disabledAt, ...rest } = row;
  return { ...rest, enabled: disabledAt === null } satisfies PublicRegisteredApp;
};

/** The app, if it's on; `registeredAppService:disabled` when off, `notFound` when gone. */
const enabledApp = async (appId: string, tx?: Tx) => {
  const app = await appById(appId, tx);
  if (isError(app)) return app;
  if (!app) return unknownApp();
  return app.enabled ? app : newError({ code: "registeredAppService:disabled" });
};

/**
 * Count one invite email toward the app's limit for today (UTC): one atomic
 * upsert, so two sends at once can't both take the last one, and in the
 * caller's transaction, so a send that fails counts nothing.
 */
const countToday = async (appId: string, tx: Tx) => {
  const day = appInviteDaySchema;
  const rows = await dbMayFail(
    () =>
      tx
        .insert(day)
        .values({ appId, day: sql`(now() AT TIME ZONE 'UTC')::date`, count: 1 })
        .onConflictDoUpdate({
          target: [day.appId, day.day],
          set: { count: sql`${day.count} + 1`, updatedAt: sql`now()` },
          setWhere: sql`${day.count} < ${APP_INVITES_PER_DAY}`,
        })
        .returning({ count: day.count }),
    QUERY,
  );
  if (isError(rows)) return rows;
  return rows.length ? null : newError({ code: "appInviteService:dailyLimit" });
};

/** What sending and resending check after the switch: the app, then today's count. */
const mayMail = async (appId: string, tx: Tx) => {
  const app = await enabledApp(appId, tx);
  if (isError(app)) return app;
  const counted = await countToday(appId, tx);
  return counted ?? app;
};

const mailInvite = async (
  invite: AppInviteModel,
  token: string,
  app: PublicRegisteredApp,
  tx: Tx,
  mail: AppInviteMailer | undefined,
) => {
  if (!mail) return null;
  const senderName = await nameOf(invite.sentBy, tx);
  if (isError(senderName)) return senderName;
  const groupName = invite.groupId ? await groupDisplayName(invite.groupId, tx) : null;
  if (isError(groupName)) return groupName;
  const queued = await mail({ invite, token, app, senderName, groupName }, tx);
  if (isError(queued)) return queued;
  return queued.id;
};

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/**
 * Invite `email` to the app (with `group`, to that care group in it), and
 * queue its email through `mail`. Asks nothing of who may send (the caller
 * has): `sentBy` is any account, or null. Refused while `signup.appInvites`
 * is off, for a turned-off app, while an unexpired invite to the address
 * waits, to the app alone or to the same group (`alreadyInvited`; an expired
 * one is replaced)
 * and past the app's daily limit. All in `tx` (a savepoint), so a refused
 * send leaves nothing, its count neither. Returns the invite, its raw token
 * (for the link; it isn't stored and can't be read back) and the outbox id.
 */
export const send = async (
  tx: Tx,
  data: { appId: string; email: string; sentBy: string | null; group?: GroupPart },
  opts: { mail?: AppInviteMailer } = {},
) => {
  const locked = demoLocked();
  if (locked) return locked;
  // The switch first: off, a send answers so even to an address already waiting.
  const closed = await signupRefusal("appInvites");
  if (closed) return closed;
  const parsed = inviteEmailZ.safeParse(data.email.trim());
  if (!parsed.success) return invalid("appInviteService:invalid", parsed.error);
  const email = userModel.normalizeEmail(parsed.data);
  return withTransaction(
    async (tx) => {
      const waiting = await appInviteModel.get({
        ...system(tx),
        filter: {
          appId: { type: "eq", value: data.appId },
          email: { type: "eq", value: email },
          status: { type: "eq", value: "pending" },
          groupId: data.group ? { type: "eq", value: data.group.groupId } : { type: "isNull" },
        },
      });
      if (isError(waiting)) return waiting;
      if (waiting && !waiting.isExpired) return newError({ code: "appInviteService:alreadyInvited" });

      const app = await mayMail(data.appId, tx);
      if (isError(app)) return app;

      // An expired invite to the same address is replaced, as a resend would.
      if (waiting) {
        const revoked = await appInviteModel.update({
          ...system(tx),
          filter: byId(waiting.id),
          data: { status: "revoked", respondedAt: new Date().toISOString() },
        });
        if (isError(revoked)) return revoked;
      }

      const token = newToken();
      const invite = await appInviteModel.create({
        ...system(tx),
        data: {
          appId: data.appId,
          email,
          tokenHash: appInviteModel.hashInviteToken(token),
          expiresAt: expiryFromNow(),
          sentBy: data.sentBy,
          ...data.group,
        },
      });
      // Another send to the address committed after the read above.
      if (isError(invite))
        return isUniqueRefusal(invite, ["app_invite_pending_unique", "app_invite_group_pending_unique"])
          ? newError({ code: "appInviteService:alreadyInvited" })
          : invite;
      if (!invite) return notFound();

      const queued = await mailInvite(invite, token, app, tx, opts.mail);
      if (isError(queued)) return queued;
      return { invite, token, queued };
    },
    { tx },
  );
};

/**
 * Send a waiting invite to the app itself (no group) again with a new link: the old link stops working,
 * the 7 days start again, `sentBy` becomes the one resending, and it counts
 * toward the daily limit.
 */
const resend = async (
  tx: Tx,
  data: { appId: string; inviteId: string; sentBy: string | null },
  opts: { mail?: AppInviteMailer } = {},
) => {
  const locked = demoLocked();
  if (locked) return locked;
  const closed = await signupRefusal("appInvites");
  if (closed) return closed;
  return withTransaction(
    async (tx) => {
      const current = await appInviteModel.get({
        ...system(tx),
        filter: {
          ...byId(data.inviteId),
          appId: { type: "eq", value: data.appId },
          status: { type: "eq", value: "pending" },
          ...noGroup,
        },
      });
      if (isError(current)) return current;
      if (!current) return notFound();
      const app = await mayMail(data.appId, tx);
      if (isError(app)) return app;

      const token = newToken();
      const updated = await appInviteModel.update({
        ...system(tx),
        // Still waiting once its row is ours: an accept or a cancel may have come first.
        filter: { ...byId(current.id), status: { type: "eq", value: "pending" } },
        data: {
          tokenHash: appInviteModel.hashInviteToken(token),
          expiresAt: expiryFromNow(),
          sentBy: data.sentBy,
        },
      });
      if (isError(updated)) return updated.code === "baseModel:update:nothingUpdated" ? notFound() : updated;
      const [invite] = updated;
      if (!invite) return notFound();

      const queued = await mailInvite(invite, token, app, tx, opts.mail);
      if (isError(queued)) return queued;
      return { invite, token, queued };
    },
    { tx },
  );
};

// ---------------------------------------------------------------------------
// The app's admins
// ---------------------------------------------------------------------------

/**
 * The app at `slug` and the actor's id, when the actor is one of its admins;
 * else the answer an unknown app gets.
 */
const adminsApp = async (ctx: ServiceContext, slug: string, tx: Tx) => {
  const userId = ctx.authUser?.id;
  if (!userId || isSystemUser(ctx.authUser)) return newError({ code: "permissions:unauthenticated" });
  const app = await registeredAppService.publicBySlug(slug, tx);
  if (isError(app)) return app;
  if (!app) return unknownApp();
  const admin = await registeredAppService.isAdmin(app.id, userId, tx);
  if (isError(admin)) return admin;
  return admin ? { app, userId } : unknownApp();
};

/** An app admin invites `email` to the app at `slug` (see `send`). */
export const sendAsAdmin = (
  ctx: ServiceContext,
  data: { slug: string; email: string },
  opts: { mail?: AppInviteMailer } = {},
) =>
  withTransaction(async (tx) => {
    const found = await adminsApp(ctx, data.slug, tx);
    if (isError(found)) return found;
    return send(tx, { appId: found.app.id, email: data.email, sentBy: found.userId }, opts);
  }, ctx);

/** An app admin sends one of the app's waiting invites again, with a new link. */
export const resendAsAdmin = (
  ctx: ServiceContext,
  data: { slug: string; inviteId: string },
  opts: { mail?: AppInviteMailer } = {},
) =>
  withTransaction(async (tx) => {
    const found = await adminsApp(ctx, data.slug, tx);
    if (isError(found)) return found;
    return resend(tx, { appId: found.app.id, inviteId: data.inviteId, sentBy: found.userId }, opts);
  }, ctx);

/** An app admin withdraws one of the app's waiting invites (no group): its link stops working at once. */
export const cancelAsAdmin = (ctx: ServiceContext, data: { slug: string; inviteId: string }) =>
  withTransaction(async (tx) => {
    const found = await adminsApp(ctx, data.slug, tx);
    if (isError(found)) return found;
    const updated = await appInviteModel.update({
      ...system(tx),
      filter: {
        ...byId(data.inviteId),
        appId: { type: "eq", value: found.app.id },
        status: { type: "eq", value: "pending" },
        ...noGroup,
      },
      data: { status: "revoked", respondedAt: new Date().toISOString() },
    });
    if (isError(updated)) return updated.code === "baseModel:update:nothingUpdated" ? notFound() : updated;
    return updated[0] ?? notFound();
  }, ctx);

/** One invite as the app's admins see it. */
export type AppInviteListItem = {
  id: string;
  email: string;
  state: ReturnType<typeof inviteState>;
  expiresAt: string;
  createdAt: string;
  respondedAt: string | null;
  senderName: string | null;
};

/**
 * An app admin: the app's invites (none to a group), whichever admin sent them, newest first,
 * `APP_INVITE_PAGE_SIZE` a page, each with its state and its sender's name.
 */
export const listForAdmin = (ctx: ServiceContext, data: { slug: string; page?: number }) =>
  withTransaction(async (tx) => {
    const found = await adminsApp(ctx, data.slug, tx);
    if (isError(found)) return found;
    const page = Math.max(1, Math.floor(data.page ?? 1));
    const invite = appInviteSchema;
    const rows = await dbMayFail(
      () =>
        txOrDb(tx)
          .select({
            id: invite.id,
            email: invite.email,
            status: invite.status,
            expiresAt: invite.expiresAt,
            createdAt: invite.createdAt,
            respondedAt: invite.respondedAt,
            senderName: userSchema.name,
          })
          .from(invite)
          .leftJoin(userSchema, eq(userSchema.id, invite.sentBy))
          .where(and(eq(invite.appId, found.app.id), isNull(invite.groupId)))
          .orderBy(desc(invite.createdAt), desc(invite.id))
          .limit(APP_INVITE_PAGE_SIZE + 1)
          .offset((page - 1) * APP_INVITE_PAGE_SIZE),
      QUERY,
    );
    if (isError(rows)) return rows;
    const invites: AppInviteListItem[] = rows
      .slice(0, APP_INVITE_PAGE_SIZE)
      .map(({ status, senderName, ...row }) => ({
        ...row,
        state: inviteState({ invite: { status, expiresAt: row.expiresAt } }),
        senderName: senderName?.trim() || null,
      }));
    return { invites, hasMore: rows.length > APP_INVITE_PAGE_SIZE };
  }, ctx);

// ---------------------------------------------------------------------------
// A care group's owners and admins, from an app
// ---------------------------------------------------------------------------

/** The acting person's id; null for no one and the system (it has no role in an app). */
const personOf = (ctx: ServiceContext) =>
  ctx.authUser && !isSystemUser(ctx.authUser) ? ctx.authUser.id : null;

/**
 * In `tx`: `userId` is an owner or admin of `groupId` in app `appId`, with
 * their account, the group and their membership held (in a join's order, then
 * the membership `FOR SHARE`), so no change of their role passes before the
 * transaction ends. Else `appGroupService:notFound` (out of their reach) or
 * `managersOnly`. Null when they are.
 */
const managerRefusal = async (
  tx: Tx,
  { appId, groupId }: { appId: string; groupId: string },
  userId: string,
) => {
  const held = await careGroupMemberModel.lockForJoin({ userIds: [userId], groupId }, tx);
  if (isError(held)) return held;
  const membership = await dbMayFail(
    () =>
      tx
        .select({ id: careGroupMemberSchema.id })
        .from(careGroupMemberSchema)
        .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, userId)))
        .for("share"),
    QUERY,
  );
  if (isError(membership)) return membership;
  const reach = await roleIn(appId, groupId, userId, tx);
  if (isError(reach)) return reach;
  if (!reach) return groupNotFound();
  return isManagerRole(reach.caretookRole) ? null : newError({ code: "appGroupService:managersOnly" });
};

/**
 * Whether the account behind `email` (any address of its inbox) has `role`
 * or a higher one in the app for the group already (`hasRole`), or, for
 * `admin`, is in the group in Caretook (`inCaretook`: changed there). Null
 * when it may be invited, or there's no such account.
 */
const inviteeRefusal = async (
  tx: Tx,
  { appId, groupId, email, role }: { appId: string; groupId: string; email: string; role: string },
) => {
  const account = await userModel.getWhole({
    ...system(tx),
    filter: { emailKey: { type: "eq", value: emailKey(email) } },
  });
  if (isError(account)) return account;
  if (!account) return null;
  const caretookRole = await careGroupMemberModel.getRole(groupId, account.id, { tx });
  if (isError(caretookRole)) return caretookRole;
  if (isManagerRole(caretookRole)) return newError({ code: "appInviteService:hasRole" });
  if (isManagerRole(role)) return caretookRole ? newError({ code: "appInviteService:inCaretook" }) : null;
  const appRoles = await dbMayFail(
    () =>
      tx
        .select({ role: registeredAppMemberSchema.role })
        .from(registeredAppMemberSchema)
        .where(
          and(
            eq(registeredAppMemberSchema.appId, appId),
            eq(registeredAppMemberSchema.groupId, groupId),
            eq(registeredAppMemberSchema.userId, account.id),
          ),
        ),
    QUERY,
  );
  if (isError(appRoles)) return appRoles;
  return appRoles[0]?.role === role ? newError({ code: "appInviteService:hasRole" }) : null;
};

/**
 * From app `appId`, one of `groupId`'s owners or admins invites `email` to
 * it with `role`: `admin` (a membership in Caretook; the sender confirms the
 * recipient agreed to share, `attested`) or a role of the app's own. The
 * group out of the sender's reach is `appGroupService:notFound`, another
 * role in it `managersOnly`. Refused when the address's account has the role
 * or a higher one there (`hasRole`) or, for `admin`, is in the group in
 * Caretook (`inCaretook`). Then as `send` does, the sender's membership held
 * till it ends.
 */
export const sendToGroup = async (
  ctx: ServiceContext,
  data: { appId: string; groupId: string; email: string; role: unknown; attested?: boolean },
  opts: { mail?: AppInviteMailer } = {},
) => {
  const senderId = personOf(ctx);
  if (!senderId) return groupNotFound();
  const role = groupInviteRoleZ.safeParse(data.role);
  if (!role.success) return invalid("appInviteService:invalid", role.error);
  const parsed = inviteEmailZ.safeParse(data.email.trim());
  if (!parsed.success) return invalid("appInviteService:invalid", parsed.error);
  const email = userModel.normalizeEmail(parsed.data);
  const { appId, groupId } = data;
  return withTransaction(async (tx) => {
    const refused = await managerRefusal(tx, { appId, groupId }, senderId);
    if (refused) return refused;
    const admin = isManagerRole(role.data);
    if (admin && !data.attested) return newError({ code: "appInviteService:notAttested" });
    const taken = await inviteeRefusal(tx, { appId, groupId, email, role: role.data });
    if (taken) return taken;
    const group: GroupPart = {
      groupId,
      role: role.data,
      attestedAt: admin ? new Date().toISOString() : null,
      attestedVersion: admin ? CONSENT_VERSION : null,
    };
    return send(tx, { appId, email, sentBy: senderId, group }, opts);
  }, ctx);
};

/**
 * From app `appId`, one of `groupId`'s owners or admins withdraws a waiting
 * invite of that app and group (an expired one too), whoever sent it: its
 * link stops working at once. Any other invite is `notFound`; the group out
 * of their reach `appGroupService:notFound`. The switch doesn't apply.
 */
export const cancelInGroup = (
  ctx: ServiceContext,
  data: { appId: string; groupId: string; inviteId: string },
) => {
  const userId = personOf(ctx);
  if (!userId) return Promise.resolve(groupNotFound());
  return withTransaction(async (tx) => {
    const refused = await managerRefusal(tx, data, userId);
    if (refused) return refused;
    const updated = await appInviteModel.update({
      ...system(tx),
      filter: {
        ...byId(data.inviteId),
        appId: { type: "eq", value: data.appId },
        groupId: { type: "eq", value: data.groupId },
        status: { type: "eq", value: "pending" },
      },
      data: { status: "revoked", respondedAt: new Date().toISOString() },
    });
    if (isError(updated)) return updated.code === "baseModel:update:nothingUpdated" ? notFound() : updated;
    return updated[0] ?? notFound();
  }, ctx);
};

// ---------------------------------------------------------------------------
// The invitee: holding the token is what entitles them to these.
// ---------------------------------------------------------------------------

/**
 * A group invite's own conditions: the app still on for the group
 * (`unavailable` when not) and its sender still an owner or admin there
 * (`revoked` when not). `usable` for an invite to the app alone.
 */
const groupState = async (invite: AppInviteModel, tx?: Tx) => {
  const { groupId } = invite;
  if (!groupId) return "usable" as const;
  const on = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ id: registeredAppGroupSchema.id })
        .from(registeredAppGroupSchema)
        .where(
          and(
            eq(registeredAppGroupSchema.appId, invite.appId),
            eq(registeredAppGroupSchema.groupId, groupId),
            isNull(registeredAppGroupSchema.turnedOffAt),
          ),
        ),
    QUERY,
  );
  if (isError(on)) return on;
  if (!on.length) return "unavailable" as const;
  if (!invite.sentBy) return "revoked" as const;
  const role = await careGroupMemberModel.getRole(groupId, invite.sentBy, { tx });
  if (isError(role)) return role;
  return isManagerRole(role) ? ("usable" as const) : ("revoked" as const);
};

/**
 * The invite's state: `unavailable` while the switch is off or the app is
 * turned off (or gone), or turned off for the invite's group; `revoked` once
 * a group invite's sender is no longer an owner or admin there; else its own.
 */
const currentState = async (invite: AppInviteModel, tx?: Tx) => {
  const state = inviteState({ invite });
  if (state !== "usable") return { state, app: null };
  if (await signupRefusal("appInvites")) return { state: "unavailable" as const, app: null };
  const app = await enabledApp(invite.appId, tx);
  if (isError(app)) {
    const gone = app.code === "registeredAppService:disabled" || app.code === "registeredAppService:notFound";
    return gone ? { state: "unavailable" as const, app: null } : app;
  }
  const inGroup = await groupState(invite, tx);
  if (isError(inGroup)) return inGroup;
  if (inGroup !== "usable") return { state: inGroup, app: null };
  return { state, app };
};

/**
 * Public: what a token's holder may know. Null for a token that matches
 * nothing. A usable invite gives its address, its sender's name, the app's
 * public view and, to a group, the group's name as its members see it and
 * the role; any other state names nobody.
 */
export const preview = async (token: string) => {
  const invite = await appInviteModel.getByToken(token);
  if (isError(invite)) return invite;
  if (!invite) return null;
  const current = await currentState(invite);
  if (isError(current)) return current;
  if (!current.app) return { state: current.state, email: null, senderName: null, app: null, group: null };
  const senderName = await nameOf(invite.sentBy);
  if (isError(senderName)) return senderName;
  let group: { name: string; role: string } | null = null;
  if (invite.groupId && invite.role) {
    const name = await groupDisplayName(invite.groupId);
    if (isError(name)) return name;
    group = { name, role: invite.role };
  }
  return { state: current.state, email: invite.email, senderName, app: current.app, group };
};

/**
 * For a sign-up: the usable invite behind `token` (the account must use its
 * address), or `ticket:invalid`. Unscoped: the token is the entitlement.
 */
export const ticketFor = async (token: string, tx?: Tx) => {
  const invite = await appInviteModel.getByToken(token, { tx });
  if (isError(invite)) return invite;
  if (!invite) return newError({ code: "ticket:invalid" });
  const current = await currentState(invite, tx);
  if (isError(current)) return current;
  if (current.state !== "usable") return newError({ code: "ticket:invalid" });
  return invite;
};

/**
 * Hold the app's row for the group `FOR SHARE`, so turning the app off for
 * it waits until the accepting transaction ends.
 */
const holdAppGroup = (tx: Tx, { appId, groupId }: { appId: string; groupId: string }) =>
  dbMayFail(
    () =>
      tx
        .select({ id: registeredAppGroupSchema.id })
        .from(registeredAppGroupSchema)
        .where(and(eq(registeredAppGroupSchema.appId, appId), eq(registeredAppGroupSchema.groupId, groupId)))
        .for("share"),
    QUERY,
  );

/**
 * Give `userId` what a group invite gives, in `tx`: for `admin` a membership
 * (unless they're an owner or admin there already) and a consent row with the
 * sender's attestation, as Caretook's own accept writes (no Caretook invite
 * behind it); someone in the group at a lower role is refused
 * (`alreadyInGroup`: their role is changed in Caretook), as `sendToGroup`
 * refuses at send time. For an app role, that role in the app (an owner's or
 * admin's membership wins, so they get none).
 */
const joinGroup = async (
  tx: Tx,
  invite: AppInviteModel & { groupId: string; role: string },
  userId: string,
) => {
  const current = await careGroupMemberModel.getRole(invite.groupId, userId, { tx });
  if (isError(current)) return current;
  if (isManagerRole(invite.role)) {
    if (current && !isManagerRole(current)) return newError({ code: "appInviteService:alreadyInGroup" });
    if (!current) {
      const member = await careGroupMemberService.create(system(tx), {
        groupId: invite.groupId,
        userId,
        role: "admin",
        invitedBy: invite.sentBy,
      });
      if (isError(member)) return member;
    }
    const consented = await careGroupConsentModel.create({
      ...system(tx),
      data: {
        groupId: invite.groupId,
        userId,
        kind: "joiner",
        consentVersion: CONSENT_VERSION,
        inviteId: null,
        consentAttestedBy: invite.sentBy,
        consentAttestedAt: invite.attestedAt,
        consentAttestedVersion: invite.attestedVersion,
      },
    });
    return isError(consented) ? consented : null;
  }
  if (isManagerRole(current)) return null;
  const given = await dbMayFail(
    () =>
      tx
        .insert(registeredAppMemberSchema)
        .values({
          appId: invite.appId,
          groupId: invite.groupId,
          userId,
          role: invite.role,
          givenBy: invite.sentBy,
          createdBy: userId,
          updatedBy: userId,
        })
        .onConflictDoUpdate({
          target: [
            registeredAppMemberSchema.appId,
            registeredAppMemberSchema.groupId,
            registeredAppMemberSchema.userId,
          ],
          set: { role: invite.role, givenBy: invite.sentBy, updatedBy: userId, updatedAt: sql`now()` },
        }),
    QUERY,
  );
  return isError(given) ? given : null;
};

/**
 * The one way to accept: the invite's row locked, then checked usable and
 * that `userId`'s address is the invite's (`emailMatches`), then marked
 * accepted by them. Accepting again by the same account answers the same and
 * changes nothing; anyone else is refused.
 *
 * To a group: the accounts (the joiner's, then the sender's) and the group
 * are held first (`lockForJoin`), then the sender's membership (`holdRole`),
 * then the invite, then the app's row for the group; the person is added in
 * the same transaction (`joinGroup`). An `admin` invite needs the joiner's
 * `consent` to what a group shares (`noConsent` without it), and is refused
 * to someone already in the group in Caretook below admin (`alreadyInGroup`).
 */
export const accept = (
  tx: Tx,
  { token, userId, consent = false }: { token: string; userId: string; consent?: boolean },
) =>
  withTransaction(
    async (tx) => {
      // Read for whom to lock (an invite's group doesn't change), then locked
      // and read again once they are, as Caretook's own accept does.
      const found = await appInviteModel.getByToken(token, { tx });
      if (isError(found)) return found;
      if (!found) return notFound();
      if (found.groupId) {
        const held = await careGroupMemberModel.lockForJoin(
          { userIds: [userId, found.sentBy], groupId: found.groupId },
          tx,
        );
        if (isError(held)) return held;
        if (!held.includes(userId)) return newError({ code: "permissions:unauthenticated" });
        // The sender's role, held until this ends: lowered or removed at the
        // same moment, they can't still grant what the invite gives.
        if (found.sentBy) {
          const role = await careGroupMemberModel.holdRole(found.groupId, found.sentBy, tx);
          if (isError(role)) return role;
        }
      }
      const invite = await appInviteModel.getByToken(token, { tx, lock: true });
      if (isError(invite)) return invite;
      if (!invite) return notFound();
      const user = await userModel.getWholeById(userId, system(tx));
      if (isError(user)) return user;
      if (!user) return newError({ code: "permissions:unauthenticated" });
      if (!emailMatches(invite, user)) return newError({ code: "appInviteService:wrongEmail" });

      const done = { inviteId: invite.id, appId: invite.appId, groupId: invite.groupId, role: invite.role };
      if (invite.status === "accepted" && invite.acceptedBy === userId) return done;
      if (invite.groupId) {
        const appGroupHeld = await holdAppGroup(tx, { appId: invite.appId, groupId: invite.groupId });
        if (isError(appGroupHeld)) return appGroupHeld;
      }
      const current = await currentState(invite, tx);
      if (isError(current)) return current;
      if (current.state !== "usable")
        return newError({ code: "appInviteService:unusable", meta: { state: current.state } });

      if (invite.groupId && invite.role) {
        if (isManagerRole(invite.role) && !consent) return newError({ code: "appInviteService:noConsent" });
        const joined = await joinGroup(tx, { ...invite, groupId: invite.groupId, role: invite.role }, userId);
        if (joined) return joined;
      }

      const accepted = await appInviteModel.update({
        ...system(tx),
        filter: byId(invite.id),
        data: { status: "accepted", acceptedBy: userId, respondedAt: new Date().toISOString() },
      });
      if (isError(accepted)) return accepted;
      return done;
    },
    { tx },
  );
