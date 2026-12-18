import type { Words } from "@caretook/data/i18n";

import { joining } from "@caretook/data/i18n";
import { emailMatches, INVITE_TTL_DAYS } from "@caretook/data/schema";
import { activeWords } from "~/lib/i18n/useWords";

// The pure parts of `/invite/:token`: which view to show, and what the
// states say. An unusable invite never names the group or the person it's
// for, so a forwarded or old link leaks nothing.

export type InvitePreview =
  | { state: "notFound" | "revoked" | "usedUp" | "accepted" | "declined" | "unavailable" }
  // An expired invite says its kind and nothing else: an email invite's lifetime is fixed, a link's its maker's.
  | { state: "expired"; kind: "email" | "link" }
  | {
      state: "usable";
      kind: "email" | "link";
      role: string;
      email: string | null;
      groupName: string | null;
      inviterName: string | null;
      expiresAt: string;
    };

export type UsablePreview = Extract<InvitePreview, { state: "usable" }>;
export type ClosedPreview = Exclude<InvitePreview, UsablePreview>;

export type InviteView =
  | { view: "closed"; title: string; message: string }
  | { view: "signUp" | "consent"; invite: UsablePreview }
  | { view: "wrongAccount"; invite: UsablePreview; signedInAs: string };

/** What a closed invite says, in the language in use unless `words` says otherwise. */
export const closedInvite = (preview: ClosedPreview, words: Words = activeWords()) => {
  const t = words.of(joining);
  const { state } = preview;
  // A link's lifetime is whatever its maker chose, so its words name no number.
  const message =
    preview.state === "expired" && preview.kind === "link"
      ? t("invite.closed.expired.linkMessage")
      : t(`invite.closed.${state}.message`, { days: INVITE_TTL_DAYS });
  return { title: t(`invite.closed.${state}.title`), message };
};

/** What the page shows for this invite and whoever is signed in (null: nobody). */
export const inviteView = (
  preview: InvitePreview,
  user: { email: string } | null,
  words: Words = activeWords(),
): InviteView => {
  if (preview.state !== "usable") return { view: "closed", ...closedInvite(preview, words) };
  if (!user) return { view: "signUp", invite: preview };
  if (preview.kind === "email" && !emailMatches(preview, user))
    return { view: "wrongAccount", invite: preview, signedInAs: user.email };
  return { view: "consent", invite: preview };
};

const ROLES = ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const;
type Role = (typeof ROLES)[number];
const isRole = (role: string): role is Role => (ROLES as readonly string[]).includes(role);

/** "a caretaker"; a role this build doesn't know shows as it is. */
export const roleWithArticle = (role: string, words: Words = activeWords()) =>
  isRole(role) ? words.of(joining)(`invite.roleAs.${role}`) : role;

/** What a role lets the new member do, in a line (a role this build doesn't know reads as an admin's). */
export const roleMeaning = (role: string, words: Words = activeWords()) =>
  words.of(joining)(`invite.roleMeaning.${isRole(role) ? role : "admin"}`);

/** The page's heading for a usable invite. */
export const inviteTitle = (invite: UsablePreview, words: Words = activeWords()) => {
  const t = words.of(joining);
  return invite.groupName ? t("invite.headingNamed", { name: invite.groupName }) : t("invite.headingUnnamed");
};

/** "Avery invited you as a caretaker." */
export const invitedLine = (invite: UsablePreview, words: Words = activeWords()) => {
  const t = words.of(joining);
  return t("invite.invitedBy", {
    inviter: invite.inviterName?.trim() || t("invite.someone"),
    role: roleWithArticle(invite.role, words),
  });
};

/** Whether this invite is a shared link: anyone may use it, and joining waits for approval. */
export const isLink = (invite: UsablePreview) => invite.kind === "link";

/** The consent form's button: an email invite joins, a link asks. */
export const joinLabel = (invite: UsablePreview, busy: boolean, words: Words = activeWords()) => {
  const t = words.of(joining);
  if (isLink(invite)) return busy ? t("invite.asking") : t("invite.ask");
  return busy ? t("invite.joining") : t("invite.join");
};

/** What a link's page says about approval, before asking (English; the page shows it in the language in use). */
export const LINK_APPROVAL_NOTE = joining.text.invite.approvalNote;
