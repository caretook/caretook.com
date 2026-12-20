import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";
import type { SharedField } from "./memberContactShare";

import { index, jsonb, pgTable, uuid } from "drizzle-orm/pg-core";
import { careGroupSchema } from "../care-groups/careGroup";
import { careGroupMemberSchema } from "../care-groups/careGroupMember";
import { audits, timestamps } from "../core/columns";

// The details of a membership that someone else set for the group and that
// differed from the member's account, until the member answers (profiles). Its
// id is the membership's, and it goes with it. The member's alone: an open
// detail tells that their account holds another value, so it's never synced,
// exported or returned to anyone else. A table of its own because every column
// of a synced table reaches the sync service.
export const memberContactNoticeSchema = pgTable(
  "member_contact_notice",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => careGroupMemberSchema.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    fields: jsonb("fields").$type<SharedField[]>().notNull(),
    ...timestamps,
    ...audits,
  },
  (t) => [index("member_contact_notice_group_idx").on(t.groupId)],
);

export type MemberContactNoticeSchema = typeof memberContactNoticeSchema;
export type MemberContactNoticeSelect = InferSelectModel<MemberContactNoticeSchema>;
export type MemberContactNoticeInsert = Omit<InferInsertModel<MemberContactNoticeSchema>, ProtectedField>;
export type MemberContactNotice = MemberContactNoticeSelect;
