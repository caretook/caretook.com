import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, id, timestamps } from "../core/columns";

// One import a member's assistant ran into a care group, over one call or
// several: the records it added are the import keys that name it
// (connector_import_key.import_id). It belongs to the group: only the
// group's deletion removes it.
//
// Written and read only by the system. Not synced.
export const connectorImportSchema = pgTable(
  "connector_import",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    // The member who ran it. No foreign key, as with audits: the row is the
    // group's, and outlives the member's account.
    importedBy: uuid("imported_by").notNull(),
    // The assistant's name then, as its connection stores it (connectorClientName).
    clientName: text("client_name").notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [index("connector_import_group_created_idx").on(t.groupId, t.createdAt)],
);

export type ConnectorImportSchema = typeof connectorImportSchema;
export type ConnectorImportSelect = InferSelectModel<ConnectorImportSchema>;
export type ConnectorImportInsert = Omit<InferInsertModel<ConnectorImportSchema>, ProtectedField>;
export type ConnectorImport = ConnectorImportSelect;
