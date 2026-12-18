import type { Tx } from "../db";
import type { AppLogoType, AuditAction, AuditChanges } from "../db/schema";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  APP_LOGO_MAX_BYTES,
  APP_LOGO_TYPES,
  appSlugZSchema,
  auditChanges,
  oauthClientSchema,
  oauthConsentSchema,
  registeredAppAcceptanceSchema as acceptance,
  registeredAppAdminSchema as appAdmin,
  registeredAppAdminsZSchema,
  registeredAppCreateZSchema,
  registeredAppLogoZSchema,
  registeredAppSchema as app,
  registeredAppUpdateZSchema,
  staffReasonZSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import * as adminAuditService from "./adminAuditService";
import { invalid } from "./invalid";
import { auditActorId, staffRefusal } from "./staffAccess";

// Apps that sign people in with their Caretook account (OpenID Connect): the
// app record, its admins and the terms people accepted for it. Not a model
// service: the tables are the system's only, so the queries are direct and
// name their columns. Staff calls check their capability first (`apps.read`,
// `apps.manage`) and record one audit entry with a reason per change, in the
// change's transaction. Apps get identity only: nothing here reaches a care
// group, a grant or care data.
//
// The app's OAuth client (its secret, redirects, on or off) belongs to the
// sign-in server: an `AppClientIssuer` the caller passes in makes and changes
// it, so this package never imports auth. `issue` runs before the app's own
// transaction (the client must exist for the app's foreign key); a failure
// after it leaves a client no app names, which the retention sweep deletes as
// unused. The other issuer calls (`update`, `setDisabled`, `rotate`)
// write on the sign-in server's own connection, so the app's transaction
// can't undo them: each is the transaction's last step, after the audit entry
// and every other write that can fail. A refused call rolls the app's change
// back; only a failed commit after it leaves the client changed and the app
// not (after a rotate, a secret nobody was shown), and staff then make the
// change again (rotate again).

/** Makes and changes an app's OAuth client: implemented over the sign-in server. */
export type AppClientIssuer = {
  /** A new confidential client; its secret is returned once, never stored readable. */
  issue: (client: {
    name: string;
    homeUrl: string;
    redirectUris: string[];
  }) => Promise<{ clientId: string; clientSecret: string } | AppError>;
  /** A new secret for the client (the old one stops working). */
  rotate: (clientId: string) => Promise<{ clientSecret: string } | AppError>;
  /** Turn the client off (its sign-ins stop) or back on. */
  setDisabled: (clientId: string, disabled: boolean) => Promise<unknown>;
  /** Change the client's copy of the app's name and home address, and replace where it may send a person back: only the fields given. */
  update: (
    clientId: string,
    change: { name?: string; homeUrl?: string; redirectUris?: string[] },
  ) => Promise<unknown>;
};

const notFound = () => newError({ code: "registeredAppService:notFound" });
const QUERY = "registeredAppService:query" as const;

/** The columns any reader gets: never the logo's bytes. */
const summary = {
  id: app.id,
  clientId: app.clientId,
  slug: app.slug,
  name: app.name,
  homeUrl: app.homeUrl,
  hasLogo: sql<boolean>`${app.logo} IS NOT NULL`.as("has_logo"),
  logoType: app.logoType,
  termsUrl: app.termsUrl,
  privacyUrl: app.privacyUrl,
  termsVersion: app.termsVersion,
  disabledAt: app.disabledAt,
  createdAt: app.createdAt,
  updatedAt: app.updatedAt,
};

