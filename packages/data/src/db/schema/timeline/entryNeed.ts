import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { EntryRole } from "../../../domain/timeline/groupRoles";
import type { ProtectedField } from "../core/columns";

import { foreignKey, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { audits, enumCheck, timestamps } from "../core/columns";
import { ENTRY_MEMBER_ROLES } from "./entryMember";
import { timelineEntrySchema } from "./timelineEntry";

// The roles an event needs someone in: one row per (entry, role), with a
// derived id (`entryNeedId`), so two devices that mark the same need offline
// write the same row. Unmarking deletes the row. Whether a need is still open
// is worked out from the entry's people (`openRoles`), never stored.

/** The namespace for a need's row ids (a fixed, random UUID; never change it). */
export const ENTRY_NEED_NAMESPACE = "f85e14fc-33b6-463d-be25-ab4efd142797";

/** A need's row id: the version 5 UUID of its entry and role. Case-insensitive in the id. */
export const entryNeedId = (entryId: string, role: EntryRole) =>
  uuidV5(`${entryId.toLowerCase()}:${role}`, ENTRY_NEED_NAMESPACE);

export const timelineEntryNeedSchema = pgTable(
  "timeline_entry_need",
  {
    // entryNeedId(entryId, role).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    role: text("role", { enum: ENTRY_MEMBER_ROLES }).notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The entry must be in the row's group; a hard delete of it removes the row.
    foreignKey({
      name: "timeline_entry_need_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    enumCheck("timeline_entry_need_role_check", t.role, ENTRY_MEMBER_ROLES),
    // Also an entry's rows, and the FK's cascade.
    unique("timeline_entry_need_entry_role_unique").on(t.entryId, t.role),
  ],
);

export type TimelineEntryNeedSchema = typeof timelineEntryNeedSchema;
export type TimelineEntryNeedSelect = InferSelectModel<TimelineEntryNeedSchema>;
export type TimelineEntryNeedInsert = Omit<InferInsertModel<TimelineEntryNeedSchema>, ProtectedField>;
export type TimelineEntryNeed = TimelineEntryNeedSelect;

/** Mark a role as needed on an event. `id`, when given (a device's upload), must be the derived one. */
export const entryNeedZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    entryId: z.uuid(),
    role: z.enum(ENTRY_MEMBER_ROLES),
  })
  .refine((v) => !v.id || v.id.toLowerCase() === entryNeedId(v.entryId, v.role), {
    path: ["id"],
    error: "A need's id comes from its entry and role",
  });
export type EntryNeedInput = z.input<typeof entryNeedZSchema>;
