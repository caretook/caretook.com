import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, timestamps } from "../core/columns";

// A care group's own roles, beside the built-in ones: one row per role a
// writer added. A person or need in one stores `customRole(id)` as its role.
// The id is derived from the group and the folded name (`groupRoleId`), so
// devices adding the same name offline write one row, and a name is one role.
// Nothing updates or removes a row; deleting the group removes them.

export const GROUP_ROLE_LIMITS = { name: 40 } as const;

/** The namespace for a group role's ids (a fixed, random UUID; never change it). */
export const GROUP_ROLE_NAMESPACE = "5c4a9ddd-00c0-4a4e-ac01-f88342547086";

/** A name as stored and shown: trimmed, with runs of spaces made one. */
export const roleName = (name: string) => name.trim().replace(/\s+/g, " ");

/** What makes two names one role: case and spaces only. */
export const roleKey = (name: string) => roleName(name).toLocaleLowerCase("en-US");

/** A role's row id: the version 5 UUID of its group and key. Case-insensitive in the group id. */
export const groupRoleId = (groupId: string, name: string) =>
  uuidV5(`${groupId.toLowerCase()}:${roleKey(name)}`, GROUP_ROLE_NAMESPACE);

export const groupRoleSchema = pgTable(
  "group_role",
  {
    // Always given: groupRoleId(groupId, name).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    // The first spelling.
    name: text("name").notNull(),
    ...timestamps,
    ...audits,
  },
  // The group's roles, and the FK's cascade.
  (t) => [index("group_role_group_idx").on(t.groupId)],
);

export type GroupRoleSchema = typeof groupRoleSchema;
export type GroupRoleSelect = InferSelectModel<GroupRoleSchema>;
export type GroupRoleInsert = Omit<InferInsertModel<GroupRoleSchema>, ProtectedField>;
export type GroupRole = GroupRoleSelect;

/**
 * Add a role to a group. `id`, when given (a device's upload), must be the one
 * derived from the group and the name.
 */
export const groupRoleAddZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    name: z.string().transform(roleName).pipe(z.string().min(1).max(GROUP_ROLE_LIMITS.name)),
  })
  .refine((v) => !v.id || v.id.toLowerCase() === groupRoleId(v.groupId, v.name), {
    path: ["id"],
    error: "The id must be the one derived from the group and the name",
  });
export type GroupRoleAddInput = z.input<typeof groupRoleAddZSchema>;