export type RegisteredAppSummary = {
  id: string;
  clientId: string;
  slug: string;
  name: string;
  homeUrl: string;
  hasLogo: boolean;
  logoType: AppLogoType | null;
  termsUrl: string;
  privacyUrl: string;
  termsVersion: number;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** What anyone may know about an app: no secret, no admins. */
export type PublicRegisteredApp = {
  id: string;
  slug: string;
  name: string;
  homeUrl: string;
  hasLogo: boolean;
  termsUrl: string;
  privacyUrl: string;
  termsVersion: number;
  enabled: boolean;
};

const toPublic = (row: RegisteredAppSummary): PublicRegisteredApp => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  homeUrl: row.homeUrl,
  hasLogo: row.hasLogo,
  termsUrl: row.termsUrl,
  privacyUrl: row.privacyUrl,
  termsVersion: row.termsVersion,
  enabled: row.disabledAt === null,
});

const readOne = async (tx: Tx | undefined, where: ReturnType<typeof eq>, lock = false) => {
  const rows = await dbMayFail(() => {
    const query = txOrDb(tx).select(summary).from(app).where(where).limit(1);
    return lock ? query.for("update") : query;
  }, QUERY);
  if (isError(rows)) return rows;
  return rows[0] ?? null;
};

const redirectsOf = async (tx: Tx | undefined, clientId: string) => {
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ redirectUris: oauthClientSchema.redirectUris })
        .from(oauthClientSchema)
        .where(eq(oauthClientSchema.clientId, clientId))
        .limit(1),
    QUERY,
  );
  return isError(rows) ? rows : (rows[0]?.redirectUris ?? []);
};

/** One audit entry about an app: its id in `changes`, then the fields that changed. */
const audit = (
  ctx: ServiceContext,
  tx: Tx,
  action: Extract<AuditAction, `app.${string}`>,
  appId: string,
  reason: string,
  changes: AuditChanges = {},
) =>
  adminAuditService.record(tx, {
    actorId: auditActorId(ctx),
    action,
    reason,
    changes: { ...auditChanges(null, { appId }, ["appId"]), ...changes },
  });

const AUDITED_FIELDS = [
  "slug",
  "name",
  "homeUrl",
  "termsUrl",
  "privacyUrl",
  "termsVersion",
  "redirectUris",
] as const;

/** Who the row's `created_by`/`updated_by` names: the staff member, or the system. */
const actorId = (ctx: ServiceContext) => ctx.authUser?.id ?? SYSTEM_USER.id;

/**
 * Staff (`apps.manage`): register an app. Makes its OAuth client through
 * `issuer`, then the app, in one audited transaction. The secret comes back
 * here only, once.
 */
export const create = async (ctx: ServiceContext, input: unknown, issuer: AppClientIssuer) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const parsed = registeredAppCreateZSchema.safeParse(input);
  if (!parsed.success) return invalid("registeredAppService:invalid", parsed.error);
  const { reason, redirectUris, ...fields } = parsed.data;
  const taken = await readOne(ctx.tx, eq(app.slug, fields.slug));
  if (isError(taken)) return taken;
  if (taken) return newError({ code: "registeredAppService:slugTaken" });

  const client = await issuer.issue({ name: fields.name, homeUrl: fields.homeUrl, redirectUris });
  if (isError(client)) return client;
  const by = actorId(ctx);
  return withTransaction(
    async (tx) => {
      const rows = await dbMayFail(
        () =>
          tx
            .insert(app)
            .values({ ...fields, clientId: client.clientId, createdBy: by, updatedBy: by })
            .onConflictDoNothing({ target: app.slug })
            .returning({ id: app.id }),
        QUERY,
      );
      if (isError(rows)) return rows;
      if (!rows[0]) return newError({ code: "registeredAppService:slugTaken" });
      const created = await readOne(tx, eq(app.id, rows[0].id));
      if (isError(created)) return created;
      if (!created) return notFound();
      const recorded = await audit(
        ctx,
        tx,
        "app.create",
        created.id,
        reason,
        auditChanges(null, { ...created, redirectUris }, AUDITED_FIELDS),
      );
      if (isError(recorded)) return recorded;
      return { app: created, redirectUris, clientSecret: client.clientSecret };
    },
    { tx: ctx.tx },
  );
};

