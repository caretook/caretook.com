import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { EntryRole } from "../../../domain/timeline/groupRoles";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { toEntryRole } from "../../../domain/timeline/groupRoles";
import { audits, timestamps } from "../core/columns";
import { timelineEntrySchema } from "./timelineEntry";

// Who an entry was with, and as what: one row per (entry, role, person). A
// person is a member (`user_id`) or a typed name (`name`), never both.
//
// A member's row has a derived id (`entryMemberId`), so two devices that name
// the same member offline write the same row, and replays land on it. A typed
// name's row has a random id. Removing someone deletes the row.
//
// `user_id` has no foreign key (as `created_by`): nothing changes when the
// member leaves or deletes their account. Soft-deleting the entry keeps its
// rows and blanks the typed names (`ENTRY_CHILD_SCRUBS`), so a name may be ''.

/** Every built-in role, in display order. Which fit an entry: `rolesFor` (`/domain`). */
export const ENTRY_MEMBER_ROLES = [
  "going",
  "driver",
  "with",
  "phoneSupport",
  "gave",
  "assisted",
  "measured",
] as const;
export type EntryMemberRole = (typeof ENTRY_MEMBER_ROLES)[number];

/** A role as stored: a built-in, or `custom-` and a `group_role` row's id in lowercase (`toEntryRole`). */
export const entryRoleZSchema = z.custom<EntryRole>(
  (stored) => typeof stored === "string" && toEntryRole(stored) !== null,
  { error: "Not a role" },
);

/** The CHECK that says the same as `entryRoleZSchema`, in the database. */
export const entryRoleCheck = (name: string, column: AnyPgColumn) =>
  check(
    name,
    sql`${column} IN (${sql.raw(ENTRY_MEMBER_ROLES.map((role) => `'${role}'`).join(", "))}) OR ${column} ~ '^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`,
  );

export const ENTRY_MEMBER_LIMITS = { name: 120 } as const;

/** The namespace for a member's row ids (a fixed, random UUID; never change it). */
export const ENTRY_MEMBER_NAMESPACE = "438c7e68-25bc-41ac-b19c-38e8f617a750";

/** A member's row id: the version 5 UUID of its entry, role and user. Case-insensitive in the ids. */
export const entryMemberId = (entryId: string, role: EntryRole, userId: string) =>
  uuidV5(`${entryId.toLowerCase()}:${role}:${userId.toLowerCase()}`, ENTRY_MEMBER_NAMESPACE);

export const timelineEntryMemberSchema = pgTable(
  "timeline_entry_member",
  {
    // A member's: entryMemberId(entryId, role, userId). A typed name's: random.
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    role: text("role").$type<EntryRole>().notNull(),
    userId: uuid("user_id"),
    // '' once its entry was deleted.
    name: text("name"),
    // Whether the member took the role themselves.
    claimed: boolean("claimed").notNull().default(false),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The entry must be in the row's group; a hard delete of it removes the row.
    foreignKey({
      name: "timeline_entry_member_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    entryRoleCheck("timeline_entry_member_role_check", t.role),
    check("timeline_entry_member_one_person", sql`num_nonnulls(${t.userId}, ${t.name}) = 1`),
    // Also an entry's rows, and the FK's cascade. Typed names (a null user) may repeat.
    unique("timeline_entry_member_entry_role_user_unique").on(t.entryId, t.role, t.userId),
  ],
);

export type TimelineEntryMemberSchema = typeof timelineEntryMemberSchema;
export type TimelineEntryMemberSelect = InferSelectModel<TimelineEntryMemberSchema>;
export type TimelineEntryMemberInsert = Omit<InferInsertModel<TimelineEntryMemberSchema>, ProtectedField>;
export type TimelineEntryMember = TimelineEntryMemberSelect;

/**
 * Put a person on an entry: a member or a typed name, exactly one. `id`, when
 * given (a device's upload), must be the derived one for a member. `claimed`
 * (a member's only) keeps on a copy that they took the role themselves.
 */
export const entryMemberLinkZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    entryId: z.uuid(),
    role: entryRoleZSchema,
    userId: z.uuid().nullish(),
    name: z.string().trim().min(1).max(ENTRY_MEMBER_LIMITS.name).nullish(),
    claimed: z.boolean().optional(),
  })
  .refine((v) => (v.userId == null) !== (v.name == null), {
    path: ["person"],
    error: "A link has a member or a name",
  })
  .refine((v) => !v.claimed || v.userId != null, {
    path: ["claimed"],
    error: "Only a member can have claimed a role",
  })
  .refine((v) => !v.id || !v.userId || v.id.toLowerCase() === entryMemberId(v.entryId, v.role, v.userId), {
    path: ["id"],
    error: "A link's id comes from its entry, role and member",
  });
export type EntryMemberLinkInput = z.input<typeof entryMemberLinkZSchema>;
