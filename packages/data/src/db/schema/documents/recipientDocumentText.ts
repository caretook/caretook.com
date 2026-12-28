import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import {
  DOCUMENT_TEXT_MAX,
  FILE_AUDIENCES,
  STORED_DOCUMENT_KINDS,
} from "../../../domain/documents/documentRules";
import { audits, timestamps } from "../core/columns";
import { recipientDocumentSchema } from "./recipientDocument";

// The text read from a stored file: at most one row per file, under the
// file's own id. Apart from the file's row, so lists of files load without it.
// Written by the documents service alone, once the file is `ready`.
//
// `kind` and `audience` are the file's own, repeated here because a sync
// stream may only filter on the row it sends: joined to its file, each text
// would be a bucket of its own, and a device may hold 1,000. The foreign key
// holds them equal: a file whose audience changes takes its text's along, and
// a file deleted for good takes its text with it.

export const recipientDocumentTextSchema = pgTable(
  "recipient_document_text",
  {
    // The file's id.
    id: uuid("id").primaryKey(),
    groupId: uuid("group_id").notNull(),
    kind: text("kind", { enum: STORED_DOCUMENT_KINDS }).notNull(),
    audience: text("audience", { enum: FILE_AUDIENCES }).notNull(),
    text: text("text").notNull(),
    // The file's pages, and how many of them were read; both null for a picture.
    pages: integer("pages"),
    pagesRead: integer("pages_read"),
    // Whether the text stops at DOCUMENT_TEXT_MAX, short of what was read.
    cut: boolean("cut").notNull().default(false),
    ...timestamps,
    ...audits,
  },
  (t) => [
    foreignKey({
      name: "recipient_document_text_document_fk",
      columns: [t.groupId, t.id, t.kind, t.audience],
      foreignColumns: [
        recipientDocumentSchema.groupId,
        recipientDocumentSchema.id,
        recipientDocumentSchema.kind,
        recipientDocumentSchema.audience,
      ],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    index("recipient_document_text_group_idx").on(t.groupId),
    check(
      "recipient_document_text_text_check",
      sql`char_length(${t.text}) BETWEEN 1 AND ${sql.raw(String(DOCUMENT_TEXT_MAX))}`,
    ),
    check(
      "recipient_document_text_pages_check",
      sql`(${t.pages} IS NULL) = (${t.pagesRead} IS NULL) AND (${t.pages} IS NULL OR ${t.pagesRead} BETWEEN 1 AND ${t.pages})`,
    ),
  ],
);

export type RecipientDocumentTextSchema = typeof recipientDocumentTextSchema;
export type RecipientDocumentTextSelect = InferSelectModel<RecipientDocumentTextSchema>;
export type RecipientDocumentTextInsert = Omit<InferInsertModel<RecipientDocumentTextSchema>, ProtectedField>;
export type RecipientDocumentText = RecipientDocumentTextSelect;