/**
 * Staff (`apps.manage`): change an app's name, addresses, redirects or terms
 * version (the slug stays). Raising `termsVersion` deletes the app's OAuth
 * consents in the same transaction, so everyone is asked its terms again;
 * lowering it is refused. A change that changes nothing records nothing.
 * A new name, home address or redirects reach the OAuth client too.
 */
export const update = async (ctx: ServiceContext, appId: string, input: unknown, issuer: AppClientIssuer) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const parsed = registeredAppUpdateZSchema.safeParse(input);
  if (!parsed.success) return invalid("registeredAppService:invalid", parsed.error);
  const { reason, redirectUris, ...fields } = parsed.data;
  return withTransaction(
    async (tx) => {
      const before = await readOne(tx, eq(app.id, appId), true);
      if (isError(before)) return before;
      if (!before) return notFound();
      if (fields.termsVersion !== undefined && fields.termsVersion < before.termsVersion)
        return newError({ code: "registeredAppService:termsVersionLowered" });
      const redirectsBefore = await redirectsOf(tx, before.clientId);
      if (isError(redirectsBefore)) return redirectsBefore;

      const changes = auditChanges(
        { ...before, redirectUris: redirectsBefore },
        { ...before, ...fields, redirectUris: redirectUris ?? redirectsBefore },
        AUDITED_FIELDS,
      );
      if (Object.keys(changes).length === 0) return { app: before, redirectUris: redirectsBefore };

      const by = actorId(ctx);
      const updated = await dbMayFail(
        () =>
          tx
            .update(app)
            .set({ ...fields, updatedBy: by })
            .where(eq(app.id, appId)),
        QUERY,
      );
      if (isError(updated)) return updated;
      if (changes.termsVersion) {
        const dropped = await dbMayFail(
          () => tx.delete(oauthConsentSchema).where(eq(oauthConsentSchema.clientId, before.clientId)),
          QUERY,
        );
        if (isError(dropped)) return dropped;
      }
      const recorded = await audit(ctx, tx, "app.update", appId, reason, changes);
      if (isError(recorded)) return recorded;
      const after = await readOne(tx, eq(app.id, appId));
      if (isError(after)) return after;
      if (!after) return notFound();
      // The client keeps its own copy of the name and home address: one call
      // carries whichever of them and the redirects changed, none when none did.
      const client = {
        ...(changes.name ? { name: after.name } : {}),
        ...(changes.homeUrl ? { homeUrl: after.homeUrl } : {}),
        ...(changes.redirectUris && redirectUris ? { redirectUris } : {}),
      };
      if (Object.keys(client).length > 0) {
        const set = await issuer.update(before.clientId, client);
        if (isError(set)) return set;
      }
      return { app: after, redirectUris: redirectUris ?? redirectsBefore };
    },
    { tx: ctx.tx },
  );
};

const startsWith = (bytes: Uint8Array, prefix: readonly number[], at = 0) =>
  prefix.every((byte, i) => bytes[at + i] === byte);

/** Whether `bytes` really are an image of `type` (the type an upload claims isn't proof). */
const logoMatchesType = (bytes: Uint8Array, type: AppLogoType) => {
  if (type === "image/png") return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === "image/jpeg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
  return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
};

/**
 * Staff (`apps.manage`): set the app's logo (a PNG, JPEG or WebP of at most
 * 256 KB whose bytes are that type; never SVG), or remove it with `logo` null.
 */
