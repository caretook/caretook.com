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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-zod";
import { z } from "zod";
import { GROUP_ROLE_NAMES } from "../../../constants/roles";
import { careGroupSchema } from "./careGroup";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { INVITE_KINDS, LINK_ROLES } from "./inviteRules";
import { LANGUAGES } from "../app-shell/language";
import { EMAIL_KEY_SQL } from "../auth/emailKey";
import { userSchema } from "../auth/user";
import { providerSchema } from "../providers/provider";

export const INVITE_STATUSES = ["pending", "accepted", "declined", "revoked"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

// An invitation to join a care group with a given role. The raw token is
// shown once (in the invite link); only its SHA-256 hash is stored. The
// inviter is `createdBy`. Expiry is checked on accept, so an expired invite
// can still read as "pending" (`inviteState` in inviteRules.ts says which).
//
// `kind` is `email` (sent to one address, which must match the account that
// accepts it) or `link` (shared by hand). An email invite
// records who confirmed the care recipient agreed to share with this person
// (`consent_attested_by`/`_at`, with the consent version they saw).
export const careGroupInviteSchema = pgTable(
  "care_group_invite",
  {
    id: id(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => careGroupSchema.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: INVITE_KINDS }).notNull().default("email"),
    // Required for email invites, null for links.
    email: text("email"),
    role: text("role", { enum: GROUP_ROLE_NAMES }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    // Links only: the raw token, encrypted with INVITE_LINK_KEY (AES-GCM), so
    // owners and admins can copy an active link again. Email invites keep
    // only the hash. Never leaves the model layer.
    tokenCiphertext: text("token_ciphertext"),
    status: text("status", { enum: INVITE_STATUSES }).notNull().default("pending"),
    expiresAt: timestamp("expires_at", { precision: 3, mode: "string", withTimezone: true }).notNull(),
    acceptedBy: uuid("accepted_by").references(() => userSchema.id, { onDelete: "set null" }),
    respondedAt: timestamp("responded_at", { precision: 3, mode: "string", withTimezone: true }),
    // A link's limit (null: no limit) and how many people have used it.
    maxUses: integer("max_uses"),
    useCount: integer("use_count").notNull().default(0),
    consentAttestedBy: uuid("consent_attested_by").references(() => userSchema.id, { onDelete: "set null" }),
    consentAttestedAt: timestamp("consent_attested_at", { precision: 3, mode: "string", withTimezone: true }),
    consentVersion: text("consent_version"),
    // Email invites: the language the inviter chose for the invitee, which
    // writes the email (when the address has no saved language) and starts a
    // new account in it. Null: as before, the account's own or English.
    language: text("language", { enum: LANGUAGES }),
    // The saved person it was made for: joining by it links them (`provider.member_user_id`), if they
    // are still there and not linked. A link with one is good for one use.
    contactId: uuid("contact_id"),
    ...timestamps,
    ...audits,
  },
  (t) => [
    // NO ACTION: providers are only soft-deleted.
    foreignKey({
      name: "care_group_invite_contact_fk",
      columns: [t.groupId, t.contactId],
      foreignColumns: [providerSchema.groupId, providerSchema.id],
    }),
    index("care_group_invite_contact_idx").on(t.groupId, t.contactId),
    // One open invite per email per group.
    uniqueIndex("care_group_invite_pending_unique")
      .on(t.groupId, t.email)
      .where(sql`${t.status} = 'pending'`),
    index("care_group_invite_email_idx").on(t.email),
    // An account's deletion finds its invites by inbox key (a bare expression needs its parentheses).
    index("care_group_invite_email_key_idx").on(sql`(${EMAIL_KEY_SQL(t.email)})`),
    enumCheck("care_group_invite_role_check", t.role, GROUP_ROLE_NAMES),
    enumCheck("care_group_invite_status_check", t.status, INVITE_STATUSES),
    enumCheck("care_group_invite_kind_check", t.kind, INVITE_KINDS),
    enumCheck("care_group_invite_language_check", t.language, LANGUAGES),
    // An email invite names its address and records the inviter's attestation.
    // A link never makes an owner or admin.
    check(
      "care_group_invite_link_role_check",
      sql`${t.kind} <> 'link' OR ${t.role} IN (${sql.raw(LINK_ROLES.map((r) => `'${r}'`).join(", "))})`,
    ),
    check(
      "care_group_invite_email_check",
      sql`${t.kind} <> 'email' OR (${t.email} IS NOT NULL AND ${t.consentAttestedAt} IS NOT NULL)`,
    ),
  ],
);

export type CareGroupInviteSchema = typeof careGroupInviteSchema;
export type CareGroupInviteSelect = InferSelectModel<CareGroupInviteSchema>;
export type CareGroupInviteInsert = Omit<InferInsertModel<CareGroupInviteSchema>, ProtectedField>;
export type CareGroupInviteUpdate = Partial<CareGroupInviteInsert>;
export type CareGroupInvite = CareGroupInviteSelect;

export const careGroupInviteSelectZSchema = /* @__PURE__ */ createSelectSchema(careGroupInviteSchema).omit({
  tokenHash: true,
  tokenCiphertext: true,
});
const email = z.email();
export const careGroupInviteInsertZSchema = /* @__PURE__ */ createInsertSchema(careGroupInviteSchema, {
  email,
});
export const careGroupInviteUpdateZSchema = /* @__PURE__ */ createUpdateSchema(careGroupInviteSchema, {
  email,
});
