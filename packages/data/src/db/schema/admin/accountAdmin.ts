import { z } from "zod";
import { staffReasonZSchema } from "./staffRules";

/** The outbox's `last_error` for a row skipped because its address is suppressed. */
export const SUPPRESSED_ERROR = "suppressed";

/** The outbox's `last_error` for a row skipped because its expiry passed before it could be sent. */
export const EXPIRED_ERROR = "expired";

// Staff account help: the inputs of /admin/users and an
// account's page, and how a sent email's failure reads there. Pure and
// client-safe: the service, the API and the pages share it.

/** Accounts per page on /admin/users. */
export const ACCOUNT_PAGE_SIZE = 50;

/** The most recent emails an account's page lists. */
export const RECENT_MAIL_LIMIT = 20;

/** A search: part of a name or email (none lists every account), and a page. */
export const accountSearchZSchema = z.object({
  q: z.string().trim().max(254).optional(),
  page: z.number().int().min(1).max(100_000).default(1),
});
export type AccountSearchInput = z.input<typeof accountSearchZSchema>;

/** A help action on one account: who, and why (1–500 characters). */
export const accountHelpZSchema = z.object({
  userId: z.uuid(),
  reason: staffReasonZSchema,
});
export type AccountHelpInput = z.input<typeof accountHelpZSchema>;

/**
 * Deleting an account: who, why, their email typed to confirm, and whether
 * the records they added go too.
 */
export const staffDeleteAccountZSchema = accountHelpZSchema.extend({
  confirmEmail: z.string().trim().min(1, "Type the account's email").max(254),
  records: z.boolean(),
});
export type StaffDeleteAccountInput = z.input<typeof staffDeleteAccountZSchema>;

/** Signing out one of an account's sessions. */
export const revokeSessionZSchema = accountHelpZSchema.extend({ sessionId: z.uuid() });
export type RevokeSessionInput = z.input<typeof revokeSessionZSchema>;

/**
 * A staff role change: who, the new role, and why. The
 * role is any string here; `roleChangeRefusal` refuses one that isn't
 * assignable, with its own message.
 */
export const setRoleZSchema = accountHelpZSchema.extend({ role: z.string().trim().min(1, "Choose a role") });
export type SetRoleInput = z.input<typeof setRoleZSchema>;

/**
 * A short code for why an email wasn't sent, never the sender's whole
 * message (it can quote the address or the provider's details): a skip
 * outside production is `notAllowlisted`, a suppressed address's skip
 * `suppressed`, an expired one's `expired`; a provider error's name
 * (Resend's `validation_error: …` → `validation_error`); anything else
 * `error`. Null when there was none.
 */
export const mailErrorCode = (status: string, lastError: string | null | undefined) => {
  if (!lastError) return null;
  if (status === "skipped") {
    if (lastError === SUPPRESSED_ERROR) return "suppressed";
    if (lastError === EXPIRED_ERROR) return "expired";
    return /allowlist/i.test(lastError) ? "notAllowlisted" : "skipped";
  }
  return /^([A-Za-z][\w.-]{0,40}):/.exec(lastError)?.[1] ?? "error";
};

/** The highest care group limit staff can give one account (the column's check: 1 to 1000). */
export const GROUP_LIMIT_MAX = 1000;

/**
 * One account's own care group limit: who, a whole number
 * from 1 to `GROUP_LIMIT_MAX` or null for the `limits.groupsStarted`
 * default, and why.
 */
export const setGroupLimitZSchema = accountHelpZSchema.extend({
  limit: z
    .number()
    .int("A whole number")
    .min(1, "At least 1")
    .max(GROUP_LIMIT_MAX, `At most ${GROUP_LIMIT_MAX}`)
    .nullable(),
});
export type SetGroupLimitInput = z.input<typeof setGroupLimitZSchema>;
