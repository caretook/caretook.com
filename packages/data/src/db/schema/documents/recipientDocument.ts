import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  DISTURBING_REASON_MAX,
  DOCUMENT_MIMES,
  ENTRY_FILE_KIND,
  FILE_AUDIENCES,
  IMAGE_MIMES,
  STORED_DOCUMENT_KINDS,
} from "../../../domain/documents/documentRules";
import { careGroupSchema } from "../care-groups/careGroup";
import { careRecipientSchema } from "../profiles/careRecipient";
import { timelineEntrySchema } from "../timeline/timelineEntry";
import { audits, enumCheck, id, timestamps } from "../core/columns";

// The care recipient's documents: an ID, an insurance card, a DNR or advance
// directive, or another paper on the profile, or a file on a note or event
// (kind `entry`, with its `entryId`). The bytes live in the file store, sealed on the
// device with a random key per file; the row holds that key wrapped by the
// group's key, and the store's keys (random ids, nothing about the file).

const timestampColumn = (name: string) =>
  timestamp(name, { precision: 3, mode: "string", withTimezone: true });

/**
 * A group's file key, wrapped by the key service. Server only: never
 * published or synced. Deleting the group deletes it, and with it every way
 * to read the group's files.
 */
export const groupFileKeySchema = pgTable("group_file_key", {
  groupId: uuid("group_id")
    .primaryKey()
    .references(() => careGroupSchema.id, { onDelete: "cascade" }),
  wrappedKey: text("wrapped_key").notNull(),
  createdAt: timestampColumn("created_at").defaultNow().notNull(),
});

export type GroupFileKeySchema = typeof groupFileKeySchema;
export type GroupFileKey = InferSelectModel<GroupFileKeySchema>;

/** `pending` between the upload links and the confirm; `ready` once both objects are stored. */
export const DOCUMENT_STATES = ["pending", "ready"] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export const DOCUMENT_NAME_MAX = 200;

export const recipientDocumentSchema = pgTable(
  "recipient_document",
  {
    // Made on the device: the file is sealed with it before the row exists.
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id").notNull(),
    kind: text("kind", { enum: STORED_DOCUMENT_KINDS }).notNull(),
    // The note or event a file of kind `entry` is on; null for the profile's kinds.
    entryId: uuid("entry_id"),
    // "Medicare card", "DNR 2026".
    name: text("name").notNull(),
    mime: text("mime", { enum: DOCUMENT_MIMES }).notNull(),
    // The sealed sizes, as declared and checked against the store on confirm.
    fileBytes: integer("file_bytes").notNull(),
    previewBytes: integer("preview_bytes"),
    // Random storage keys, made by the server.
    fileKey: text("file_key").notNull(),
    previewKey: text("preview_key"),
    // The file's key, wrapped by the group's key on the device.
    wrappedKey: text("wrapped_key").notNull(),
    state: text("state", { enum: DOCUMENT_STATES }).notNull().default("pending"),
    // Set: the picture is disturbing, and this is why ("Wound before cleaning"); null: not marked.
    disturbingReason: text("disturbing_reason"),
    // Who among the group's members sees the file, beyond its kind's rule (fileVisibleTo).
    audience: text("audience", { enum: FILE_AUDIENCES }).notNull().default("everyone"),
    // The id the file and preview were sealed under (`FILE_AAD`, `PREVIEW_AAD`); null: the
    // document's own. No foreign key: the row it names may be removed first.
    sealedAs: uuid("sealed_as"),
    deletedAt: timestampColumn("deleted_at"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    unique("recipient_document_group_id_id_unique").on(t.groupId, t.id),
    // The recipient must belong to the document's group (NO ACTION, like recipient_condition).
    foreignKey({
      name: "recipient_document_recipient_fk",
      columns: [t.groupId, t.recipientId],
      foreignColumns: [careRecipientSchema.groupId, careRecipientSchema.id],
    }),
    // The entry is in the document's group; a hard delete takes its files with it.
    foreignKey({
      name: "recipient_document_entry_fk",
      columns: [t.groupId, t.entryId],
      foreignColumns: [timelineEntrySchema.groupId, timelineEntrySchema.id],
    }).onDelete("cascade"),
    index("recipient_document_group_idx").on(t.groupId),
    index("recipient_document_entry_idx").on(t.entryId),
    // The person's usage counts the bytes they added, across groups.
    index("recipient_document_created_by_idx").on(t.createdBy),
    enumCheck("recipient_document_kind_check", t.kind, STORED_DOCUMENT_KINDS),
    // An entry's file has its entry, and only an entry's file has one.
    check(
      "recipient_document_entry_check",
      sql`(${t.kind} = ${sql.raw(`'${ENTRY_FILE_KIND}'`)}) = (${t.entryId} IS NOT NULL)`,
    ),
    enumCheck("recipient_document_mime_check", t.mime, DOCUMENT_MIMES),
    enumCheck("recipient_document_state_check", t.state, DOCUMENT_STATES),
    enumCheck("recipient_document_audience_check", t.audience, FILE_AUDIENCES),
    check(
      "recipient_document_name_check",
      sql`char_length(${t.name}) BETWEEN 1 AND ${sql.raw(String(DOCUMENT_NAME_MAX))}`,
    ),
    check(
      "recipient_document_bytes_check",
      sql`${t.fileBytes} > 0 AND (${t.previewBytes} IS NULL OR ${t.previewBytes} > 0)`,
    ),
    // A preview has both its key and its size, or neither.
    check("recipient_document_preview_check", sql`(${t.previewKey} IS NULL) = (${t.previewBytes} IS NULL)`),
    // A disturbing mark's reason is 1 to DISTURBING_REASON_MAX characters, and only on a picture.
    check(
      "recipient_document_disturbing_check",
      sql`${t.disturbingReason} IS NULL OR (char_length(${t.disturbingReason}) BETWEEN 1 AND ${sql.raw(String(DISTURBING_REASON_MAX))} AND ${t.mime} IN (${sql.raw(IMAGE_MIMES.map((m) => `'${m}'`).join(", "))}))`,
    ),
  ],
);

export type RecipientDocumentSchema = typeof recipientDocumentSchema;
export type RecipientDocumentSelect = InferSelectModel<RecipientDocumentSchema>;
export type RecipientDocumentInsert = Omit<InferInsertModel<RecipientDocumentSchema>, ProtectedField>;
export type RecipientDocumentUpdate = Partial<RecipientDocumentInsert>;
export type RecipientDocument = RecipientDocumentSelect;
