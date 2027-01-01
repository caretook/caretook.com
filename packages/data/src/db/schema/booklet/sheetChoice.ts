import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";

import { jsonb, pgTable, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { careGroupSchema } from "../care-groups/careGroup";
import { audits, id, timestamps } from "../core/columns";
import { VITAL_TYPES } from "../timeline/vitals";

// What a group chose its printed Timeline sheet to show: one row a group, for
// everyone in it; no row is the standard sheet. How many fit together is the
// sheet map's to say (the web app's `fitsSheet`): a choice that doesn't
// prints as the standard sheet.

/** The most symptoms any sheet has squares for: three lines of six. */
export const SHEET_CHOICE_SYMPTOMS_MAX = 18;

const noneTwice = (items: readonly string[]) =>
  new Set(items.map((item) => item.toLowerCase())).size === items.length;

export const sheetChoiceZSchema = z.strictObject({
  /** The strip of 0 to 10. */
  pain: z.boolean(),
  /** The group's catalog rows (`symptom_type`), pain's not among them. In no order: the sheet has its own. */
  symptoms: z
    .array(z.uuid())
    .max(SHEET_CHOICE_SYMPTOMS_MAX)
    .refine(noneTwice, { error: "Each symptom may be there once" }),
  vitals: z.array(z.enum(VITAL_TYPES)).refine(noneTwice, { error: "Each vital may be there once" }),
});
export type SheetChoice = z.infer<typeof sheetChoiceZSchema>;

/** A save: the group's whole choice, or null for the standard sheet. */
export const sheetChoiceSaveZSchema = z.strictObject({
  groupId: z.uuid(),
  choice: sheetChoiceZSchema.nullable(),
});
export type SheetChoiceSaveInput = z.input<typeof sheetChoiceSaveZSchema>;

export const sheetChoiceSchema = pgTable(
  "sheet_choice",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    choice: jsonb("choice").$type<SheetChoice>().notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [unique("sheet_choice_group_id_unique").on(t.groupId)],
);

export type SheetChoiceSchema = typeof sheetChoiceSchema;
export type SheetChoiceSelect = InferSelectModel<SheetChoiceSchema>;
export type SheetChoiceInsert = Omit<InferInsertModel<SheetChoiceSchema>, ProtectedField>;
export type SheetChoiceRow = SheetChoiceSelect;
