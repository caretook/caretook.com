import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import type { ProtectedField } from "../core/columns";
import type { WaitlistSource } from "../../../domain/marketing/publicFormRules";

import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { audits, enumCheck, id, timestamps } from "../core/columns";
import { accessCodeSchema } from "../care-groups/accessCode";
import { CARING_FOR, HEARD_FROM_MAX } from "../../../domain/marketing/publicFormRules";
import { LANGUAGES } from "../app-shell/language";

// Someone waiting to start using Caretook, from the
// marketing site's waitlist form. One row per address: the email is stored
// trimmed and lowercased (a check enforces it), so the unique index is
// case-insensitive, and joining again updates the row. No IP address or user
// agent is stored. Written only by the system (waitlistService.join, and
// the invited-at waitlistService.invite records); staff (global admin) read it.
export const waitlistEntrySchema = pgTable(
  "waitlist_entry",
  {
    id: id(),
    email: text("email").notNull(),
    firstName: text("first_name"),
    caringFor: text("caring_for", { enum: CARING_FOR }),
    heardFrom: text("heard_from"),
    /** The page and UTM parameters they joined from. */
    source: jsonb("source").$type<WaitlistSource>(),
    /** The language of the page they joined from, which writes their invite. Null: English. */
    language: text("language", { enum: LANGUAGES }),
    /** When staff last emailed them an access code (waitlistService.invite). */
    invitedAt: timestamp("invited_at", { precision: 3, mode: "string", withTimezone: true }),
    /** That email's one-use code, revoked if unused when staff send again. */
    inviteCodeId: uuid("invite_code_id").references(() => accessCodeSchema.id, { onDelete: "set null" }),
    ...timestamps,
    ...audits,
  },
  (t) => [
    uniqueIndex("waitlist_entry_email_unique").on(t.email),
    check("waitlist_entry_email_lower", sql`${t.email} = lower(${t.email})`),
    enumCheck("waitlist_entry_caring_for_check", t.caringFor, CARING_FOR),
    enumCheck("waitlist_entry_language_check", t.language, LANGUAGES),
    check(
      "waitlist_entry_heard_from_length",
      sql`char_length(${t.heardFrom}) <= ${sql.raw(String(HEARD_FROM_MAX))}`,
    ),
  ],
);

/** How long a waitlist invite's one-use access code works. */
export const WAITLIST_INVITE_DAYS = 30;

/** Where a waitlist invite stands, as staff see it on /admin/waitlist. */
export const WAITLIST_INVITE_STATES = ["unused", "used", "expired", "revoked"] as const;
export type WaitlistInviteState = (typeof WAITLIST_INVITE_STATES)[number];

/**
 * The state of the invite whose access code is `code`: used once anyone
 * signed up with it (whatever came after: a used code still expires), else
 * revoked (Send again, or staff on /admin/access-codes), else expired, else
 * unused.
 */
export const waitlistInviteState = (
  code: { expiresAt: string | Date; revokedAt?: string | Date | null; useCount?: number | null },
  now: Date = new Date(),
): WaitlistInviteState => {
  if ((code.useCount ?? 0) > 0) return "used";
  if (code.revokedAt) return "revoked";
  return new Date(code.expiresAt).getTime() <= now.getTime() ? "expired" : "unused";
};

export type WaitlistEntrySchema = typeof waitlistEntrySchema;
export type WaitlistEntry = InferSelectModel<WaitlistEntrySchema>;
export type WaitlistEntryInsert = Omit<InferInsertModel<WaitlistEntrySchema>, ProtectedField>;
