import type { Route } from "./+types/route";

import { connections, entryPage, groupSettings } from "@caretook/data/i18n";
import { redirect } from "react-router";
import { SettingsPage } from "~/components/settings";
import { PageBack } from "~/components/shell";
import { Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { loadCalendarSettings, useCalendarSettings } from "~/lib/calendars/calendarSettings";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { RemindersCard } from "../settings/calendar/RemindersCard";

// `…/reminders`: an easy role's own reminders for this group (calendars).
// Shared by web + native. Group settings are closed to the easy roles, so
// their account menu opens this page: the Reminders card of Calendar &
// reminders, alone, with the same settings and the same copy offline. Every
// other role is sent to that page, and `easyModeLock.ts` sends an easy role
// from there to here.

export const meta = () => [{ title: pageTitle(textOf(connections)("calendar.reminders.title")) }];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  if (!getGroup(context).easyRole) throw redirect(appUrls.calendarSettings(groupId));
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadCalendarSettings(request, user.id, groupId)) };
}

export default function Reminders({ loaderData }: Route.ComponentProps) {
  const { userId, online } = loaderData;
  const { id: groupId } = useGroup();
  const t = useText(connections);
  const page = useText(entryPage);
  const group = useText(groupSettings);
  const settings = useCalendarSettings(userId, groupId, loaderData.settings);

  return (
    <Page>
      <PageBack to={appUrls.timeline(groupId)} label={page("back.timeline")} className="min-h-11" />
      <SettingsPage
        id="reminders"
        title={t("calendar.reminders.title")}
        offline={!online}
        // With nothing on the device the card says it needs a connection, and there is no change to keep.
        offlineNotice={online || !settings ? undefined : group("calendar.offline")}
      >
        <RemindersCard groupId={groupId} userId={userId} settings={settings} online={online} alone />
      </SettingsPage>
    </Page>
  );
}
