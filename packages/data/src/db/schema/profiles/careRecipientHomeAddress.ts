import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { ProtectedField } from "../core/columns";

import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { careGroupSchema } from "../care-groups/careGroup";
import { careRecipientHomeSchema } from "./careRecipientHome";
import { audits, id, timestamps } from "../core/columns";
import { HOME_LIMITS } from "../../../domain/profiles/recipientHome";

// The street address and ZIP of a recipient's home, one row per home. Every
// member reads it; owners, admins and caretakers write it. It is kept off the
// home's row (City, State) because a connected assistant reads that one and
// never gets the street.

export const careRecipientHomeAddressSchema = pgTable(
  "care_recipient_home_address",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    homeId: uuid("home_id").notNull().unique(),
    // Multi-line.
    street: text("street"),
    zip: text("zip"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // The home must be the group's; deleting it (or the group) removes its address.
    foreignKey({
      name: "care_recipient_home_address_home_fk",
      columns: [t.groupId, t.homeId],
      foreignColumns: [careRecipientHomeSchema.groupId, careRecipientHomeSchema.id] as [
        AnyPgColumn,
        AnyPgColumn,
      ],
    }).onDelete("cascade"),
    index("care_recipient_home_address_group_idx").on(t.groupId),
    check(
      "care_recipient_home_address_street_length",
      sql`char_length(${t.street}) <= ${sql.raw(String(HOME_LIMITS.street))}`,
    ),
    check(
      "care_recipient_home_address_zip_length",
      sql`char_length(${t.zip}) <= ${sql.raw(String(HOME_LIMITS.zip))}`,
    ),
  ],
);

export type CareRecipientHomeAddressSchema = typeof careRecipientHomeAddressSchema;
export type CareRecipientHomeAddressSelect = InferSelectModel<CareRecipientHomeAddressSchema>;
export type CareRecipientHomeAddressInsert = Omit<
  InferInsertModel<CareRecipientHomeAddressSchema>,
  ProtectedField
>;
export type CareRecipientHomeAddress = CareRecipientHomeAddressSelect;
