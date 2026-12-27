import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { foreignKey, index, pgTable, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { uuidV5 } from "../../../domain/core/uuidV5";
import { audits, timestamps } from "../core/columns";
import { timelineEntrySchema } from "./timelineEntry";

// Which events a timeline entry belongs to: one row per (entry, event), many
// to many. A reading can belong to the ER visit and to the follow-up. Built
// as `timeline_entry_todo` is, but both ends are timeline entries, always in
// the order (entry, event).
//
// The id is derived from the pair (`entryEventId`), so two devices that link
// the same pair offline write the same row, and replays land on it.
// Unlinking deletes the row; linking again writes the same id. Soft-deleting
// either end keeps the row (readers join live rows only).

/** The kinds of entry that can belong to an event. Not events themselves, nor food and drink. */
export const EVENT_LINK_KINDS = ["vital", "dose", "symptom", "note", "labResults", "paperwork"] as const;
export type EventLinkKind = (typeof EVENT_LINK_KINDS)[number];
export const canLinkToEvent = (kind: string): kind is EventLinkKind =>
  (EVENT_LINK_KINDS as readonly string[]).includes(kind);

/** The namespace for link ids (a fixed, random UUID; never change it). */
export const ENTRY_EVENT_NAMESPACE = "9d5ea6b4-1117-4ad5-9bbd-d0c9d1cd6f2c";

/** A link's id: the version 5 UUID of its entry and event ids, in that order. Case-insensitive in its inputs. */
export const entryEventId = (entryId: string, eventId: string) =>
  uuidV5(`${entryId.toLowerCase()}:${eventId.toLowerCase()}`, ENTRY_EVENT_NAMESPACE);

export const timelineEntryEventSchema = pgTable(
  "timeline_entry_event",
  {
    // Always given: entryEventId(entryId, eventId).
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    entryId: uuid("entry_id").notNull(),
    eventId: uuid("event_id").notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // Both ends must be in the link's group; a hard delete of either removes the link.
    foreignKey({
      name: "timeline_entry_event_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "timeline_entry_event_event_fk",
      columns: [t.groupId, t.eventId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    unique("timeline_entry_event_entry_event_unique").on(t.entryId, t.eventId),
    // An event's linked entries.
    index("timeline_entry_event_event_idx").on(t.eventId),
  ],
);

export type TimelineEntryEventSchema = typeof timelineEntryEventSchema;
export type TimelineEntryEventSelect = InferSelectModel<TimelineEntryEventSchema>;
export type TimelineEntryEventInsert = Omit<InferInsertModel<TimelineEntryEventSchema>, ProtectedField>;
export type TimelineEntryEvent = TimelineEntryEventSelect;

/**
 * Link an entry to an event. `id`, when given (a device's upload), must be
 * the pair's derived id.
 */
export const entryEventLinkZSchema = z
  .strictObject({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    entryId: z.uuid(),
    eventId: z.uuid(),
  })
  .refine((v) => !v.id || v.id.toLowerCase() === entryEventId(v.entryId, v.eventId), {
    path: ["id"],
    error: "A link's id comes from its entry and event",
  });
export type EntryEventLinkInput = z.input<typeof entryEventLinkZSchema>;
