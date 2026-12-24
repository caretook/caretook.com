import type { Route } from "./+types/route";
import type { Answered } from "~/lib/auth/refusedFor";

import { connections, groupSettings } from "@caretook/data/i18n";
import { SettingsPage } from "~/components/settings";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { loadCalendarSettings, useCalendarSettings } from "~/lib/calendars/calendarSettings";
import { loadDetailsAllowed, useDetailsAllowed } from "~/lib/calendars/detailsAllowed.sync";
import { googleComingSoon, useGoogleStatus } from "~/lib/calendars/useGoogleStatus";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formString } from "~/lib/core/form";
import { textOf } from "~/lib/i18n/text";
import { onDemo } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";
import { failedSaveFor } from "../api";
import { FOR_USER_FIELD } from "../members/forUser";
import { CARD_ACTIONS } from "./cardActions";
import { DetailsCard } from "./DetailsCard";
import { FeedCard } from "./FeedCard";
import { GoogleCard } from "./GoogleCard";
import { showsGoogleCard } from "./googleCardView";
import { RemindersCard } from "./RemindersCard";

// `…/settings/calendar`: Calendar & reminders (calendars).
// Shared by web + native; every member, viewers included, sees their own.
// The settings are server-only (`calendars.settings.*`), so the page needs a
// connection; offline it shows this device's copy, and a change made then
// is sent when it loads online again (`loadCalendarSettings`). The owners'
// switch comes from the device (`care_group.details_outside_allowed`, live).
//
// Four cards, in order, each its own file and region: Reminders, Calendar
// feed, Google Calendar (web only) and Details outside Caretook. A card
// that posts adds its handler to CARD_ACTIONS. The demo build shows neither
// the feed nor Google Calendar: its server refuses both.

export const meta = () => {
  const t = textOf(connections);
  return [{ title: pageTitle(t("meta.calendar"), t("meta.section")) }];
};

export { shouldRevalidate } from "../api";

/** Google Calendar connects through web-only routes: the native app has no card for it. */
const SHOWS_GOOGLE = showsGoogleCard(import.meta.env.BUILD_TARGET);

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  getGroup(context);
  const { user, db } = context.get(sessionContext);
  const allowedRows = await loadDetailsAllowed(db, groupId);
  const { online, settings } = await loadCalendarSettings(request, user.id, groupId);
  return { userId: user.id, allowedRows, online, settings };
}

export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<Answered> {
  const form = await request.formData();
  const action = CARD_ACTIONS[formString(form, "intent")];
  if (!action) return { ok: false, error: textOf(connections)("unknownAction"), issues: [] };
  try {
    return await action({ groupId: params.groupId, form });
  } catch (e) {
    return failedSaveFor(e, formString(form, FOR_USER_FIELD));
  }
}

export default function CalendarSettingsPage({ loaderData }: Route.ComponentProps) {
  const { userId, allowedRows, online } = loaderData;
  const t = useText(groupSettings);
  const own = useText(connections);
  const group = useGroup();
  const settings = useCalendarSettings(userId, group.id, loaderData.settings);
  const allowed = useDetailsAllowed(group.id, allowedRows);
  // Read once, for the Google and Details cards (Details follows it on native too).
  const google = useGoogleStatus(userId, group.id, online);
  const card = { groupId: group.id, userId, settings, online };
  const demo = onDemo();

  return (
    <SettingsPage
      title={own("calendar.title")}
      offline={!online}
      // With nothing on the device each card says it needs a connection, and there is no change to keep.
      offlineNotice={online || !settings ? undefined : t("calendar.offline")}
    >
      <RemindersCard {...card} />
      {/* Keyed by user: one's new feed link is never shown to another. */}
      {!demo && <FeedCard key={`feed-${userId}`} {...card} />}
      {SHOWS_GOOGLE && !demo && <GoogleCard key={`google-${userId}`} {...card} google={google} />}
      <DetailsCard
        {...card}
        allowed={allowed}
        recipient={group.recipient?.displayName ?? group.displayName}
        googleSoon={googleComingSoon(google.status)}
      />
    </SettingsPage>
  );
}
