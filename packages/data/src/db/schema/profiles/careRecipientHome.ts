import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { careGroupSchema } from "../care-groups/careGroup";
import { careRecipientSchema } from "./careRecipient";
import { audits, id, timestamps } from "../core/columns";
import { HOME_LIMITS } from "../../../domain/profiles/recipientHome";

// Where the recipient lives: their City, State. One row per recipient for now
// (unique on the recipient). Every member reads it; writers write it. The
// time zone that applies now stays on `care_recipient.time_zone`.

export const careRecipientHomeSchema = pgTable(
  "care_recipient_home",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id").notNull(),
    city: text("city"),
    state: text("state"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The recipient must be the group's; deleting it (or the group) removes its home.
    foreignKey({
      name: "care_recipient_home_recipient_fk",
      columns: [t.groupId, t.recipientId],
      foreignColumns: [careRecipientSchema.groupId, careRecipientSchema.id] as [AnyPgColumn, AnyPgColumn],
    }).onDelete("cascade"),
    uniqueIndex("care_recipient_home_recipient_unique").on(t.recipientId),
    // The target of the address's (group_id, home_id) foreign key.
    unique("care_recipient_home_group_id_id_unique").on(t.groupId, t.id),
    index("care_recipient_home_group_idx").on(t.groupId),
    check(
      "care_recipient_home_city_length",
      sql`char_length(${t.city}) <= ${sql.raw(String(HOME_LIMITS.city))}`,
    ),
    check(
      "care_recipient_home_state_length",
      sql`char_length(${t.state}) <= ${sql.raw(String(HOME_LIMITS.state))}`,
    ),
  ],
);

export type CareRecipientHomeSchema = typeof careRecipientHomeSchema;
export type CareRecipientHomeSelect = InferSelectModel<CareRecipientHomeSchema>;
export type CareRecipientHomeInsert = Omit<InferInsertModel<CareRecipientHomeSchema>, ProtectedField>;
export type CareRecipientHome = CareRecipientHomeSelect;
