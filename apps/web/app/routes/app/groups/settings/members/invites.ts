import type { Language } from "@caretook/data/language";
import type { ActionResult } from "~/lib/core/api";

import { dateTimeFormat } from "@caretook/data/domain";
import { parseLanguage } from "@caretook/data/language";
import { isManagerRole } from "@caretook/data/permissions";
import { members, type Words } from "@caretook/data/i18n";
import { invitableRoles, inviteEmailZ } from "@caretook/data/schema";
import { errorText } from "~/lib/i18n/errorText";
import { activeWords } from "~/lib/i18n/useWords";

// The pure parts of inviting from the Members page: who may invite, what an
// invite's line says, a member's history line, and checking the invite form.
// The server stays the authority. Unit-tested in web:unit.

/** An invite as `invite.listForGroup` returns it (the fields the page uses). */
export type InviteRow = {
  id: string;
  email: string | null;
  role: string;
  status: string;
  state: string;
  expiresAt: string;
  respondedAt: string | null;
  sentBy: { userId: string; name: string | null } | null;
  /** The saved person it was made for, and their name (`withContactNames`). */
  contactId?: string | null;
  contactName?: string | null;
};

/** An invite's or a link's row on the Members page, for a link to it. */
export const inviteRowId = (inviteId: string) => `invite-${inviteId}`;

/** The invites or links, each with the name of the saved person it was made for. */
export const withContactNames = <T extends { contactId?: string | null }>(
  rows: readonly T[],
  names: ReadonlyMap<string, string>,
) => rows.map((row) => ({ ...row, contactName: names.get(row.contactId ?? "") ?? null }));

/** The roles a member may invite by email (none: no Invite button). */
export const emailInviteRoles = (myRole: string | null) => invitableRoles(myRole, "email");

/** Whether the member may send this invite again (only owners resend owner invites). */
export const mayResend = (myRole: string | null, invite: { role: string; status: string }) =>
  invite.status === "pending" && emailInviteRoles(myRole).some((role) => role === invite.role);

/** Managers withdraw any waiting invite. */
export const mayRevoke = (myRole: string | null, invite: { status: string }) =>
  invite.status === "pending" && isManagerRole(myRole);

/** A date as "Nov 25, 2026": `locale` is for a test, else the language of `words`. */
export const shortDate = (iso: string, locale?: string, words: Words = activeWords()) =>
  dateTimeFormat(locale ?? words.locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));

/** "Sent by Sam · Expires Nov 25, 2026", "Expired Nov 17, 2026 · …" or "Declined Nov 18, 2026". */
export const inviteStatusLine = (invite: InviteRow, locale?: string, words: Words = activeWords()) => {
  const t = words.of(members);
  const sentBy = invite.sentBy?.name ? t("history.sentBy", { name: invite.sentBy.name }) : null;
  const date = (iso: string) => shortDate(iso, locale, words);
  const when =
    invite.status === "declined"
      ? t("when.declined", { date: date(invite.respondedAt ?? invite.expiresAt) })
      : invite.state === "expired"
        ? t("when.expired", { date: date(invite.expiresAt) })
        : t("when.expires", { date: date(invite.expiresAt) });
  return invite.status === "declined"
    ? [when, sentBy].filter(Boolean).join(" · ")
    : [sentBy, when].filter(Boolean).join(" · ");
};

/** "Invited by Sam · Joined Nov 18, 2026", or just when they joined; null before that has synced. */
export const memberHistory = (
  member: { created_at: string | null; invited_by_name: string | null },
  locale?: string,
  words: Words = activeWords(),
) => {
  if (!member.created_at) return null;
  const t = words.of(members);
  const joined = t("when.joined", { date: shortDate(member.created_at, locale, words) });
  const inviter = member.invited_by_name?.trim();
  return inviter ? `${t("history.invitedBy", { name: inviter })} · ${joined}` : joined;
};

type Failure = Extract<ActionResult, { ok: false }>;

/**
 * A submitted invite: a valid address, a role the member may offer, and the
 * attestation ticked. Otherwise the fields' errors. A language we speak goes
 * with it; anything else, or none, is left out.
 */
export const parseInviteForm = (
  values: { email: string; role: string; attested: string; language?: string },
  myRole: string | null,
  words: Words = activeWords(),
):
  | {
      ok: true;
      data: { email: string; role: ReturnType<typeof emailInviteRoles>[number]; language?: Language };
    }
  | Failure => {
  const t = words.of(members);
  const issues: Failure["issues"] = [];
  const email = values.email.trim();
  if (!inviteEmailZ.safeParse(email).success) issues.push({ path: "email", message: t("invite.enterEmail") });
  const role = emailInviteRoles(myRole).find((allowed) => allowed === values.role);
  if (!role) issues.push({ path: "role", message: t("chooseRole") });
  if (values.attested !== "on") issues.push({ path: "attested", message: t("invite.confirmFirst") });
  if (issues.length || !role) return { ok: false, error: t("invite.check"), issues };
  const language = parseLanguage(values.language);
  return { ok: true, data: { email, role, ...(language ? { language } : {}) } };
};

/**
 * What a refused invite change says. The invite rules' own messages are
 * written for people, so they're shown as they are.
 */
export const inviteRefusal = (e: unknown, words: Words = activeWords()): string | null => {
  const code = (e as { data?: { code?: unknown } } | null)?.data?.code;
  // Switched off in the admin settings: a plain "not available right now".
  if (code === "settings:signupClosed")
    return (e as { message?: string }).message ? errorText(e, words.language) : null;
  if (typeof code !== "string" || !code.startsWith("careGroupInviteService:")) return null;
  if (code === "careGroupInviteService:notFound") return words.of(members)("invite.gone");
  // Over the settings' link limits: the issue goes on its field.
  if (code === "careGroupInviteService:linkTooLong" || code === "careGroupInviteService:tooManyUses")
    return null;
  return (e as { message?: string }).message ? errorText(e, words.language) : null;
};
