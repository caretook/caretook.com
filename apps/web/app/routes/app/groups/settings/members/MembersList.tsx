import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { ContactDifference } from "./ContactNotice";
import type { MemberStatuses } from "./memberStatus";

import { members as membersText } from "@caretook/data/i18n";
import { canEditMemberDetails } from "@caretook/data/domain";
import { isGroupRoleName, isManagerRole } from "@caretook/data/permissions";
import { useState } from "react";
import { SettingsList } from "~/components/settings";
import { List, useHelp } from "~/components/ui";
import { useLiveQuery } from "~/lib/sync";
import { memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { useText } from "~/lib/i18n/useText";
import { memberAccess, sortMembers } from "../groupSettings";
import { MemberItem } from "./MemberItem";
import { RoleHelpButton, RoleHelpPanel } from "./RoleHelp";
import { useRemoveMember } from "./useRemoveMember";

// The members list and its rows. Each change posts an intent (`removeMember`,
// `updateDetails`, `answerNotice`) to the route's action. Every row shows the member's relationship to the recipient and their contact
// details as the group sees them.

const NO_DIFFERENCES: ContactDifference[] = [];

/**
 * Everyone in the group, from the local copy (live). Online, each
 * row's menu holds what you may do (`MemberItem`), and owners and admins get
 * "What can each role do?" beside the heading; offline it's a plain list.
 */
export function Members({
  groupId,
  userId,
  myRole,
  online,
  initial,
  differences,
  statuses,
  recipientName,
}: {
  groupId: string;
  userId: string;
  myRole: string | null;
  online: boolean;
  initial: MemberDetailRow[];
  /** Your own details in this group that someone else set and that differ from your account's (online only). */
  differences: ContactDifference[];
  /** Owners and admins, online: each member's email confirmation and last sign-in. */
  statuses: MemberStatuses;
  recipientName: string;
}) {
  const t = useText(membersText);
  const roleHelp = useHelp();
  const [seed] = useState(initial);
  const query = memberDetailsQuery(groupId);
  const members = sortMembers(useLiveQuery<MemberDetailRow>(query.sql, query.params, seed));

  // Removing and leaving share one confirm dialog and one request.
  const remover = useRemoveMember(userId);

  // Owners and admins pick roles here, online: what each role does is a ? away.
  const explainsRoles = online && isManagerRole(myRole);

  return (
    <SettingsList
      id="member-list"
      title={t("list.title")}
      actions={explainsRoles && <RoleHelpButton help={roleHelp} />}
    >
      {explainsRoles && <RoleHelpPanel help={roleHelp} />}
      <List>
        {members.map((member) => {
          const isSelf = member.user_id === userId;
          const mine = remover.target?.userId === member.user_id;
          return (
            <MemberItem
              key={member.user_id}
              member={member}
              userId={userId}
              isSelf={isSelf}
              editable={
                online &&
                isGroupRoleName(myRole) &&
                canEditMemberDetails(myRole, isSelf, isGroupRoleName(member.role) ? member.role : null)
              }
              manages={isManagerRole(myRole)}
              differences={isSelf && online ? differences : NO_DIFFERENCES}
              status={online ? statuses[member.user_id] : undefined}
              recipientName={recipientName}
              access={online ? memberAccess({ actorRole: myRole, memberRole: member.role, isSelf }) : null}
              removing={mine && remover.busy}
              removeError={mine ? remover.error : undefined}
              onRemove={() =>
                remover.ask({
                  userId: member.user_id,
                  name: member.name?.trim() || t("fallbackName"),
                  isSelf,
                })
              }
            />
          );
        })}
      </List>
      {/* Offline there's nothing to confirm: no controls at all. */}
      {online && remover.dialog}
    </SettingsList>
  );
}
