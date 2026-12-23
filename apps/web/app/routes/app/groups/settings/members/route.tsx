import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { InviteActionResult } from "./inviteApi";
import type { LinkActionResult } from "./linkApi";
import type { MemberSaveResult } from "./MemberDetailsForm";

import { members as membersText } from "@caretook/data/i18n";
import { SettingsPage } from "~/components/settings";
import { formString } from "~/lib/core/form";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { contactNames } from "~/lib/providers/memberLink.sync";
import { loadRecipientProfile } from "../api";
import type { NoticeAnswered } from "./ContactNotice";
import { inviteAction, isInviteIntent, loadInvites } from "./inviteApi";
import { emailInviteRoles, withContactNames } from "./invites";
import { InviteButton } from "./InviteSheet";
import { CreateLinkButton, InviteLinks } from "./InviteLinks";
import { JoinRequests } from "./JoinRequests";
import { isLinkIntent, linkAction, loadLinksAndRequests } from "./linkApi";
import { loadDifferences, memberAction } from "./memberActions";
import { loadMemberStatuses } from "./memberStatusApi";
import { Members } from "./MembersList";
import { PendingInvites } from "./PendingInvites";
import { textOf } from "~/lib/i18n/text";
import { onDemo } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";
import { pageTitle } from "~/lib/app-shell/pageTitle";

// `…/settings/members`. Shared by web + native. Members and roles come from
// the device's local copy (live, so they work offline and follow other
// members' changes). Changing a role (the easy roles too: there are no
// easy-mode switches), removing and leaving go through the API: online only.
// So do invites (`InviteSheet`, `PendingInvites`), which
// owners and admins send, resend and revoke here, and invite links and the
// requests to join they bring (`InviteLinks`, `JoinRequests`). Each member's
// relationship and contact details come from the local copy too; they save
// with the role through the API (`updateDetails`), by whoever may (`canEditMemberDetails`). The
// details the group holds for you that differ from your account's
// (`me.contactNotices`, online only) show on your own card. The demo
// build offers no invites or invite links: its server refuses them.

export const meta = () => {
  const t = textOf(membersText);
  return [{ title: pageTitle(t("title"), t("section")) }];
};

export { shouldRevalidate } from "../api";

/**
 * The members from the local copy (the group itself comes from the group
 * route). The API read only says whether the page can reach the server:
 * without a connection it loads read-only (`online: false`).
 */
export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const members = await readRows<MemberDetailRow>(db, memberDetailsQuery(groupId));
  const { online } = await loadRecipientProfile(request, groupId, user.id);
  const [invites, { links, requests, inviteOptions }, differences, statuses] = await Promise.all([
    loadInvites(request, user.id, groupId, group.role, online),
    loadLinksAndRequests(request, user.id, groupId, group.role, online),
    online ? loadDifferences(request, groupId, user.id) : [],
    loadMemberStatuses(request, user.id, groupId, group.role, online),
  ]);
  const names = await contactNames(db, groupId, [...invites, ...links]);
  return {
    userId: user.id,
    groupId,
    members,
    online,
    invites: withContactNames(invites, names),
    links: withContactNames(links, names),
    requests,
    inviteOptions,
    differences,
    statuses,
  };
}

/**
 * Every change is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<
  Answered | Answered<MemberSaveResult> | NoticeAnswered | InviteActionResult | LinkActionResult
> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  if (isInviteIntent(intent)) return inviteAction(intent, form, groupId, getGroup(context).role);
  if (isLinkIntent(intent)) return linkAction(intent, form, groupId, getGroup(context).role);
  const done = await memberAction(intent, form, groupId, context.get(sessionContext).db);
  return done ?? { ok: false, error: textOf(membersText)("unknownAction"), issues: [] };
}

export default function GroupMembers({ loaderData }: Route.ComponentProps) {
  const t = useText(membersText);
  const { userId, groupId, online } = loaderData;
  // Live from the device: a changed role shows without a reload.
  const group = useGroup();
  const invites = !onDemo();
  const invitesShown = invites && online && emailInviteRoles(group.role).length > 0;
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage
      key={userId}
      id="members"
      title={t("title")}
      offlineNotice={online ? undefined : t("offline")}
    >
      {invites && (
        <InviteButton
          userId={userId}
          myRole={group.role}
          online={online}
          enabled={loaderData.inviteOptions.emailInvites}
        />
      )}
      {invites && (
        <CreateLinkButton
          userId={userId}
          myRole={group.role}
          online={online}
          options={loaderData.inviteOptions}
        />
      )}
      {online && <JoinRequests userId={userId} requests={loaderData.requests} />}
      <Members
        groupId={groupId}
        userId={userId}
        myRole={group.role}
        online={online}
        initial={loaderData.members}
        differences={loaderData.differences}
        statuses={online ? loaderData.statuses : {}}
        recipientName={group.recipient?.displayName || t("fallbackRecipient")}
      />
      {invitesShown && <PendingInvites userId={userId} invites={loaderData.invites} myRole={group.role} />}
      {invitesShown && <InviteLinks userId={userId} links={loaderData.links} groupName={group.displayName} />}
    </SettingsPage>
  );
}
