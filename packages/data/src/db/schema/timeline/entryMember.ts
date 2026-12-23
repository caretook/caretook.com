import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { EntryRole } from "../../../domain/timeline/groupRoles";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { toEntryRole } from "../../../domain/timeline/groupRoles";
import { audits, timestamps } from "../core/columns";
import { providerSchema } from "../providers/provider";
import { timelineEntrySchema } from "./timelineEntry";

// Who an entry was with, and as what: one row per (entry, role, person). A
// person is a member (`user_id`), a saved person without an account
// (`contact_id`, a provider of a person type) or a typed name (`name`): one of them.
//
// A member's or saved person's row has a derived id (`entryPersonId`), so two
// devices that name the same one offline write the same row, and replays land
// on it. A typed name's row has a random id. Removing someone deletes the row.
//
// A saved person deleted since keeps their rows, and holds nothing.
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
);

/** The CHECK that says the same as `entryRoleZSchema`, in the database. */
export const entryRoleCheck = (name: string, column: AnyPgColumn) =>
  check(
    name,
    sql`${column} IN (${sql.raw(ENTRY_MEMBER_ROLES.map((role) => `'${role}'`).join(", "))}) OR ${column} ~ '^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`,
  );

export const ENTRY_MEMBER_LIMITS = { name: 120 } as const;

/** The namespace for a member's and a saved person's row ids (a fixed, random UUID; never change it). */
export const ENTRY_MEMBER_NAMESPACE = "438c7e68-25bc-41ac-b19c-38e8f617a750";

/** A member's row id: the version 5 UUID of its entry, role and user. Case-insensitive in the ids. */
export const entryMemberId = (entryId: string, role: EntryRole, userId: string) =>
  uuidV5(`${entryId.toLowerCase()}:${role}:${userId.toLowerCase()}`, ENTRY_MEMBER_NAMESPACE);

/** A saved person's row id, in the same namespace: `contact:` keeps it apart from any member's. */
export const entryContactId = (entryId: string, role: EntryRole, contactId: string) =>
  uuidV5(`${entryId.toLowerCase()}:${role}:contact:${contactId.toLowerCase()}`, ENTRY_MEMBER_NAMESPACE);

/** The row id a person's own id gives on an entry in a role; null for a typed name, whose row's is random. */
export const entryPersonId = (
  entryId: string,
  role: EntryRole,
  { userId, contactId }: { userId?: string | null; contactId?: string | null },
): string | null => {
  if (userId) return entryMemberId(entryId, role, userId);
  return contactId ? entryContactId(entryId, role, contactId) : null;
};

export const timelineEntryMemberSchema = pgTable(
  "timeline_entry_member",
  {
    // A member's or saved person's: `entryPersonId`. A typed name's: random.
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    role: text("role").$type<EntryRole>().notNull(),
    userId: uuid("user_id"),
    // '' once its entry was deleted.
    name: text("name"),
    // A saved person (a provider of a person type, checked by the service when put on).
    contactId: uuid("contact_id"),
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
    // NO ACTION: providers are only soft-deleted.
    foreignKey({
      name: "timeline_entry_member_contact_fk",
      columns: [t.groupId, t.contactId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }),
    entryRoleCheck("timeline_entry_member_role_check", t.role),
    check("timeline_entry_member_one_person", sql`num_nonnulls(${t.userId}, ${t.name}, ${t.contactId}) = 1`),
    // Also an entry's rows, and the FK's cascade. Typed names (a null user) may repeat.
    unique("timeline_entry_member_entry_role_user_unique").on(t.entryId, t.role, t.userId),
    unique("timeline_entry_member_entry_role_contact_unique").on(t.entryId, t.role, t.contactId),
    index("timeline_entry_member_group_contact_idx").on(t.groupId, t.contactId),
  ],
);

export type TimelineEntryMemberSchema = typeof timelineEntryMemberSchema;
export type TimelineEntryMemberSelect = InferSelectModel<TimelineEntryMemberSchema>;
export type TimelineEntryMemberInsert = Omit<InferInsertModel<TimelineEntryMemberSchema>, ProtectedField>;
export type TimelineEntryMember = TimelineEntryMemberSelect;

/**
 * Put a person on an entry: a member, a saved person or a typed name, exactly
 * one. `id`, when given (a device's upload), must be the derived one for a
 * member or a saved person. `claimed`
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
    contactId: z.uuid().nullish(),
    claimed: z.boolean().optional(),
  })
  .refine((v) => [v.userId, v.name, v.contactId].filter((one) => one != null).length === 1, {
    path: ["person"],
    error: "A link has a member, a saved person or a name",
  })
  .refine((v) => !v.claimed || v.userId != null, {
    path: ["claimed"],
    error: "Only a member can have claimed a role",
  })
  .refine((v) => !v.id || [null, v.id.toLowerCase()].includes(entryPersonId(v.entryId, v.role, v)), {
    path: ["id"],
    error: "A link's id comes from its entry, role and person",
  });
export type EntryMemberLinkInput = z.input<typeof entryMemberLinkZSchema>;
