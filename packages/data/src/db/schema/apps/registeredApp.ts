import type { InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { userSchema } from "../auth/user";
import { oauthClientSchema } from "../auth/oauth";
import { staffReasonZSchema } from "../admin/staffRules";
import { audits, enumCheck, id, timestamps } from "../core/columns";

// Apps that sign people in with their Caretook account (OpenID Connect):
// each is one confidential client of the OAuth server, with its own name,
// logo, terms and admins. Apps get identity only, never a care group, a
// grant or care data. The three tables are the system's only (see
// PERMISSIONS): staff reach them through registeredAppService, after its
// capability check, and nothing here syncs to devices.

/** The logo types an app may have. No SVG: an image never carries script. */
export const APP_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AppLogoType = (typeof APP_LOGO_TYPES)[number];

/** The largest logo, in bytes (256 KB). */
export const APP_LOGO_MAX_BYTES = 256 * 1024;

/** The longest slug: one DNS label, so an app's slug can name its subdomain. */
export const APP_SLUG_MAX = 63;

/** Lower-case letters, digits and single hyphens between them (`harbor-notes`). */
export const APP_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const APP_SLUG_SQL = "^[a-z0-9]+(-[a-z0-9]+)*$";

export const APP_NAME_MAX = 80;
const APP_URL_MAX = 2000;

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

export const registeredAppSchema = pgTable(
  "registered_app",
  {
    id: id(),
    // The app's OAuth client; the app goes with it.
    clientId: text("client_id")
      .notNull()
      .unique()
      .references(() => oauthClientSchema.clientId, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    homeUrl: text("home_url").notNull(),
    // Served from Caretook's own origin; null until staff upload one.
    logo: bytea("logo"),
    logoType: text("logo_type", { enum: APP_LOGO_TYPES }),
    termsUrl: text("terms_url").notNull(),
    privacyUrl: text("privacy_url").notNull(),
    // Staff raise it when the app's terms change: everyone is asked again.
    termsVersion: integer("terms_version").notNull().default(1),
    disabledAt: timestampColumn("disabled_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    check(
      "registered_app_slug_check",
      sql`${t.slug} ~ ${sql.raw(`'${APP_SLUG_SQL}'`)} AND char_length(${t.slug}) <= ${sql.raw(String(APP_SLUG_MAX))}`,
    ),
    check(
      "registered_app_name_check",
      sql`char_length(${t.name}) BETWEEN 1 AND ${sql.raw(String(APP_NAME_MAX))}`,
    ),
    enumCheck("registered_app_logo_type_check", t.logoType, APP_LOGO_TYPES),
    check(
      "registered_app_logo_check",
      sql`(${t.logo} IS NULL) = (${t.logoType} IS NULL) AND (${t.logo} IS NULL OR octet_length(${t.logo}) <= ${sql.raw(String(APP_LOGO_MAX_BYTES))})`,
    ),
    check("registered_app_terms_version_check", sql`${t.termsVersion} >= 1`),
  ],
);

/** Who may act for an app (its admins, named by staff). Goes with the app or the account. */
export const registeredAppAdminSchema = pgTable(
  "registered_app_admin",
  {
    id: id(),
    appId: uuid("app_id")
      .notNull()
      .references(() => registeredAppSchema.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    uniqueIndex("registered_app_admin_unique").on(t.appId, t.userId),
    // An account's deletion cascades by it.
    index("registered_app_admin_user_idx").on(t.userId),
  ],
);

/**
 * That someone accepted an app's terms at one version: append-only, one row
 * per acceptance. Goes with the account (and the app).
 */
export const registeredAppAcceptanceSchema = pgTable(
  "registered_app_acceptance",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    appId: uuid("app_id")
      .notNull()
      .references(() => registeredAppSchema.id, { onDelete: "cascade" }),
    termsVersion: integer("terms_version").notNull(),
    // Recorded as the account was made, through an app's invite.
    atSignUp: boolean("at_sign_up").notNull().default(false),
    acceptedAt: timestampColumn("accepted_at").defaultNow().notNull(),
  },
  (t) => [
    index("registered_app_acceptance_user_app_idx").on(t.userId, t.appId, t.termsVersion),
    // An app's going cascades by it.
    index("registered_app_acceptance_app_idx").on(t.appId),
  ],
);

export type RegisteredAppSchema = typeof registeredAppSchema;
export type RegisteredAppRow = InferSelectModel<RegisteredAppSchema>;
export type RegisteredAppAdminRow = InferSelectModel<typeof registeredAppAdminSchema>;
export type RegisteredAppAcceptance = InferSelectModel<typeof registeredAppAcceptanceSchema>;

const appUrl = z
  .url({ protocol: /^https?$/ })
  .trim()
  .max(APP_URL_MAX);

/** Where the OAuth server may send a person back: absolute http(s), no fragment. */
const redirectUri = appUrl.refine((value) => !value.includes("#"), "No fragment");

export const appSlugZSchema = z
  .string()
  .trim()
  .min(1)
  .max(APP_SLUG_MAX)
  .regex(APP_SLUG_PATTERN, "Lower-case letters, digits and hyphens");

/** An app's terms version: a whole number from 1; people accept each one. */
const termsVersion = z.number().int().min(1);

const appFields = {
  name: z.string().trim().min(1).max(APP_NAME_MAX),
  homeUrl: appUrl,
  termsUrl: appUrl,
  privacyUrl: appUrl,
  redirectUris: z.array(redirectUri).min(1).max(10),
};

/** What staff give to register an app. */
export const registeredAppCreateZSchema = z.object({
  slug: appSlugZSchema,
  ...appFields,
  termsVersion: termsVersion.default(1),
  reason: staffReasonZSchema,
});
export type RegisteredAppCreateInput = z.input<typeof registeredAppCreateZSchema>;

/** What staff may change (the slug stays); `termsVersion` only rises. */
export const registeredAppUpdateZSchema = z.object({
  ...z.object(appFields).partial().shape,
  termsVersion: termsVersion.optional(),
  reason: staffReasonZSchema,
});
export type RegisteredAppUpdateInput = z.input<typeof registeredAppUpdateZSchema>;

/** Staff naming an app's admins by their account emails: the whole list, replacing the last. */
export const registeredAppAdminsZSchema = z.object({
  emails: z.array(z.email().trim().toLowerCase()).max(50),
  reason: staffReasonZSchema,
});
export type RegisteredAppAdminsInput = z.input<typeof registeredAppAdminsZSchema>;

/** A logo upload (`logo` null removes it). */
export const registeredAppLogoZSchema = z.object({
  logo: z.instanceof(Uint8Array).nullable(),
  type: z.string().nullable(),
  reason: staffReasonZSchema,
});
export type RegisteredAppLogoInput = z.input<typeof registeredAppLogoZSchema>;
