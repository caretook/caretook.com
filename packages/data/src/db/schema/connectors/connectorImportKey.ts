import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { connectorImportSchema } from "./connectorImport";

/** The kinds of record a member's assistant may import, each by its own tool. */
export const CONNECTOR_IMPORT_KINDS = [
  "note",
  "event",
  "todo",
  "condition",
  "provider",
  "allergy",
  "medication",
  "nutrition",
  "labResults",
  "vitals",
  "symptom",
  "dose",
  "outsideContact",
  "carePeriod",
  "medTime",
] as const;
export type ConnectorImportKind = (typeof CONNECTOR_IMPORT_KINDS)[number];

/** The longest external id the id map stores (the column's check). */
export const CONNECTOR_IMPORT_EXTERNAL_ID_MAX = 200;

/** The most records one import adds, over all its calls. */
export const CONNECTOR_IMPORT_RECORDS_MAX = 1000;

/** How many days from its first call an import can be undone, and so joined by a later call. */
export const CONNECTOR_IMPORT_UNDO_DAYS = 30;

// The id map of a connector import: the id an assistant gave a record
// (kept as written), per care group and kind, and the record it added or
// found. A re-run that names a known id adds nothing and answers with the
// record. A key belongs to the group, whoever imported it: a member's
// account deletion leaves it (its audits name the system, which writes
// every key), and only the group's deletion removes it.
//
// Written only by the system, in the same savepoint as its record. Not
// synced, and no member reads it.
export const connectorImportKeySchema = pgTable(
  "connector_import_key",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: CONNECTOR_IMPORT_KINDS }).notNull(),
    externalId: text("external_id").notNull(),
    // The record's own id; not a foreign key, since it names a row of the kind's table.
    recordId: uuid("record_id").notNull(),
    // The import that added the record. Null: not added by an import we can
    // undo (the record was already there, or the key is older than imports' ids).
    importId: uuid("import_id").references(() => connectorImportSchema.id, { onDelete: "set null" }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // One key per group, kind and id: the index decides two racing runs.
    uniqueIndex("connector_import_key_unique").on(t.groupId, t.kind, t.externalId),
    index("connector_import_key_import_idx").on(t.importId),
    enumCheck("connector_import_key_kind_check", t.kind, CONNECTOR_IMPORT_KINDS),
    check(
      "connector_import_key_external_id_check",
      sql`char_length(${t.externalId}) BETWEEN 1 AND ${sql.raw(String(CONNECTOR_IMPORT_EXTERNAL_ID_MAX))}`,
    ),
  ],
);

export type ConnectorImportKeySchema = typeof connectorImportKeySchema;
export type ConnectorImportKeySelect = InferSelectModel<ConnectorImportKeySchema>;
export type ConnectorImportKeyInsert = Omit<InferInsertModel<ConnectorImportKeySchema>, ProtectedField>;
export type ConnectorImportKey = ConnectorImportKeySelect;
