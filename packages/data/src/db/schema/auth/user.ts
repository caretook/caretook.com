import type { InferInsertModel, InferSelectModel, SQLWrapper } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";
import type { UserPreferences } from "../app-shell/userPreferences";

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod";
import { USER_ROLE_NAMES } from "../../../constants/roles";
import { AVATAR_COLORS, AVATAR_ICONS } from "../app-shell/avatar";
import { audits, id, timestamps } from "../core/columns";
import { emailKeyColumn } from "./emailKey";

// Column names line up with Better Auth's user table (name, email,
// email_verified, image) so it can adopt this table later.
export const userSchema = pgTable(
  "user",
  {
    id: id(),
    email: text("email").notNull().unique(),
    // The address's inbox key (emailKey.ts), computed by Postgres and unique:
    // one account per inbox, whatever alias signed up. Never written by code,
    // never synced, not a public profile field.
    emailKey: emailKeyColumn((): SQLWrapper => userSchema.email),
    emailVerified: boolean("email_verified").notNull().default(false),
    name: text("name"),
    image: text("image"),
    role: text("role", { enum: USER_ROLE_NAMES }).notNull().default("member"),
    // Display settings (units…), validated by userPreferencesZSchema. Read
    // through its resolvers, which fill in defaults.
    preferences: jsonb("preferences").$type<UserPreferences>().notNull().default({}),
    // A disabled account (admin PRD): no sessions, no sign-in, no tokens; its
    // memberships and data stay. Set and cleared only by staff, through the
    // services (as the system). `disabled_by` has no FK, as with audits.
    disabledAt: timestamp("disabled_at", { precision: 3, mode: "string", withTimezone: true }),
    disabledBy: uuid("disabled_by"),
    disabledReason: text("disabled_reason"),
    // The member's avatar: ids from the fixed catalog (app-shell/avatar.ts),
    // null for the default. Co-members see them (PUBLIC_PROFILE_FIELDS).
    avatarColor: text("avatar_color", { enum: AVATAR_COLORS }),
    avatarIcon: text("avatar_icon", { enum: AVATAR_ICONS }),
    // This account's own cap on starting care groups (free-limits); null
    // follows the `limits.groupsStarted` setting. Written only as the system
    // (staff, through groupLimitService). Never synced, never self-writable.
    groupLimit: integer("group_limit"),
    // Whether sign-in asks for a second factor (Better Auth's two-factor
    // plugin, which writes it). Never synced, never self-writable.
    twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
    // When the account last signed in (B-3124): set as each session is made
    // (auth's session hook), so it outlasts signing out and the session
    // sweep. Readers take the later of it and the newest session. Never
    // synced, never self-writable.
    lastSignInAt: timestamp("last_sign_in_at", { precision: 3, mode: "string", withTimezone: true }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // `text({ enum })` only narrows the TS type; this enforces it in the database.
    check("user_role_check", sql`${t.role} IN (${sql.raw(USER_ROLE_NAMES.map((r) => `'${r}'`).join(", "))})`),
    check(
      "user_avatar_color_check",
      sql`${t.avatarColor} IN (${sql.raw(AVATAR_COLORS.map((c) => `'${c}'`).join(", "))})`,
    ),
    check(
      "user_avatar_icon_check",
      sql`${t.avatarIcon} IN (${sql.raw(AVATAR_ICONS.map((i) => `'${i}'`).join(", "))})`,
    ),
    check("user_group_limit_check", sql`${t.groupLimit} BETWEEN 1 AND 1000`),
    uniqueIndex("user_email_key_unique").on(t.emailKey),
  ],
);

export type UserSchema = typeof userSchema;
export type UserSelect = InferSelectModel<UserSchema>;
export type UserInsert = Omit<InferInsertModel<UserSchema>, ProtectedField>;
export type UserUpdate = Partial<UserInsert>;
export type User = UserSelect;

// drizzle-zod's schemas are marked pure and take no calls as arguments, so a
// bundle that doesn't use one (the web app) drops it, and with it drizzle-zod,
// which would keep all of zod (its locales, JSON Schema) in the app (B-872).
const email = z.email();
export const userSelectZSchema = /* @__PURE__ */ createSelectSchema(userSchema);
export const userInsertZSchema = /* @__PURE__ */ createInsertSchema(userSchema, { email });
export const userUpdateZSchema = /* @__PURE__ */ createUpdateSchema(userSchema, { email });
