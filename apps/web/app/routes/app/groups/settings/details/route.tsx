import type { Route } from "./+types/route";
import type { ReactNode } from "react";
import type { Answered } from "~/lib/auth/refusedFor";

import { FILE_AUDIENCES } from "@caretook/data/domain";
import { groupSettings, members } from "@caretook/data/i18n";
import { isOwnerRole } from "@caretook/data/permissions";
import { EASY_TILE_COUNT } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { UserRound } from "lucide-react";
import { Link, redirect } from "react-router";
import { ExportCard } from "~/components/export";
import { StorageUsage } from "~/components/documents/StorageUsage";
import { Detail, Details, SettingsCard, SettingsPage } from "~/components/settings";
import { EmptyState, LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { editUndoGuard, recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { loadDetailsAllowed, useDetailsAllowed } from "~/lib/calendars/detailsAllowed.sync";
import { loadAudienceDefaults } from "~/lib/documents/documents.sync";
import { waitForMembershipGone } from "~/lib/care-groups/members.sync";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { failedSaveFor, loadRecipientProfile } from "../api";
import { GroupNameForm, RecipientTimeZoneForm } from "./DetailsForms";
import { DeleteGroupCard } from "./DeleteGroupCard";
import { DetailsOutsideCard } from "./DetailsOutsideCard";
import { EasyTilesCard } from "./EasyTilesCard";
import { FileAudienceCard } from "./FileAudienceCard";
import {
  groupSettingsAccess,
  parseGroupName,
  parseRecipientTimeZone,
  parseEasyTilesChoice,
  tileFieldName,
  timeZoneLabel,
} from "../groupSettings";
import { errorText } from "~/lib/i18n/errorText";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// `…/settings/details`. Shared by web + native. The group's name and the
// recipient's time zone come from the device's local copy (live, so they work
// offline and follow other members' changes); saving goes through the API:
// online only. The rest of the recipient is edited on their profile
// (`appUrls.profile`), linked from here. Easy mode's tiles card is the
// group's too (`careGroup.update`'s `easyTiles`). Owners also get the
// "Details outside Caretook" switch (calendars), read from the device, and
// the "Delete care group" card, last. Saving the name or the time zone
// offers Undo (`recordEdit`), which sends the old value back through the
// same call, as the same user, and only while that user still holds the
// device (`editUndoGuard`).

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("details.title"), t("title")) }];
};

export { shouldRevalidate } from "../api";

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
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
    if (intent === "renameGroup") {
      const parsed = parseGroupName({ name: formString(form, "name") });
      if (!parsed.ok) return parsed;
      const group = getGroup(context);
      const undoable = editUndoGuard(forUser);
      await rpc.careGroup.update({ groupId, ...parsed.data }, asShownTo);
      if (undoable())
        recordEdit({
          groupId,
          name: parsed.data.name,
          key: `careGroup:${groupId}`,
          before: { name: group.name },
          after: parsed.data,
          write: (prior) => undoWith(() => rpc.careGroup.update({ groupId, ...prior }, asShownTo)),
        });
      return { ok: true };
    }
    if (intent === "updateRecipient") {
      const parsed = parseRecipientTimeZone({ timeZone: formString(form, "timeZone") });
      if (!parsed.ok) return parsed;
      const { recipient } = getGroup(context);
      const undoable = editUndoGuard(forUser);
      await rpc.careGroup.updateRecipient({ groupId, ...parsed.data }, asShownTo);
      // A zone not yet known can't be put back (the API sets a zone, never clears one).
      if (recipient?.timeZone && undoable())
        recordEdit({
          groupId,
          name: recipient.displayName,
          key: `careRecipient:${recipient.id}`,
          before: { timeZone: recipient.timeZone },
          after: parsed.data,
          write: (prior) => undoWith(() => rpc.careGroup.updateRecipient({ groupId, ...prior }, asShownTo)),
        });
      return { ok: true };
    }
    if (intent === "easyTiles") {
      const parsed = parseEasyTilesChoice({
        mode: formString(form, "mode"),
        tiles: Array.from({ length: EASY_TILE_COUNT }, (_, i) => formString(form, tileFieldName(i))),
      });
      if (!parsed.ok) return parsed;
      await rpc.careGroup.update({ groupId, ...parsed.data }, asShownTo);
      return { ok: true };
    }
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

