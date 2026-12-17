import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { AppInviteModel } from "../models";
import type { PublicRegisteredApp } from "./registeredAppService";
import type { ServiceContext } from "./types";

import { randomBytes } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, isUniqueRefusal, txOrDb, withTransaction } from "../db";
import {
  appInviteDaySchema,
  appInviteSchema,
  emailMatches,
  INVITE_TTL_DAYS,
  inviteEmailZ,
  inviteState,
  registeredAppSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { appInviteModel, userModel } from "../models";
import { isSystemUser } from "../permissions";
import { signupRefusal } from "./appSettingService";
import { demoLocked } from "./demoLock";
import { invalid } from "./invalid";
import * as registeredAppService from "./registeredAppService";

// Invites by email to make a Caretook account in an app's name (or to sign
// in to the app with one already made). The tables are the system's only:
// this service is the one way to them. `send`, `ticketFor` and `accept` don't
// ask who may send; the `…AsAdmin` functions are the app admins' way in, and
// answer anyone who isn't one of the app's admins as they answer an unknown app.

/** The most invite emails one app may send in a UTC day, resends included. */
export const APP_INVITES_PER_DAY = 100;

/** How many invites an admin's list shows at most per page. */
export const APP_INVITE_PAGE_SIZE = 50;

const QUERY = "appInviteService:query" as const;

const system = (tx?: Tx) => ({ authUser: SYSTEM_USER, tx });
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const notFound = () => newError({ code: "appInviteService:notFound" });
const unknownApp = () => newError({ code: "registeredAppService:notFound" });

/** What an invite email says: the new token, the app and who sent it. */
export type AppInviteEmail = {
  invite: AppInviteModel;
  /** The raw token, for the link. Never stored. */
  token: string;
  app: PublicRegisteredApp;
  senderName: string | null;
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
  const queued = await mail({ invite, token, app, senderName }, tx);
  if (isError(queued)) return queued;
  return queued.id;
};

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/**
 * Invite `email` to the app, and queue its email through `mail`. Asks nothing
 * of who may send (the caller has): `sentBy` is any account, or null. Refused
 * while `signup.appInvites` is off, for a turned-off app, while an unexpired
 * invite to the address waits (`alreadyInvited`; an expired one is replaced)
 * and past the app's daily limit. All in `tx` (a savepoint), so a refused
 * send leaves nothing, its count neither. Returns the invite, its raw token
 * (for the link; it isn't stored and can't be read back) and the outbox id.
 */
export const send = async (
  tx: Tx,
  data: { appId: string; email: string; sentBy: string | null },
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
        },
      });
      // Another send to the address committed after the read above.
      if (isError(invite))
        return isUniqueRefusal(invite, ["app_invite_pending_unique"])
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
 * Send a waiting invite again with a new link: the old link stops working,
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

/** An app admin withdraws one of the app's waiting invites: its link stops working at once. */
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
 * An app admin: the app's invites, whichever admin sent them, newest first,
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
          .where(eq(invite.appId, found.app.id))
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
// The invitee: holding the token is what entitles them to these.
// ---------------------------------------------------------------------------

/**
 * The invite's state: `unavailable` while the switch is off or the app is
 * turned off (or gone), else its own.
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
  return { state, app };
};

/**
 * Public: what a token's holder may know. Null for a token that matches
 * nothing. A usable invite gives its address, its sender's name and the
 * app's public view; any other state names nobody.
 */
export const preview = async (token: string) => {
  const invite = await appInviteModel.getByToken(token);
  if (isError(invite)) return invite;
  if (!invite) return null;
  const current = await currentState(invite);
  if (isError(current)) return current;
  if (!current.app) return { state: current.state, email: null, senderName: null, app: null };
  const senderName = await nameOf(invite.sentBy);
  if (isError(senderName)) return senderName;
  return { state: current.state, email: invite.email, senderName, app: current.app };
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
 * The one way to accept: the invite's row locked, then checked usable and
 * that `userId`'s address is the invite's (`emailMatches`), then marked
 * accepted by them. Accepting again by the same account answers the same and
 * changes nothing; anyone else is refused.
 */
export const accept = (tx: Tx, { token, userId }: { token: string; userId: string }) =>
  withTransaction(
    async (tx) => {
      const invite = await appInviteModel.getByToken(token, { tx, lock: true });
      if (isError(invite)) return invite;
      if (!invite) return notFound();
      const user = await userModel.getWholeById(userId, system(tx));
      if (isError(user)) return user;
      if (!user) return newError({ code: "permissions:unauthenticated" });
      if (!emailMatches(invite, user)) return newError({ code: "appInviteService:wrongEmail" });

      const done = { inviteId: invite.id, appId: invite.appId };
      if (invite.status === "accepted" && invite.acceptedBy === userId) return done;
      const current = await currentState(invite, tx);
      if (isError(current)) return current;
      if (current.state !== "usable")
        return newError({ code: "appInviteService:unusable", meta: { state: current.state } });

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
