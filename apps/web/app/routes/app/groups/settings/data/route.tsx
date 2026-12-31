import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";

import { groupSettings, members } from "@caretook/data/i18n";
import { isManagerRole, isOwnerRole } from "@caretook/data/permissions";
import { redirect } from "react-router";
import { MostWords } from "~/components/documents/MostWords";
import { StorageUsage } from "~/components/documents/StorageUsage";
import { ExportCard } from "~/components/export";
import { SettingsPage } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { sessionContext } from "~/lib/auth/session";
import { waitForMembershipGone } from "~/lib/care-groups/members.sync";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { failedSaveFor, groupRefusal, loadRecipientProfile, unknownAction } from "../api";
import { DeleteGroupCard } from "../details/DeleteGroupCard";

// `…/settings/data`, Details' Data tab. Shared by web + native. The download of
// the group's data and its storage, for every member, the files
// with the most words for owners and admins, then the owners' "Delete
// care group" card, last. All need a connection.

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("detailsTabs.data"), t("pages.details.label")) }];
};

export { shouldRevalidate } from "../api";

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { user } = context.get(sessionContext);
  // Only whether the API answers: Delete has no button without a connection.
  const { online } = await loadRecipientProfile(request, params.groupId, user.id);
  return { userId: user.id, online };
}

/**
 * The delete is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({ request, params, context }: Route.ClientActionArgs): Promise<Answered> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  const forUser = formString(form, FOR_USER_FIELD);
  const asShownTo = { context: { forUser } };
  try {
    if (intent === "deleteGroup") {
      const { db } = context.get(sessionContext);
      await rpc.careGroup.delete({ groupId, confirmName: formString(form, "confirmName") }, asShownTo);
      // `/app` reads the local copy: wait for the group to leave it first, as leaving does.
      await waitForMembershipGone(db, { groupId, userId: forUser });
      throw redirect(appUrls.home());
    }
    return { ok: false, error: unknownAction(), issues: [] };
  } catch (e) {
    return failedSaveFor(e, forUser, groupRefusal);
  }
}

export default function GroupData({ loaderData }: Route.ComponentProps) {
  const { userId, online } = loaderData;
  const t = useText(groupSettings);
  const offline = useText(members)("offline");
  const group = useGroup();

  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage
      key={userId}
      tabbed
      title={t("detailsTabs.data")}
      offlineNotice={online ? undefined : offline}
    >
      <ExportCard key={group.id} scope="group" userId={userId} groupId={group.id} groupName={group.name} />
      <StorageUsage scope="group" groupId={group.id} />
      {isManagerRole(group.role) && <MostWords key={`words-${group.id}`} groupId={group.id} />}
      {isOwnerRole(group.role) && <DeleteGroupCard userId={userId} name={group.name} editable={online} />}
    </SettingsPage>
  );
}
