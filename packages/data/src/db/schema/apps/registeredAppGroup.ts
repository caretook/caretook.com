import type { InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { userSchema } from "../auth/user";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, id, timestamps } from "../core/columns";
import { registeredAppSchema } from "./registeredApp";

// The care groups an app may reach, and the roles people have in them there.
// A group exists for an app only while it is on for it (`turned_off_at`
// empty). Owners and admins are the group's own (its membership); anyone
// else's role in an app is a `registered_app_member` row, which gives nothing
// in Caretook. The system's only (see PERMISSIONS): appGroupService is the one
// way in. Nothing here syncs to devices, is exported or copied into a demo.

/** A role an app gives: a short lower-case word of the app's own. */
export const APP_ROLE_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/;
const APP_ROLE_SQL = "^[a-z][a-z0-9_-]{0,39}$";

/** The roles that live only in the group's membership, never as an app's own. */
export const APP_RESERVED_ROLES = ["owner", "admin"] as const;

/** An app's role name, as the API takes it. */
export const appRoleZSchema = z
  .string()
  .regex(APP_ROLE_PATTERN, "A lower-case word: letters, digits, _ and -")
  .refine(
    (role) => !(APP_RESERVED_ROLES as readonly string[]).includes(role),
    "Owners and admins are Caretook's",
  );

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

/** An app turned on for a group (or off again). One row per app and group; goes with either. */
export const registeredAppGroupSchema = pgTable(
  "registered_app_group",
  {
    id: id(),
    appId: uuid("app_id")
      .notNull()
      .references(() => registeredAppSchema.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    turnedOnBy: uuid("turned_on_by").references(() => userSchema.id, { onDelete: "set null" }),
    // Empty: on. Turning it off keeps the roles; turning it on again brings them back.
    turnedOffAt: timestampColumn("turned_off_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The app's own deletion cascades by its leading column.
    unique("registered_app_group_unique").on(t.appId, t.groupId),
    // A group's and an account's deletion read these.
    index("registered_app_group_group_idx").on(t.groupId),
    index("registered_app_group_turned_on_by_idx").on(t.turnedOnBy),
  ],
);

/**
 * Someone's role in an app for a group, besides owner and admin. One row per
 * app, group and person; it hangs on the app's group row and goes with it or
 * the person.
 */
export const registeredAppMemberSchema = pgTable(
  "registered_app_member",
  {
    id: id(),
    appId: uuid("app_id").notNull(),
    groupId: uuid("group_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userSchema.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    givenBy: uuid("given_by").references(() => userSchema.id, { onDelete: "set null" }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    foreignKey({
      name: "registered_app_member_app_group_fk",
      columns: [t.appId, t.groupId],
      foreignColumns: [registeredAppGroupSchema.appId, registeredAppGroupSchema.groupId],
    }).onDelete("cascade"),
    // The app group's deletion cascades by its leading columns.
    unique("registered_app_member_unique").on(t.appId, t.groupId, t.userId),
    // An account's deletion reads these; `endRolesOf` the first.
    index("registered_app_member_user_idx").on(t.userId, t.groupId),
    index("registered_app_member_given_by_idx").on(t.givenBy),
    check(
      "registered_app_member_role_check",
      sql`${t.role} ~ ${sql.raw(`'${APP_ROLE_SQL}'`)} AND ${t.role} NOT IN (${sql.raw(
        APP_RESERVED_ROLES.map((role) => `'${role}'`).join(", "),
      )})`,
    ),
  ],
);

export type RegisteredAppGroupRow = InferSelectModel<typeof registeredAppGroupSchema>;
export type RegisteredAppMemberRow = InferSelectModel<typeof registeredAppMemberSchema>;