export const setLogo = async (ctx: ServiceContext, appId: string, input: unknown) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const parsed = registeredAppLogoZSchema.safeParse(input);
  if (!parsed.success) return invalid("registeredAppService:invalid", parsed.error);
  const { logo, reason } = parsed.data;
  let type: AppLogoType | null = null;
  if (logo) {
    const known = APP_LOGO_TYPES.find((t) => t === parsed.data.type);
    if (!known || !logoMatchesType(logo, known)) return newError({ code: "registeredAppService:logoType" });
    if (logo.byteLength > APP_LOGO_MAX_BYTES) return newError({ code: "registeredAppService:logoSize" });
    type = known;
  }
  return withTransaction(
    async (tx) => {
      const before = await readOne(tx, eq(app.id, appId), true);
      if (isError(before)) return before;
      if (!before) return notFound();
      const updated = await dbMayFail(
        () =>
          tx
            .update(app)
            .set({ logo, logoType: type, updatedBy: actorId(ctx) })
            .where(eq(app.id, appId)),
        QUERY,
      );
      if (isError(updated)) return updated;
      const changes = {
        ...auditChanges({ logoType: before.logoType }, { logoType: type }, ["logoType"]),
        logoBytes: [null, logo?.byteLength ?? null] as [null, number | null],
      };
      const recorded = await audit(ctx, tx, "app.setLogo", appId, reason, changes);
      if (isError(recorded)) return recorded;
      const after = await readOne(tx, eq(app.id, appId));
      if (isError(after)) return after;
      return after ?? notFound();
    },
    { tx: ctx.tx },
  );
};

const setDisabled = async (
  ctx: ServiceContext,
  appId: string,
  input: { reason: unknown },
  issuer: AppClientIssuer,
  disabled: boolean,
) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const reason = staffReasonZSchema.safeParse(input.reason);
  if (!reason.success) return invalid("registeredAppService:invalid", reason.error);
  return withTransaction(
    async (tx) => {
      const before = await readOne(tx, eq(app.id, appId), true);
      if (isError(before)) return before;
      if (!before) return notFound();
      if ((before.disabledAt !== null) === disabled) return before;
      const updated = await dbMayFail(
        () =>
          tx
            .update(app)
            .set({ disabledAt: disabled ? sql`now()` : null, updatedBy: actorId(ctx) })
            .where(eq(app.id, appId)),
        QUERY,
      );
      if (isError(updated)) return updated;
      const recorded = await audit(
        ctx,
        tx,
        disabled ? "app.disable" : "app.enable",
        appId,
        reason.data,
        // Before the change it was on exactly when it is being turned off.
        auditChanges({ enabled: disabled }, { enabled: !disabled }, ["enabled"]),
      );
      if (isError(recorded)) return recorded;
      const after = await readOne(tx, eq(app.id, appId));
      if (isError(after)) return after;
      if (!after) return notFound();
      const set = await issuer.setDisabled(before.clientId, disabled);
      return isError(set) ? set : after;
    },
    { tx: ctx.tx },
  );
};

/** Staff (`apps.manage`): turn the app off (its client too: its sign-ins stop). Already off: unchanged, unrecorded. */
export const disable = (
  ctx: ServiceContext,
  appId: string,
  input: { reason: unknown },
  issuer: AppClientIssuer,
) => setDisabled(ctx, appId, input, issuer, true);

/** Staff (`apps.manage`): turn the app back on. Already on: unchanged, unrecorded. */
export const enable = (
  ctx: ServiceContext,
  appId: string,
  input: { reason: unknown },
  issuer: AppClientIssuer,
) => setDisabled(ctx, appId, input, issuer, false);

/**
 * Staff (`apps.manage`): the app's admins, the whole list by their account
 * emails (replacing the last). An email no account has refuses the whole
 * list (`meta.unknown` names them) and changes nothing.
 */
