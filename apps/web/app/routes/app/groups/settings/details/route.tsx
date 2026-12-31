import type { Route } from "./+types/route";
import type { ReactNode } from "react";
import type { Answered } from "~/lib/auth/refusedFor";

import { groupSettings, members } from "@caretook/data/i18n";
import { EASY_TILE_COUNT } from "@caretook/data/schema";
import { MapPin, UserRound } from "lucide-react";
import { Link } from "react-router";
import { Detail, Details, SettingsCard, SettingsPage } from "~/components/settings";
import { EmptyState, LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { editUndoGuard, recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { feltSave } from "~/lib/core/savedTap";
import { sessionContext } from "~/lib/auth/session";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { failedSaveFor, groupRefusal, loadRecipientProfile, undoWith, unknownAction } from "../api";
import { GroupNameForm } from "./DetailsForms";
import { EasyTilesCard } from "./EasyTilesCard";
import {
  groupSettingsAccess,
  parseGroupName,
  parseEasyTilesChoice,
  tileFieldName,
  timeZoneLabel,
} from "../groupSettings";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// `…/settings/details`, Details' Group tab. Shared by web + native. The group's name and the
// recipient's time zone (shown as text) come from the device's local copy
// (live, so they work offline and follow other members' changes); saving the
// name goes through the API: online only. The rest of the recipient, the time
// zone too, is edited on their profile (`appUrls.profile`, and its Location
// sheet), linked from here. Easy mode's tiles card is the
// group's too (`careGroup.update`'s `easyTiles`). Saving the name
// offers Undo (`recordEdit`), which sends the old value back through the
// same call, as the same user, and only while that user still holds the
// device (`editUndoGuard`).

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("detailsTabs.details"), t("pages.details.label")) }];
};

export { shouldRevalidate } from "../api";

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { user } = context.get(sessionContext);
  // Only whether the API answers: the page is read-only without a connection.
  const { online } = await loadRecipientProfile(request, params.groupId, user.id);
  return { userId: user.id, online };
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
    if (intent === "easyTiles") {
      const parsed = parseEasyTilesChoice({
        mode: formString(form, "mode"),
        tiles: Array.from({ length: EASY_TILE_COUNT }, (_, i) => formString(form, tileFieldName(i))),
      });
      if (!parsed.ok) return parsed;
      await rpc.careGroup.update({ groupId, ...parsed.data }, asShownTo);
      // Here, not left to the form's Save row: the saved values remount the form.
      feltSave("form");
      return { ok: true };
    }
    return { ok: false, error: unknownAction(), issues: [] };
  } catch (e) {
    return failedSaveFor(e, forUser, groupRefusal);
  }
}

/** The link to the recipient's profile: the words are the translated text's, the icon is the page's. */
function ProfileLink({
  to,
  icon: Icon = UserRound,
  children,
}: {
  to: string;
  icon?: typeof UserRound;
  children?: ReactNode;
}) {
  return (
    <Link to={to} className={`${LINK} inline-flex items-center gap-1`}>
      <Icon className="size-4" aria-hidden="true" />
      {children}
    </Link>
  );
}

export default function GroupDetails({ loaderData }: Route.ComponentProps) {
  const { userId, online } = loaderData;
  const t = useText(groupSettings);
  const offline = useText(members)("offline");

  // Live from the device: a rename or a changed role shows without a reload.
  const group = useGroup();
  const access = groupSettingsAccess(group.id, group.role);

  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage
      key={userId}
      tabbed
      title={t("detailsTabs.details")}
      offlineNotice={online ? undefined : offline}
    >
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
            <Details>
              <Detail
                label={t("details.recipient.timeZone")}
                value={group.recipient.timeZone ? timeZoneLabel(group.recipient.timeZone) : null}
              />
            </Details>
            {online && access.editRecipient && (
              <p className="text-sm" data-location-note="">
                <RichText
                  of={groupSettings}
                  k="details.recipient.locationNote"
                  values={{ name: group.recipient.displayName }}
                  parts={{
                    location: <ProfileLink to={appUrls.profile(group.id, "location")} icon={MapPin} />,
                  }}
                />
              </p>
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
    </SettingsPage>
  );
}
