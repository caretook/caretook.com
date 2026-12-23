import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { ContactNoticeAnswer } from "@caretook/data/schema";
import type { InviteActionResult } from "./inviteApi";
import type { LinkActionResult } from "./linkApi";
import type { MemberSaveResult } from "./MemberDetailsForm";
import type { MemberDetails } from "~/lib/profiles/memberDetails";

import { members as membersText } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { redirect } from "react-router";
import { load, refuse, toActionResult } from "~/lib/core/api";
import { SettingsPage } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { formString } from "~/lib/core/form";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { issuesForRows } from "~/lib/core/contactForm";
import { parseJson } from "~/lib/core/json";
import { detailsFromForm } from "~/lib/profiles/memberDetails";
import {
  memberDetailsQuery,
  waitForMemberDetails,
  waitForMemberRole,
  waitForMembershipGone,
} from "~/lib/care-groups/members.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { failedSave, failedSaveFor, loadRecipientProfile } from "../api";
import { MEMBER_ROLES } from "../groupSettings";
import { type ContactDifference, NOTICE_FIELD, type NoticeAnswered } from "./ContactNotice";
import { refusedFor } from "~/lib/auth/refusedFor";
import { asShownTo, FOR_USER_FIELD, refusedAs } from "./forUser";
import { inviteAction, isInviteIntent, loadInvites } from "./inviteApi";
import { emailInviteRoles } from "./invites";
import { InviteButton } from "./InviteSheet";
import { CreateLinkButton, InviteLinks } from "./InviteLinks";
import { JoinRequests } from "./JoinRequests";
import { isLinkIntent, linkAction, loadLinksAndRequests } from "./linkApi";
import { ROLE_FIELD } from "./MemberDetailsForm";
import { loadMemberStatuses } from "./memberStatusApi";
import { Members } from "./MembersList";
import { PendingInvites } from "./PendingInvites";
import { isNetworkError } from "~/lib/sync/networkError";
import { errorText } from "~/lib/i18n/errorText";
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
  return {
    userId: user.id,
    groupId,
    members,
    online,
    invites,
    links,
    requests,
    inviteOptions,
    differences,
    statuses,
  };
}

/** Your notices in the group: none when they can't be read, as the page is whole without them. */
const loadDifferences = async (
  request: Request,
  groupId: string,
  forUser: string,
): Promise<ContactDifference[]> => {
  try {
    return await rpc.me.contactNotices({ groupId }, { context: { forUser } });
  } catch (e) {
    // A lost session still goes to sign-in, as every read's does.
    if (e instanceof ORPCError && e.code === "UNAUTHORIZED") return load(request, Promise.reject(e));
    if (e instanceof TypeError || e instanceof ORPCError) return [];
    throw e;
  }
};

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
  const t = textOf(membersText);
  const forUser = formString(form, FOR_USER_FIELD);
  const named = asShownTo(form);
  try {
    if (intent === "updateDetails") {
      // The details first: they can be refused field by field. A role only if chosen in this sheet.
      const chosen = formString(form, ROLE_FIELD.role);
      const role = MEMBER_ROLES.find((known) => known === chosen);
      const changed = form.has(ROLE_FIELD.role) && chosen !== formString(form, ROLE_FIELD.before);
      if (changed && !role) return { ok: false, error: t("chooseRole"), issues: [] };
      const { refused, saved } = await saveDetails(context, groupId, form);
      if (refused || !changed || !role) return refused ?? { ok: true };
      const userId = formString(form, "userId");
      try {
        await rpc.careGroup.changeRole({ groupId, userId, role }, named);
      } catch (e) {
        // The details are saved all the same: the sheet, still open, counts from them.
        return await refusedFor(e, forUser, { ...failedSave(e, memberRefusal), details: saved });
      }
      await waitForMemberRole(context.get(sessionContext).db, { groupId, userId, role });
      return { ok: true };
    }
    if (intent === "answerNotice") {
      const answer = parseJson(formString(form, NOTICE_FIELD)) as ContactNoticeAnswer;
      const { answered } = await rpc.me.answerContactNotice({ groupId, ...answer }, named);
      return answered ? { ok: true } : { ok: true, changed: true };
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
 * Save a member's details: only what was changed in the sheet (nothing
 * changed saves nothing), then wait for the row to have them. Answers what
 * refused them, or what the sheet's next save differs from (neither when nothing changed).
 */
const saveDetails = async (
  context: Route.ClientActionArgs["context"],
  groupId: string,
  form: FormData,
): Promise<{ refused?: Answered; saved?: MemberDetails }> => {
  const { input, phoneRows, after } = detailsFromForm(form);
  if (!Object.keys(input).length) return {};
  try {
    const saved = await rpc.careGroup.updateMemberDetails(
      { groupId, userId: formString(form, "userId"), ...input },
      asShownTo(form),
    );
    await waitForMemberDetails(context.get(sessionContext).db, groupId, saved);
    return { saved: after };
  } catch (e) {
    const result = isNetworkError(e) ? refuse(textOf(membersText)("offline")) : toActionResult(e);
    if (result.ok || !result.issues.length) return { refused: await refusedAs(e, form, result) };
    const refused = refuse(textOf(membersText)("details.check"), issuesForRows(result.issues, phoneRows));
    return { refused };
  }
};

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