export const setAdmins = async (ctx: ServiceContext, appId: string, input: unknown) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const parsed = registeredAppAdminsZSchema.safeParse(input);
  if (!parsed.success) return invalid("registeredAppService:invalid", parsed.error);
  const emails = [...new Set(parsed.data.emails)];
  return withTransaction(
    async (tx) => {
      const before = await readOne(tx, eq(app.id, appId), true);
      if (isError(before)) return before;
      if (!before) return notFound();
      const users = emails.length
        ? await dbMayFail(
            () =>
              tx
                .select({ id: userSchema.id, email: sql<string>`lower(${userSchema.email})` })
                .from(userSchema)
                .where(inArray(sql`lower(${userSchema.email})`, emails)),
            QUERY,
          )
        : [];
      if (isError(users)) return users;
      const found = new Set(users.map((u) => u.email));
      const unknown = emails.filter((email) => !found.has(email));
      if (unknown.length) return newError({ code: "registeredAppService:unknownAdmin", meta: { unknown } });

      const current = await dbMayFail(
        () => tx.select({ userId: appAdmin.userId }).from(appAdmin).where(eq(appAdmin.appId, appId)),
        QUERY,
      );
      if (isError(current)) return current;
      const beforeIds = current.map((r) => r.userId).sort();
      const afterIds = [...new Set(users.map((u) => u.id))].sort();
      const changes = auditChanges({ admins: beforeIds }, { admins: afterIds }, ["admins"]);
      if (Object.keys(changes).length === 0) return admins(tx, appId);

      const by = actorId(ctx);
      const removed = await dbMayFail(() => tx.delete(appAdmin).where(eq(appAdmin.appId, appId)), QUERY);
      if (isError(removed)) return removed;
      if (afterIds.length) {
        const added = await dbMayFail(
          () =>
            tx
              .insert(appAdmin)
              .values(afterIds.map((userId) => ({ appId, userId, createdBy: by, updatedBy: by }))),
          QUERY,
        );
        if (isError(added)) return added;
      }
      const recorded = await audit(ctx, tx, "app.setAdmins", appId, parsed.data.reason, changes);
      if (isError(recorded)) return recorded;
      return admins(tx, appId);
    },
    { tx: ctx.tx },
  );
};

/** Staff (`apps.manage`): a new secret for the app's client, returned once. */
export const rotateSecret = async (
  ctx: ServiceContext,
  appId: string,
  input: { reason: unknown },
  issuer: AppClientIssuer,
) => {
  const refused = staffRefusal(ctx, "apps.manage");
  if (refused) return refused;
  const reason = staffReasonZSchema.safeParse(input.reason);
  if (!reason.success) return invalid("registeredAppService:invalid", reason.error);
  return withTransaction(
    async (tx) => {
      const before = await readOne(tx, eq(app.id, appId), true);
      if (isError(before)) return before;
      if (!before) return notFound();
      const recorded = await audit(ctx, tx, "app.rotateSecret", appId, reason.data);
      if (isError(recorded)) return recorded;
      const rotated = await issuer.rotate(before.clientId);
      if (isError(rotated)) return rotated;
      return { clientSecret: rotated.clientSecret };
    },
    { tx: ctx.tx },
  );
};

const admins = (tx: Tx | undefined, appId: string) =>
  dbMayFail(
    () =>
      txOrDb(tx)
        .select({ id: userSchema.id, name: userSchema.name, email: userSchema.email })
        .from(appAdmin)
        .innerJoin(userSchema, eq(userSchema.id, appAdmin.userId))
        .where(eq(appAdmin.appId, appId))
        .orderBy(asc(userSchema.email)),
    QUERY,
  );

/** Staff (`apps.read`): every app, by name (never a secret or a logo's bytes). */
export const list = async (ctx: ServiceContext) => {
  const refused = staffRefusal(ctx, "apps.read");
  if (refused) return refused;
  const rows = await dbMayFail(
    () => txOrDb(ctx.tx).select(summary).from(app).orderBy(asc(app.name), asc(app.id)),
    QUERY,
  );
  return isError(rows) ? rows : (rows as RegisteredAppSummary[]);
};

/** Staff (`apps.read`): one app, its redirects and its admins (never a secret). */
export const get = async (ctx: ServiceContext, appId: string) => {
  const refused = staffRefusal(ctx, "apps.read");
  if (refused) return refused;
  const row = await readOne(ctx.tx, eq(app.id, appId));
  if (isError(row)) return row;
  if (!row) return notFound();
  const redirectUris = await redirectsOf(ctx.tx, row.clientId);
  if (isError(redirectUris)) return redirectUris;
  const people = await admins(ctx.tx, appId);
  if (isError(people)) return people;
  return { app: row, redirectUris, admins: people };
};

