import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import type { EasyTiles } from "../app-shell/easyMode";

import { boolean, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { FILE_AUDIENCES } from "../../../domain/documents/documentRules";
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { easyTilesZSchema } from "../app-shell/easyMode";

// The shared space care data belongs to: the caretakers looking after one
// care recipient (see careRecipient.ts). Access comes only from membership
// (careGroupMember.ts); the creator becomes its first owner.
export const careGroupSchema = pgTable(
  "care_group",
  {
    id: id(),
    name: text("name").notNull(),
    // How easy mode picks its four tiles (easyMode.ts); null: learned from use.
    easyTiles: jsonb("easy_tiles").$type<EasyTiles>(),
    // Members may connect their own AI assistant: off until
    // an owner turns it on (careGroupService.update); off revokes every grant.
    connectorsEnabled: boolean("connectors_enabled").notNull().default(false),
    // An owner's choice that assistants only read. Grants
    // keep their stored scope, so switching back restores writing.
    connectorsReadOnly: boolean("connectors_read_only").notNull().default(false),
    // An owner's choice that assistants may list the files their member sees and
    // look at the pictures. Off until turned on; it outlives the two above.
    connectorsFilesEnabled: boolean("connectors_files_enabled").notNull().default(false),
    // Members may opt in to titles, places and providers in their emails,
    // feed and Google calendar. Owners turn it off for
    // everyone (calendarSettingService.setDetailsAllowed); not synced.
    detailsOutsideAllowed: boolean("details_outside_allowed").notNull().default(true),
    // The audience a new profile document and a new file on an entry or a record start at
    // (defaultAudienceFor); owners and admins change them.
    documentAudience: text("document_audience", { enum: FILE_AUDIENCES }).notNull().default("writers"),
    entryFileAudience: text("entry_file_audience", { enum: FILE_AUDIENCES }).notNull().default("everyone"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    enumCheck("care_group_document_audience_check", t.documentAudience, FILE_AUDIENCES),
    enumCheck("care_group_entry_file_audience_check", t.entryFileAudience, FILE_AUDIENCES),
  ],
);

export type CareGroupSchema = typeof careGroupSchema;
export type CareGroupSelect = InferSelectModel<CareGroupSchema>;
export type CareGroupInsert = Omit<InferInsertModel<CareGroupSchema>, ProtectedField>;
export type CareGroupUpdate = Partial<CareGroupInsert>;
export type CareGroup = CareGroupSelect;

const name = z.string().trim().min(1).max(120);
const easyTiles = easyTilesZSchema.nullable();

export const careGroupSelectZSchema = /* @__PURE__ */ createSelectSchema(careGroupSchema, { easyTiles });
export const careGroupInsertZSchema = /* @__PURE__ */ createInsertSchema(careGroupSchema, {
  name,
  easyTiles,
});
export const careGroupUpdateZSchema = /* @__PURE__ */ createUpdateSchema(careGroupSchema, {
  name,
  easyTiles,
});

/** A group's name, as the web app parses it (plain zod: see careRecipientProfileZSchema, B-872). */
export const careGroupNameZSchema = z.object({ name });

/**
 * Whether `typed` names the group `name`, as deleting it asks:
 * the same words, ignoring case, spaces at either end and doubled spaces.
 * The Delete button and the server both ask it.
 */
export const confirmsGroupName = (typed: string, name: string) => {
  const plain = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return plain(name) !== "" && plain(typed) === plain(name);
};
