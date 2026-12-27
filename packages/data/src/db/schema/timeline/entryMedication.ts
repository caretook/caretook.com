import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { foreignKey, index, pgTable, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { audits, timestamps } from "../core/columns";
import { medicationSchema } from "../medications/medication";
import { timelineEntrySchema } from "./timelineEntry";

// Which medications a paper names: one row per (entry, medication), many to
// many. Discharge papers can name five medications, and a medication can be
// on the papers of two stays. Built as `timeline_entry_event` is, with a
// medication at the other end; the entry is always of kind `paperwork`.
//
// The id is derived from the pair (`entryMedicationId`), so two devices that
// link the same pair offline write the same row, and replays land on it.
// Unlinking deletes the row; linking again writes the same id. Soft-deleting
// either end keeps the row (readers join live rows only).

/** The namespace for link ids (a fixed, random UUID; never change it). */
export const ENTRY_MEDICATION_NAMESPACE = "5589c047-d3e0-4172-ba52-2f9e0cd2405f";

/** A link's id: the version 5 UUID of its entry and medication ids, in that order. Case-insensitive in its inputs. */
export const entryMedicationId = (entryId: string, medicationId: string) =>
  uuidV5(`${entryId.toLowerCase()}:${medicationId.toLowerCase()}`, ENTRY_MEDICATION_NAMESPACE);

export const timelineEntryMedicationSchema = pgTable(
  "timeline_entry_medication",
  {
    // Always given: entryMedicationId(entryId, medicationId).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    medicationId: uuid("medication_id").notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // Both ends must be in the link's group; a hard delete of either removes the link.
    foreignKey({
      name: "timeline_entry_medication_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "timeline_entry_medication_medication_fk",
      columns: [t.groupId, t.medicationId],
      foreignColumns: [medicationSchema.groupId, medicationSchema.id],
    }).onDelete("cascade"),
    unique("timeline_entry_medication_entry_medication_unique").on(t.entryId, t.medicationId),
    // A medication's papers.
    index("timeline_entry_medication_medication_idx").on(t.medicationId),
  ],
);

export type TimelineEntryMedicationSchema = typeof timelineEntryMedicationSchema;
export type TimelineEntryMedicationSelect = InferSelectModel<TimelineEntryMedicationSchema>;
export type TimelineEntryMedicationInsert = Omit<
  InferInsertModel<TimelineEntryMedicationSchema>,
  ProtectedField
>;
export type TimelineEntryMedication = TimelineEntryMedicationSelect;

/**
 * Link a paper to a medication. `id`, when given (a device's upload), must be
 * the pair's derived id.
 */
export const entryMedicationLinkZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    entryId: z.uuid(),
    medicationId: z.uuid(),
  })
  .refine((v) => !v.id || v.id.toLowerCase() === entryMedicationId(v.entryId, v.medicationId), {
    path: ["id"],
    error: "A link's id comes from its entry and medication",
  });
export type EntryMedicationLinkInput = z.input<typeof entryMedicationLinkZSchema>;
