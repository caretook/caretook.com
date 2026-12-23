import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { ProtectedField } from "../core/columns";
import type { ContactPhone } from "../core/contactFields";

import { foreignKey, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { careGroupMemberSchema } from "../care-groups/careGroupMember";
import { audits, id, timestamps } from "../core/columns";
import {
  CONTACT_LIMITS,
  contactPhonesZSchema,
  optionalAddressZSchema,
  optionalEmailZSchema,
  optionalTextZSchema,
} from "../core/contactFields";
import { SHARED_FIELDS } from "../../../domain/profiles/profileVisibility";

// The contact details one care group sees for one member (profiles): per
// detail, the group's own value, else the account's when the member shows it
// (`sharedContact`), else null. A projection of the membership and
// `user_contact`, written only by memberSharingService, in the same
// transaction as any change to either; deleted with the membership (the
// cascading FK), so leaving really leaves. Its id is the membership's id.
//
// It syncs to every member of the group, so the streams never touch
// `user_contact` or co-members' `user` rows for contact details.

export type SharedField = (typeof SHARED_FIELDS)[number];

export const memberContactShareSchema = pgTable(
  "member_contact_share",
  {
    id: id(),
    groupId: uuid("group_id").notNull(),
    userId: uuid("user_id").notNull(),
    // Null when there is none, or the group may not see it.
    phones: jsonb("phones").$type<ContactPhone[]>(),
    email: text("email"),
    address: text("address"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    unique("member_contact_share_group_user_unique").on(t.groupId, t.userId),
    foreignKey({
      name: "member_contact_share_member_fk",
      columns: [t.groupId, t.userId],
      foreignColumns: [careGroupMemberSchema.groupId, careGroupMemberSchema.userId] as [
        AnyPgColumn,
        AnyPgColumn,
      ],
    }).onDelete("cascade"),
  ],
);

export type MemberContactShareSchema = typeof memberContactShareSchema;
export type MemberContactShareSelect = InferSelectModel<MemberContactShareSchema>;
export type MemberContactShareInsert = Omit<InferInsertModel<MemberContactShareSchema>, ProtectedField>;
export type MemberContactShare = MemberContactShareSelect;

/**
 * A member's details for one group: how they're related to the recipient, and
 * the group's own phones, email and address for them. Fields left out keep
 * their value; empty clears (and the group sees the account's where it's ticked).
 */
export const memberDetailsZSchema = z.strictObject({
  relationship: optionalTextZSchema(CONTACT_LIMITS.relationship).optional(),
  phones: contactPhonesZSchema.optional(),
  email: optionalEmailZSchema.optional(),
  address: optionalAddressZSchema.optional(),
});
export type MemberDetailsInput = z.input<typeof memberDetailsZSchema>;

/** Which of a member's account details one group sees, as they ticked them: the whole choice. */
export const sharedFieldsZSchema = z.array(z.enum(SHARED_FIELDS)).max(SHARED_FIELDS.length);

/**
 * A member's answer to a group detail that differs from their account's:
 * `account` shows the account's in the group, `copy` writes the group's to the
 * account, `leave` keeps both. `groupValue` is the value they were shown.
 */
export const contactNoticeAnswerZSchema = z.strictObject({
  field: z.enum(SHARED_FIELDS),
  choice: z.enum(["account", "copy", "leave"]),
  groupValue: z.union([contactPhonesZSchema, z.string().max(CONTACT_LIMITS.address)]),
});
export type ContactNoticeAnswer = z.input<typeof contactNoticeAnswerZSchema>;
