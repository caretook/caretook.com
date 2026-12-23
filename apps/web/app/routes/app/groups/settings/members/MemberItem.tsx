import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { memberAccess } from "../groupSettings";
import type { ContactDifference } from "./ContactNotice";
import type { MemberStatus } from "./memberStatus";

import { careText, common, members } from "@caretook/data/i18n";
import { Ellipsis, LogOut, Pencil, UserMinus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ContactLines } from "~/components/contact";
import { MemberAvatar } from "~/components/members";
import { Badge, ListRow, Menu, Message } from "~/components/ui";
import { emergencyBadges } from "~/lib/profiles/emergencyList";
import { memberContactLines, memberShare } from "~/lib/profiles/memberContact";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { ContactNotice } from "./ContactNotice";
import { EditMemberDetails } from "./MemberDetailsForm";
import { roleName } from "~/lib/care-groups/roleText";

/**
 * One member's row, as text: who they are (their name opens their page), their role and how they're related
 * to the recipient, their contact lines, and "Email not confirmed" when it
 * isn't. What you may do is in the one menu at its end: Edit (`EditMemberDetails`:
 * their role and details), then Remove, or Leave on your own row. With nothing
 * you may do, offline included, there's no menu. Your own row says when someone
 * else set a detail that differs from your account's.
 */
export function MemberItem({
  member,
  userId,
  isSelf,
  editable,
  manages,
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
  /** Whether you're an owner or admin: the sheet then says when they joined and last signed in. */
  manages: boolean;
  /** Your own row: the details someone else set that differ from your account's. */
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
  const actions = useText(common);
  const words = useWords();
  const { id: groupId } = useGroup();
  const [editing, setEditing] = useState(false);
  const name = member.name?.trim() || t("fallbackName");
  const relationship = member.relationship?.trim();
  const contactLines = memberContactLines(name, memberShare(member), words);
  const badges = emergencyBadges(member, words);
  const primary = tc("emergency.primaryBadge");

  const items = [
    editable && {
      id: "edit",
      label: actions("actions.edit"),
      icon: Pencil,
      isDisabled: removing,
      onAction: () => setEditing(true),
    },
    access?.remove && {
      id: "remove",
      label: t("list.remove"),
      icon: UserMinus,
      tone: "danger" as const,
      isDisabled: removing,
      onAction: onRemove,
    },
    access?.leave && {
      id: "leave",
      label: t("list.leave"),
      icon: LogOut,
      tone: "danger" as const,
      isDisabled: removing,
      onAction: onRemove,
    },
  ].filter((item) => !!item);

  return (
    <ListRow data-member={member.user_id}>
      <div className="flex items-start gap-3">
        <MemberAvatar userId={member.user_id} name={member.name} image={member.image} size="lg" />
        <div className="min-w-0 flex-1 break-words">
          <p className="font-medium">
            <Link
              to={appUrls.memberPage(groupId, member.user_id)}
              className="link-hover rounded-sm"
              data-member-link=""
            >
              {name}
            </Link>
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
          <p className="text-muted text-sm">
            <span data-role="">{roleName(member.role, words)}</span>
            {relationship && (
              <>
                {" · "}
                <span data-member-relationship="">{relationship}</span>
              </>
            )}
          </p>
          {status && !status.emailVerified && (
            <p data-member-status="unconfirmed" className="text-sm">
              {t("status.unconfirmed")}
            </p>
          )}
          {contactLines.length > 0 && <ContactLines lines={contactLines} data-member-contact="" />}
          {differences.length > 0 && <ContactNotice userId={userId} differences={differences} />}
          {removing && <Message>{access?.leave ? t("list.leaving") : t("list.removing")}</Message>}
          {removeError && <Message tone="error">{removeError}</Message>}
        </div>
        {items.length > 0 && (
          <Menu
            label={t("list.actions", { name })}
            items={items}
            variant="ghost"
            size="sm"
            shape="square"
            hitArea
            className="-my-1 shrink-0"
            data-member-menu=""
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </Menu>
        )}
      </div>
      {editing && editable && (
        <EditMemberDetails
          member={member}
          name={name}
          userId={userId}
          isSelf={isSelf}
          recipientName={recipientName}
          roles={access?.roles ?? []}
          manages={manages}
          status={status}
          onClose={() => setEditing(false)}
        />
      )}
    </ListRow>
  );
}
