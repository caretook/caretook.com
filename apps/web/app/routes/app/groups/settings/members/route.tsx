import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { InviteActionResult } from "./inviteApi";
import type { LinkActionResult } from "./linkApi";

import { members as membersText } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { redirect } from "react-router";
import { load } from "~/lib/core/api";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formString } from "~/lib/core/form";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { sharingFromForm } from "~/lib/profiles/memberContact";
import { memberDetailsQuery, waitForMembershipGone } from "~/lib/care-groups/members.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { failedSaveFor, loadRecipientProfile } from "../api";
import { MEMBER_ROLES } from "../groupSettings";
import { asShownTo, FOR_USER_FIELD } from "./forUser";
import { inviteAction, isInviteIntent, loadInvites } from "./inviteApi";
import { emailInviteRoles } from "./invites";
import { InviteButton } from "./InviteSheet";
import { CreateLinkButton, InviteLinks } from "./InviteLinks";
import { JoinRequests } from "./JoinRequests";
import { isLinkIntent, linkAction, loadLinksAndRequests } from "./linkApi";
import { loadMemberStatuses } from "./memberStatusApi";
import { Members } from "./MembersList";
import { PendingInvites } from "./PendingInvites";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { onDemo } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";
import { pageTitle } from "~/lib/app-shell/pageTitle";

// `…/settings/members`. Shared by web + native. Members and roles come from
// the device's local copy (live, so they work offline and follow other
// members' changes). Changing a role (the easy roles too: there are no
// easy-mode switches), removing and leaving go through the API: online only. So do invites (`InviteSheet`, `PendingInvites`), which
// owners and admins send, resend and revoke here, and invite links and the
// requests to join they bring (`InviteLinks`, `JoinRequests`). Each member's
// relationship and shared contact details come from the local copy too; your
// own choices for the group save through the API (`updateSharing`), offered
// from your account's contact details (`me.contact`, online only). The demo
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
  const [invites, { links, requests, inviteOptions }, myContact, statuses] = await Promise.all([
    loadInvites(request, user.id, groupId, group.role, online),
    loadLinksAndRequests(request, user.id, groupId, group.role, online),
    online
      ? load(request, rpc.me.contact(undefined, { context: { forUser: user.id } })).catch(offlineIsNull)
      : null,
    loadMemberStatuses(request, user.id, groupId, group.role, online),
  ]);
  return {
    userId: user.id,
    groupId,
    members,
    online,
    invites,
    links,
    requests,
    inviteOptions,
    myContact,
    statuses,
  };
}

/** A read that lost the connection after the page's first one: nothing, as offline. */
const offlineIsNull = (e: unknown) => {
  if (e instanceof TypeError) return null;
  throw e;
};

/**
 * Every change is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<Answered | InviteActionResult | LinkActionResult> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  if (isInviteIntent(intent)) return inviteAction(intent, form, groupId, getGroup(context).role);
  if (isLinkIntent(intent)) return linkAction(intent, form, groupId, getGroup(context).role);
  const t = textOf(membersText);
  const forUser = formString(form, FOR_USER_FIELD);
  const named = asShownTo(form);
  try {
    if (intent === "changeRole") {
      const chosen = formString(form, "role");
      const role = MEMBER_ROLES.find((known) => known === chosen);
      if (!role) return { ok: false, error: t("chooseRole"), issues: [] };
      await rpc.careGroup.changeRole({ groupId, userId: formString(form, "userId"), role }, named);
      return { ok: true };
    }
    if (intent === "updateSharing") {
      await rpc.careGroup.updateMySharing({ groupId, ...sharingFromForm(form) }, named);
      return { ok: true };
    }
    if (intent === "removeMember") {
      const userId = formString(form, "userId");
      const { db } = context.get(sessionContext);
      await rpc.careGroup.removeMember({ groupId, userId }, named);
      if (userId !== forUser) return { ok: true };
      // You left. `/app` reads the local copy, so wait for the group to go
      // from it first (otherwise `/app` would send you straight back here).
      await waitForMembershipGone(db, { groupId, userId });
      throw redirect(appUrls.home());
    }
    return { ok: false, error: t("unknownAction"), issues: [] };
  } catch (e) {
    return failedSaveFor(e, forUser, memberRefusal);
  }
}

/**
 * What a refused member change says. The membership rules' own messages are
 * written for people (owner only, the last owner), so they're shown as they
 * are; a member who has already gone is said plainly.
 */
const memberRefusal = (e: unknown): string | null => {
  if (!(e instanceof ORPCError)) return null;
  const code = (e.data as { code?: unknown } | undefined)?.code;
  if (typeof code !== "string" || !code.startsWith("careGroupMemberService:")) return null;
  if (code === "careGroupMemberService:notFound") return textOf(membersText)("list.gone");
  return errorText(e);
};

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
      <SettingsCard>
        <Members
          groupId={groupId}
          userId={userId}
          myRole={group.role}
          online={online}
          initial={loaderData.members}
          myContact={loaderData.myContact}
          statuses={online ? loaderData.statuses : {}}
          recipientName={group.recipient?.displayName || t("fallbackRecipient")}
        />
      </SettingsCard>
      {invitesShown && <PendingInvites userId={userId} invites={loaderData.invites} myRole={group.role} />}
      {invitesShown && <InviteLinks userId={userId} links={loaderData.links} groupName={group.displayName} />}
    </SettingsPage>
  );
}
