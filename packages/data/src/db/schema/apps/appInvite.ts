import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { userSchema } from "../auth/user";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { registeredAppSchema } from "./registeredApp";
import { EMAIL_KEY_SQL } from "../auth/emailKey";
import { APP_RESERVED_ROLES, APP_ROLE_PATTERN } from "./registeredAppGroup";

export const APP_INVITE_STATUSES = ["pending", "accepted", "revoked"] as const;
export type AppInviteStatus = (typeof APP_INVITE_STATUSES)[number];

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

// An invitation by email to make (or sign in with) a Caretook account in an
// app's name. The raw token is in the email's link only; the row keeps its
// SHA-256 hash. Expiry is checked on use, so an expired invite can still read
// as `pending`. The system's only (see PERMISSIONS): appInviteService is the
// one way in. The sender and the accepter go blank with their accounts; the
// invite goes with its app.
//
// An invite to a care group (`group_id`) gives its `role` there on accepting:
// `admin` a membership of the group in Caretook, any other an app role. An
// `admin` one keeps when its sender attested and to which words
// (`attested_at`, `attested_version`), copied into the joiner's consent. It
// goes with the group.
export const appInviteSchema = pgTable(
  "app_invite",
  {
    id: id(),
    appId: uuid("app_id")
      .notNull()
      .references(() => registeredAppSchema.id, { onDelete: "cascade" }),
    // Stored trimmed and lowercased.
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: text("status", { enum: APP_INVITE_STATUSES }).notNull().default("pending"),
    expiresAt: timestampColumn("expires_at").notNull(),
    sentBy: uuid("sent_by").references(() => userSchema.id, { onDelete: "set null" }),
    acceptedBy: uuid("accepted_by").references(() => userSchema.id, { onDelete: "set null" }),
    respondedAt: timestampColumn("responded_at"),
    groupId: uuid("group_id").references(() => careGroupSchema.id, { onDelete: "cascade" }),
    role: text("role"),
    attestedAt: timestampColumn("attested_at"),
    attestedVersion: text("attested_version"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // One waiting invite per address per app, and one per address per app and group.
    uniqueIndex("app_invite_pending_unique")
      .on(t.appId, t.email)
      .where(sql`${t.status} = 'pending' AND ${t.groupId} IS NULL`),
    uniqueIndex("app_invite_group_pending_unique")
      .on(t.appId, t.groupId, t.email)
      .where(sql`${t.status} = 'pending' AND ${t.groupId} IS NOT NULL`),
    // A group's deletion cascades by it.
    index("app_invite_group_idx").on(t.groupId),
    index("app_invite_app_idx").on(t.appId, t.createdAt),
    index("app_invite_email_idx").on(t.email),
    // An account's deletion finds its invites by inbox key (a bare expression needs its parentheses).
    index("app_invite_email_key_idx").on(sql`(${EMAIL_KEY_SQL(t.email)})`),
    // An account's deletion sets these null.
    index("app_invite_sent_by_idx").on(t.sentBy),
    index("app_invite_accepted_by_idx").on(t.acceptedBy),
    enumCheck("app_invite_status_check", t.status, APP_INVITE_STATUSES),
    // A group and a role come together; a role is `admin` or the app's own
    // (never `owner`); an `admin` one is attested.
    check(
      "app_invite_group_role_check",
      sql`(${t.groupId} IS NULL) = (${t.role} IS NULL)
        AND (${t.role} IS NULL OR ${t.role} = 'admin' OR (${t.role} ~ ${sql.raw(`'${APP_ROLE_PATTERN.source}'`)}
          AND ${t.role} NOT IN (${sql.raw(APP_RESERVED_ROLES.map((role) => `'${role}'`).join(", "))})))
        AND (${t.role} IS DISTINCT FROM 'admin' OR (${t.attestedAt} IS NOT NULL AND ${t.attestedVersion} IS NOT NULL))`,
    ),
  ],
);

/**
 * How many invite emails an app sent on one UTC day (resends too), for the
 * daily limit: counted by one upsert in the sending transaction, so a send
 * that fails counts nothing. Goes with the app.
 */
export const appInviteDaySchema = pgTable(
  "app_invite_day",
  {
    id: id(),
    appId: uuid("app_id")
      .notNull()
      .references(() => registeredAppSchema.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("app_invite_day_unique").on(t.appId, t.day),
    check("app_invite_day_count_check", sql`${t.count} >= 0`),
  ],
);

export type AppInviteSchema = typeof appInviteSchema;
export type AppInvite = InferSelectModel<AppInviteSchema>;
export type AppInviteInsert = Omit<InferInsertModel<AppInviteSchema>, ProtectedField>;
export type AppInviteUpdate = Partial<AppInviteInsert>;
export type AppInviteDay = InferSelectModel<typeof appInviteDaySchema>;
