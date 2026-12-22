import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";

import { FILE_AUDIENCES } from "@caretook/data/domain";
import { groupSettings, members } from "@caretook/data/i18n";
import { isOwnerRole } from "@caretook/data/permissions";
import { Navigate, redirect } from "react-router";
import { SettingsPage } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { editUndoGuard, recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { sessionContext } from "~/lib/auth/session";
import { loadDetailsAllowed, useDetailsAllowed } from "~/lib/calendars/detailsAllowed.sync";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { loadAudienceDefaults } from "~/lib/documents/documents.sync";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { failedSaveFor, groupRefusal, loadRecipientProfile, undoWith, unknownAction } from "../api";
import { DetailsOutsideCard } from "../details/DetailsOutsideCard";
import { FileAudienceCard } from "../details/FileAudienceCard";
import { groupSettingsAccess } from "../groupSettings";

// `…/settings/sharing`, Details' Sharing tab. Shared by web + native. Who sees
// new files (owners and admins), and the owners' switch for what members may
// send outside Caretook (calendars), both read from the device and saved
// through the API: online only. Anyone who can change neither goes to the
// Group tab.

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("detailsTabs.sharing"), t("pages.details.label")) }];
};

export { shouldRevalidate } from "../api";

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  if (!groupSettingsAccess(group.id, group.role).renameGroup)
    throw redirect(appUrls.groupSettings(params.groupId, "details"));
  const { db, user } = context.get(sessionContext);
  const allowedRows = await loadDetailsAllowed(db, params.groupId);
  // Only whether the API answers: the page is read-only without a connection.
  const { online } = await loadRecipientProfile(request, params.groupId, user.id);
  return { userId: user.id, online, allowedRows };
}

/**
 * Every change is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({ request, params, context }: Route.ClientActionArgs): Promise<Answered> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = formString(form, "intent");
  const forUser = formString(form, FOR_USER_FIELD);
  const asShownTo = { context: { forUser } };
  try {
    if (intent === "fileAudience") {
      const { db } = context.get(sessionContext);
      const before = await loadAudienceDefaults(db, groupId);
      const picked = {
        documentAudience: formString(form, "documentAudience"),
        entryFileAudience: formString(form, "entryFileAudience"),
      };
      const after = {
        documentAudience: FILE_AUDIENCES.find((a) => a === picked.documentAudience),
        entryFileAudience: FILE_AUDIENCES.find((a) => a === picked.entryFileAudience),
      };
      if (!after.documentAudience || !after.entryFileAudience || !before)
        return { ok: false, error: unknownAction(), issues: [] };
      // Only what changed is sent, so another device's change to the other default stays.
      const changed = {
        ...(after.documentAudience !== before.documentAudience && {
          documentAudience: after.documentAudience,
        }),
        ...(after.entryFileAudience !== before.entryFileAudience && {
          entryFileAudience: after.entryFileAudience,
        }),
      };
      if (Object.keys(changed).length === 0) return { ok: true };
      const undoable = editUndoGuard(forUser);
      await rpc.careGroup.update({ groupId, ...changed }, asShownTo);
      if (undoable())
        recordEdit({
          groupId,
          name: getGroup(context).name,
          key: `careGroup:${groupId}:fileAudience`,
          before,
          after: { ...before, ...changed },
          write: (prior) => undoWith(() => rpc.careGroup.update({ groupId, ...prior }, asShownTo)),
        });
      return { ok: true };
    }
    if (intent === "detailsOutside") {
      const allowed = formString(form, "allowed");
      if (allowed !== "on" && allowed !== "off") return { ok: false, error: unknownAction(), issues: [] };
      await rpc.calendars.group.setDetailsAllowed({ groupId, allowed: allowed === "on" }, asShownTo);
      return { ok: true };
    }
    return { ok: false, error: unknownAction(), issues: [] };
  } catch (e) {
    return failedSaveFor(e, forUser, groupRefusal);
  }
}

export default function GroupSharing({ loaderData }: Route.ComponentProps) {
  const { userId, online, allowedRows } = loaderData;
  const t = useText(groupSettings);
  const offline = useText(members)("offline");
  // Live from the device: a changed role shows without a reload.
  const group = useGroup();
  const detailsAllowed = useDetailsAllowed(group.id, allowedRows);
  if (!groupSettingsAccess(group.id, group.role).renameGroup)
    return <Navigate to={appUrls.groupSettings(group.id, "details")} replace />;

  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage
      key={userId}
      tabbed
      title={t("detailsTabs.sharing")}
      offlineNotice={online ? undefined : offline}
    >
      <FileAudienceCard userId={userId} groupId={group.id} editable={online} />
      {isOwnerRole(group.role) && (
        <DetailsOutsideCard
          userId={userId}
          groupId={group.id}
          allowed={detailsAllowed ?? true}
          editable={online}
        />
      )}
    </SettingsPage>
  );
}