/** Anyone: the app at `slug` as its pages show it (no secret, no admins), or null. */
export const publicBySlug = async (slug: string, tx?: Tx) => {
  const parsed = appSlugZSchema.safeParse(slug);
  if (!parsed.success) return null;
  const row = await readOne(tx, eq(app.slug, parsed.data));
  if (isError(row)) return row;
  return row ? toPublic(row) : null;
};

/** Anyone: the app with id `appId` (as `publicBySlug`), or null. */
export const publicById = async (appId: string, tx?: Tx) => {
  const row = await readOne(tx, eq(app.id, appId));
  if (isError(row)) return row;
  return row ? toPublic(row) : null;
};

/** Anyone: the app at `slug`'s logo, or null (none, or no such app). */
export const logoBySlug = async (slug: string, tx?: Tx) => {
  const parsed = appSlugZSchema.safeParse(slug);
  if (!parsed.success) return null;
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ logo: app.logo, logoType: app.logoType })
        .from(app)
        .where(and(eq(app.slug, parsed.data), isNotNull(app.logo)))
        .limit(1),
    QUERY,
  );
  if (isError(rows)) return rows;
  const row = rows[0];
  return row?.logo && row.logoType ? { bytes: row.logo, type: row.logoType } : null;
};

/** The sign-in server: the app whose OAuth client this is (as `publicBySlug`, with the client id), or null. */
export const byClientId = async (clientId: string, tx?: Tx) => {
  const row = await readOne(tx, eq(app.clientId, clientId));
  if (isError(row)) return row;
  return row ? { ...toPublic(row), clientId: row.clientId } : null;
};

/** Every registered app's OAuth client id, turned off or not. */
export const clientIds = async (tx?: Tx) => {
  const rows = await dbMayFail(() => txOrDb(tx).select({ clientId: app.clientId }).from(app), QUERY);
  return isError(rows) ? rows : rows.map((row) => row.clientId);
};

/** Whether `userId` is one of the app's admins. */
export const isAdmin = async (appId: string, userId: string, tx?: Tx) => {
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ id: appAdmin.id })
        .from(appAdmin)
        .where(and(eq(appAdmin.appId, appId), eq(appAdmin.userId, userId)))
        .limit(1),
    QUERY,
  );
  return isError(rows) ? rows : rows.length > 0;
};

/**
 * Record that `userId` accepted the app's current terms (append-only). A
 * turned-off app refuses. `atSignUp`: the account is being made through the
 * app's invite, so it owes Caretook's terms (only that sign-up sets it).
 */
export const acceptTerms = async (
  userId: string,
  appId: string,
  tx?: Tx,
  { atSignUp = false }: { atSignUp?: boolean } = {},
) =>
  withTransaction(
    async (tx) => {
      const row = await readOne(tx, eq(app.id, appId));
      if (isError(row)) return row;
      if (!row) return notFound();
      if (row.disabledAt !== null) return newError({ code: "registeredAppService:disabled" });
      const rows = await dbMayFail(
        () =>
          tx
            .insert(acceptance)
            .values({ userId, appId, termsVersion: row.termsVersion, atSignUp })
            .returning(),
        QUERY,
      );
      if (isError(rows)) return rows;
      return rows[0] ?? notFound();
    },
    { tx },
  );

/** Whether `userId` has accepted the app's current terms version. */
export const hasCurrentTerms = async (userId: string, appId: string, tx?: Tx) => {
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ id: acceptance.id })
        .from(acceptance)
        .innerJoin(app, eq(app.id, acceptance.appId))
        .where(
          and(
            eq(acceptance.userId, userId),
            eq(acceptance.appId, appId),
            eq(acceptance.termsVersion, app.termsVersion),
          ),
        )
        .limit(1),
    QUERY,
  );
  return isError(rows) ? rows : rows.length > 0;
};
