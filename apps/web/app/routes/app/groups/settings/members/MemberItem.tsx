import type { ActionResult } from "~/lib/core/api";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { memberAccess } from "../groupSettings";
import type { ContactDifference } from "./ContactNotice";
import type { MemberStatus } from "./memberStatus";

import { careText, members } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { ContactLines } from "~/components/contact";
import { MemberAvatar } from "~/components/members";
import { Badge, Button, ListRow, Message } from "~/components/ui";
import { emergencyBadges } from "~/lib/profiles/emergencyList";
import { memberContactLines, memberShare } from "~/lib/profiles/memberContact";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { ContactNotice } from "./ContactNotice";
import { FOR_USER_FIELD } from "./forUser";
import { memberHistory } from "./invites";
import { EditMemberDetails } from "./MemberDetailsForm";
import { memberStatusLine } from "./memberStatus";
import { RoleOptions } from "./RoleOptions";
import { roleName } from "./roleText";

/**
 * One member's card. The identity (avatar, full name, badges, relationship,
 * history) comes first and wraps rather than cuts; the role and Leave or
 * Remove sit below it, or to its right where the card is wide enough. Edit
 * (their relationship and contact details for this group) is for those who may
 * change them, online. Your own card says when someone else set a detail that
 * differs from your account's.
 */
export function MemberItem({
  member,
  userId,
  isSelf,
  editable,
  differences,
  status,
  recipientName,
  access,
  removing,
  removeError,
  onRemove,
}: {
  member: MemberDetailRow;
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  isSelf: boolean;
  /** Whether you may change their details (online only). */
  editable: boolean;
  /** Your own card: the details someone else set that differ from your account's. */
  differences: ContactDifference[];
  /** Their email confirmation and last sign-in: owners and admins, online only; else none. */
  status: MemberStatus | undefined;
  recipientName: string;
  /** What you may do to this member; null offline (nothing). */
  access: ReturnType<typeof memberAccess> | null;
  removing: boolean;
  removeError: string | undefined;
  onRemove: () => void;
}) {
  const t = useText(members);
  const tc = useText(careText);
  const words = useWords();
  const format = useFormat();
  const name = member.name?.trim() || t("fallbackName");
  const history = memberHistory(member, format.locale, words);
  const relationship = member.relationship?.trim();
  const contactLines = memberContactLines(name, memberShare(member), words);
  const badges = emergencyBadges(member, words);
  const primary = tc("emergency.primaryBadge");
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;

  // The role just chosen shows while it saves and until it syncs back; a
  // refused change, or anyone else's change to this member, shows the saved role.
  const [sent, setSent] = useState<{ role: string; from: string | null } | null>(null);
  if (sent && sent.from !== member.role) setSent(null);
  const shownRole = sent && (busy || result?.ok) ? sent.role : member.role;
  const changeRole = (role: string) => {
    setSent({ role, from: member.role });
    void fetcher.submit(
      { intent: "changeRole", userId: member.user_id, role, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  const error = (result && !result.ok ? result.error : undefined) ?? removeError;
  return (
    <ListRow data-member={member.user_id}>
      <div className="flex items-start gap-3">
        <MemberAvatar userId={member.user_id} name={member.name} image={member.image} size="lg" />
        <div className="@container min-w-0 flex-1 space-y-2">
          <div className="flex flex-col gap-2 @md:flex-row @md:items-start">
            <div className="min-w-0 flex-1 break-words">
              <p className="font-medium">
                {name}
                {isSelf && <span className="text-muted font-normal"> {t("you")}</span>}
              </p>
              {badges.length > 0 && (
                <p className="flex flex-wrap gap-1 py-0.5" data-member-badges="">
                  {badges.map((badge) => (
                    <Badge
                      key={badge}
                      tone={badge === primary ? "primary" : "neutral"}
                      data-badge={badge === primary ? "primary" : "emergency"}
                    >
                      {badge}
                    </Badge>
                  ))}
                </p>
              )}
              {relationship && (
                <p data-member-relationship="" className="text-sm">
                  {relationship}
                </p>
              )}
              {history && (
                <p data-member-history="" className="text-muted text-sm">
                  {history}
                </p>
              )}
              {status && (
                <p
                  data-member-status={status.emailVerified ? "confirmed" : "unconfirmed"}
                  className="text-sm"
                >
                  {memberStatusLine(status, format.locale, words)}
                </p>
              )}
            </div>
            <div data-member-controls="" className="flex shrink-0 flex-wrap items-center gap-2">
              {access?.roles.length ? (
                <select
                  aria-label={t("list.roleFor", { name })}
                  className="select select-sm w-auto"
                  value={shownRole ?? ""}
                  disabled={busy || removing}
                  onChange={(event) => changeRole(event.target.value)}
                >
                  {/* A role this build doesn't know stays selectable as itself. */}
                  {!access.roles.some((role) => role === shownRole) && (
                    <option value={shownRole ?? ""}>{roleName(shownRole, words)}</option>
                  )}
                  <RoleOptions roles={access.roles} />
                </select>
              ) : (
                <span data-role className="text-muted text-sm">
                  {roleName(member.role, words)}
                </span>
              )}
              {editable && (
                <EditMemberDetails
                  member={member}
                  name={name}
                  userId={userId}
                  isSelf={isSelf}
                  recipientName={recipientName}
                  disabled={removing}
                />
              )}
              {(access?.remove || access?.leave) && (
                <Button
                  size="sm"
                  busy={removing}
                  busyLabel={access.leave ? t("list.leaving") : t("list.removing")}
                  disabled={busy}
                  aria-label={access.leave ? t("list.leaveLabel") : t("list.removeLabel", { name })}
                  onClick={onRemove}
                >
                  {access.leave ? t("list.leave") : t("list.remove")}
                </Button>
              )}
            </div>
          </div>
          {error && <Message tone="error">{error}</Message>}
          {contactLines.length > 0 && <ContactLines lines={contactLines} data-member-contact="" />}
        </div>
      </div>
      {differences.length > 0 && <ContactNotice userId={userId} differences={differences} />}
    </ListRow>
  );
}
