import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { foldText, singleSpaced } from "../../../domain/core/foldText";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, enumCheck, timestamps } from "../core/columns";
import { timelineEntrySchema } from "./timelineEntry";

// A care group's own roles, beside the built-in ones: one row per role a
// writer added. A person or need in one stores `customRole(id)` as its role.
// The group's catalog is the rows with neither `entry_id` nor `builtin`: the
// id is derived from the group and the folded name (`groupRoleId`), so
// devices adding the same name offline write one row, and a name is one role.
//
// A row with `entry_id` set is a role for that entry alone (here-only): its
// id is derived from the group, the entry and the folded name
// (`hereOnlyRoleId`), so it never meets the catalog's role of that name. It
// is never renamed or hidden; the entry's soft delete blanks its name
// (`ENTRY_CHILD_SCRUBS`), and its hard delete removes the row.
//
// A row with `builtin` set isn't a role: it stands for that built-in in the
// group and only carries whether it's hidden (`builtInRoleRowId`). A catalog
// row's `name` and `hidden` may change; nothing removes a row but deleting
// the group (or a here-only row's entry).

export const GROUP_ROLE_LIMITS = { name: 40 } as const;

/** The namespace for a group role's ids (a fixed, random UUID; never change it). */
export const GROUP_ROLE_NAMESPACE = "5c4a9ddd-00c0-4a4e-ac01-f88342547086";

/** A name as stored and shown: trimmed, with runs of spaces made one. */
export const roleName = (name: string) => singleSpaced(name);

/** What makes two names one role: case and spaces only. */
export const roleKey = (name: string) => foldText(name);

/** A role's row id: the version 5 UUID of its group and key. Case-insensitive in the group id. */
export const groupRoleId = (groupId: string, name: string) =>
  uuidV5(`${groupId.toLowerCase()}:${roleKey(name)}`, GROUP_ROLE_NAMESPACE);

/**
 * A here-only role's row id: the version 5 UUID of its group, entry and key.
 * Case-insensitive in the ids. A catalog key follows the group id and a
 * colon; this one follows it and a `#`, so the two never meet.
 */
export const hereOnlyRoleId = (groupId: string, entryId: string, name: string) =>
  uuidV5(`${groupId.toLowerCase()}#${entryId.toLowerCase()}:${roleKey(name)}`, GROUP_ROLE_NAMESPACE);

/** The built-ins a group may hide, by their word. */
export const HIDEABLE_BUILT_IN_ROLES = ["going", "driver", "phoneSupport"] as const;
export type HideableBuiltInRole = (typeof HIDEABLE_BUILT_IN_ROLES)[number];

/**
 * A built-in's row id in a group: the version 5 UUID of the group and the
 * word, under a key no name can produce (a name's key follows the group id
 * and a colon; this one follows it and a slash).
 */
export const builtInRoleRowId = (groupId: string, word: HideableBuiltInRole) =>
  uuidV5(`${groupId.toLowerCase()}/builtin/${word}`, GROUP_ROLE_NAMESPACE);

export const groupRoleSchema = pgTable(
  "group_role",
  {
    // Always given: groupRoleId(groupId, name), hereOnlyRoleId(groupId, entryId, name),
    // or builtInRoleRowId(groupId, builtin).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    // The first spelling, or the last rename. A built-in's row: its English label.
    // A here-only row's: '' once its entry was deleted.
    name: text("name").notNull(),
    // Set: a role for this entry alone, never offered on another.
    entryId: uuid("entry_id"),
    // No longer offered when picking a role; kept on the entries that have it.
    hidden: boolean("hidden").notNull().default(false),
    // Set: the row stands for this built-in in the group.
    builtin: text("builtin", { enum: HIDEABLE_BUILT_IN_ROLES }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The group's roles, and the FK's cascade.
    index("group_role_group_idx").on(t.groupId),
    // An entry's here-only roles, and the FK's cascade.
    index("group_role_entry_idx").on(t.entryId),
    // The entry must be in the row's group; a hard delete of it removes the row.
    foreignKey({
      name: "group_role_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    enumCheck("group_role_builtin_check", t.builtin, HIDEABLE_BUILT_IN_ROLES),
    check("group_role_entry_or_builtin", sql`${t.entryId} IS NULL OR ${t.builtin} IS NULL`),
  ],
);

export type GroupRoleSchema = typeof groupRoleSchema;
export type GroupRoleSelect = InferSelectModel<GroupRoleSchema>;
export type GroupRoleInsert = Omit<InferInsertModel<GroupRoleSchema>, ProtectedField>;
export type GroupRole = GroupRoleSelect;

/**
 * Add a role to a group's catalog, or, with `entryId`, to that entry alone.
 * `id`, when given (a device's upload), must be the one derived from the
 * group and the name (`groupRoleId`), and the entry for a here-only one
 * (`hereOnlyRoleId`).
 */
export const groupRoleAddZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    entryId: z.uuid().nullish(),
    name: z.string().transform(roleName).pipe(z.string().min(1).max(GROUP_ROLE_LIMITS.name)),
  })
  .refine(
    (v) =>
      !v.id ||
      v.id.toLowerCase() ===
        (v.entryId ? hereOnlyRoleId(v.groupId, v.entryId, v.name) : groupRoleId(v.groupId, v.name)),
    { path: ["id"], error: "The id must be the one derived from the group and the name" },
  );
export type GroupRoleAddInput = z.input<typeof groupRoleAddZSchema>;

/** Rename one of a group's own roles: its id stays, the name is stored as `roleName` gives it. */
export const groupRoleRenameZSchema = z.strictObject({
  id: z.uuid(),
  groupId: z.uuid(),
  name: z.string().transform(roleName).pipe(z.string().min(1).max(GROUP_ROLE_LIMITS.name)),
});
export type GroupRoleRenameInput = z.input<typeof groupRoleRenameZSchema>;

/**
 * Hide or show a role in a group: one of its own (no `builtin`), or a
 * built-in, whose row's id must be `builtInRoleRowId(groupId, builtin)`.
 */
export const groupRoleSetHiddenZSchema = z
  .strictObject({
    id: z.uuid(),
    groupId: z.uuid(),
    builtin: z.enum(HIDEABLE_BUILT_IN_ROLES).nullish(),
    hidden: z.boolean(),
  })
  .refine((v) => !v.builtin || v.id.toLowerCase() === builtInRoleRowId(v.groupId, v.builtin), {
    path: ["id"],
    error: "The id must be the built-in's row id in the group",
  });
export type GroupRoleSetHiddenInput = z.input<typeof groupRoleSetHiddenZSchema>;
