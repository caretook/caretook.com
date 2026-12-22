import type { InferSelectModel } from "drizzle-orm";

import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id } from "../core/columns";
import { userSchema } from "./user";

// Tables owned by Better Auth (packages/auth). It reads and writes them
// through its drizzle adapter, never through our models, so they skip the
// usual `audits` columns and only the system may touch them in PERMISSIONS.
//
// Column keys (JS names) must match Better Auth's field names; the users
// table is shared with the rest of the app (see user.ts).
//
// Timestamps here use `mode: "date"`: Better Auth compares them with Date
// objects (e.g. session expiry), and string mode would silently break that.

const dateColumn = (name: string) => timestamp(name, { precision: 3, mode: "date", withTimezone: true });

const authTimestamps = {
  createdAt: dateColumn("created_at").defaultNow().notNull(),
  updatedAt: dateColumn("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

export const sessionSchema = pgTable(
  "session",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: dateColumn("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    // Set only by a passkey sign-in (auth.ts's session hook; never from
    // input): /admin opens only to such a session (staffPasskeyRule.ts).
    signedInWithPasskey: boolean("signed_in_with_passkey").notNull().default(false),
    // Event reminders were turned off on this sign-in's device, so a save of its
    // push token sent before that and landing after it is refused. Written by
    // pushSubscriptionService alone; Better Auth doesn't know of it.
    pushRemindersOff: boolean("push_reminders_off").notNull().default(false),
    ...authTimestamps,
  },
  (t) => [
    index("session_user_id_idx").on(t.userId),
    // The retention sweep deletes expired sessions, oldest first.
    index("session_expires_at_idx").on(t.expiresAt),
  ],
);

// One row per way a user can sign in. `providerId` "credential" holds the
// password hash; social or magic-link providers would add rows later.
export const accountSchema = pgTable(
  "account",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: dateColumn("access_token_expires_at"),
    refreshTokenExpiresAt: dateColumn("refresh_token_expires_at"),
    scope: text("scope"),
    ...authTimestamps,
  },
  (t) => [
    index("account_user_id_idx").on(t.userId),
    uniqueIndex("account_provider_account_unique").on(t.providerId, t.accountId),
  ],
);

// Short-lived values: email verification and password reset tokens.
export const verificationSchema = pgTable(
  "verification",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: dateColumn("expires_at").notNull(),
    ...authTimestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// Signing keys for the JWT plugin (PowerSync and workers verify against the
// JWKS endpoint). Better Auth encrypts `private_key` with the current secret
// (BETTER_AUTH_SECRET, or BETTER_AUTH_SECRETS' first entry, whose version it
// records). Signing uses the newest unexpired key, and makes one when none
// is left: `pnpm auth:rotate-jwks` (authKeysService) sets `expires_at`.
export const jwksSchema = pgTable("jwks", {
  id: id(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  alg: text("alg"),
  crv: text("crv"),
  createdAt: dateColumn("created_at").defaultNow().notNull(),
  expiresAt: dateColumn("expires_at"),
});

// The two-factor plugin's TOTP enrolment, one row per user who set it up.
// Better Auth encrypts `secret` and `backup_codes` with the auth secret.
// `verified` is false while setup waits for its first code; the attempt
// count and `locked_until` throttle wrong codes. `user.two_factor_enabled`
// says whether sign-in asks for it.
export const twoFactorSchema = pgTable(
  "two_factor",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: dateColumn("locked_until"),
  },
  (t) => [index("two_factor_user_id_idx").on(t.userId)],
);

// The passkey plugin's credentials (@better-auth/passkey), one row per
// passkey a user added in Account settings. `public_key` is the credential's
// public key (base64), `credential_id` the authenticator's id for it (a
// sign-in finds the row by it), `counter` its signature count. `aaguid`
// names the authenticator's model (all zeros on most phones).
export const passkeySchema = pgTable(
  "passkey",
  {
    id: id(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: dateColumn("created_at").defaultNow().notNull(),
    aaguid: text("aaguid"),
  },
  (t) => [
    index("passkey_user_id_idx").on(t.userId),
    uniqueIndex("passkey_credential_id_unique").on(t.credentialID),
  ],
);

/**
 * How long a rotated key's public half stays in the JWKS (the jwt plugin's
 * `gracePeriod`, seconds): past the 15-minute tokens it signed, with room.
 * A rotation deletes keys retired longer ago than this.
 */
export const JWKS_GRACE_SECONDS = 60 * 60;

export type Session = InferSelectModel<typeof sessionSchema>;
export type Account = InferSelectModel<typeof accountSchema>;