/** What an unknown intent says, in the language in use now. */
const unknownAction = () => textOf(members)("unknownAction");

/** An Undo's write through the API: a refusal or no connection fails the Undo. */
const undoWith = async (send: () => Promise<unknown>): Promise<{ ok: boolean }> => {
  try {
    await send();
    return { ok: true };
  } catch {
    return { ok: false };
  }
};

/** A refused delete's reason: the care group rules' messages are written for people. */
const groupRefusal = (e: unknown): string | null => {
  if (!(e instanceof ORPCError)) return null;
  const code = (e.data as { code?: unknown } | undefined)?.code;
  return typeof code === "string" && code.startsWith("careGroupService:") ? errorText(e) : null;
};

/** The link to the recipient's profile: the words are the translated text's, the icon is the page's. */
function ProfileLink({ to, children }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className={`${LINK} inline-flex items-center gap-1`}>
      <UserRound className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}

export default function GroupDetails({ loaderData }: Route.ComponentProps) {
  const { userId, online, allowedRows } = loaderData;
  const t = useText(groupSettings);
  const offline = useText(members)("offline");

  // Live from the device: a rename or a changed role shows without a reload.
  const group = useGroup();
  const access = groupSettingsAccess(group.id, group.role);
  const detailsAllowed = useDetailsAllowed(group.id, allowedRows);

  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} title={t("details.title")} offlineNotice={online ? undefined : offline}>
      {/* Each part of the page is one <section> card; later parts are appended after the last one. */}
      <SettingsCard id="group-details" title={t("details.group.title")}>
        {online && access.renameGroup ? (
          <GroupNameForm userId={userId} name={group.name} />
        ) : (
          <Details>
            <Detail label={t("details.group.name")} value={group.name} />
          </Details>
        )}
      </SettingsCard>

      <SettingsCard id="care-recipient" title={t("details.recipient.title")}>
        {!group.recipient ? (
          <EmptyState>{t("details.recipient.none")}</EmptyState>
        ) : (
          <>
            {online && access.editRecipient ? (
              <RecipientTimeZoneForm userId={userId} timeZone={group.recipient.timeZone ?? null} />
            ) : (
              <Details>
                <Detail
                  label={t("details.recipient.timeZone")}
                  value={group.recipient.timeZone ? timeZoneLabel(group.recipient.timeZone) : null}
                />
              </Details>
            )}
            <p className="text-sm" data-profile-note="">
              <RichText
                of={groupSettings}
                k="details.recipient.profileNote"
                values={{ name: group.recipient.displayName }}
                parts={{ profile: <ProfileLink to={appUrls.profile(group.id)} /> }}
              />
            </p>
          </>
        )}
      </SettingsCard>

      <EasyTilesCard
        userId={userId}
        groupId={group.id}
        displayName={group.recipient?.displayName ?? group.displayName}
        editable={online && access.renameGroup}
      />

      {access.renameGroup && <FileAudienceCard userId={userId} groupId={group.id} editable={online} />}

      <ExportCard key={group.id} scope="group" userId={userId} groupId={group.id} groupName={group.name} />
      <StorageUsage scope="group" groupId={group.id} />

      {isOwnerRole(group.role) && (
        <DetailsOutsideCard
          userId={userId}
          groupId={group.id}
          allowed={detailsAllowed ?? true}
          editable={online}
        />
      )}

      {isOwnerRole(group.role) && <DeleteGroupCard userId={userId} name={group.name} editable={online} />}
    </SettingsPage>
  );
}
