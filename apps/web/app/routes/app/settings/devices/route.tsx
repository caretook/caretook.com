import type { Route } from "./+types/route";
import type { ApiOutputs } from "~/lib/core/rpc";
import type { Answered } from "~/lib/auth/refusedFor";
import type { GroupRow } from "~/lib/care-groups/myGroups.sync";
import type { DeviceRow } from "./devices";

import { settings } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { sessionContext } from "~/lib/auth/session";
import { myGroupsQuery } from "~/lib/care-groups/myGroups.sync";
import { formString } from "~/lib/core/form";
import { load } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { readRows } from "~/lib/timeline/timeline.sync";
import { currentSession, listSessions, OFFLINE, revokeOtherSessions, revokeSession } from "./authCalls";
import { AssistantsLink } from "./AssistantsLink";
import { ConnectedAssistants } from "./ConnectedAssistants";
import { DeviceList } from "./DeviceList";
import { connectionIntent, deviceRows, devicesIntent } from "./devices";
import { FOR_USER_FIELD, refusedFor } from "~/lib/auth/refusedFor";
import { settingsMeta } from "../settingsTitle";

// `/app/settings/devices` (security review S-3): every
// browser signed in to this account, and signing one out, or every other one.
// Better Auth's own session calls, so online only. A device signed out here
// can't sign in to PowerSync again once its token (15 minutes) runs out, and
// goes to sign-in the next time it's online. Session tokens never reach the
// page: the action looks the token up by the session's id.
//
// After the sessions, the member's connected AI assistants:
// `connector.listMine` and `connector.revoke`, online too. Their
// tokens never reach the page either. How to connect one is on a group's
// Assistants page, which a line under them opens (`AssistantsLink`).

export const meta = () => settingsMeta("devices");

export type DevicesActionResult = { ok: true } | { ok: false; error: string };

export type MyConnection = ApiOutputs["connector"]["listMine"][number];

/** `userId`'s connected assistants; OFFLINE when the request never reached the server. */
const listConnections = (request: Request, userId: string): Promise<MyConnection[] | typeof OFFLINE> =>
  load(request, rpc.connector.listMine(undefined, { context: { forUser: userId } })).catch((e: unknown) => {
    // fetch fails with a TypeError when there's no connection.
    if (e instanceof TypeError) return OFFLINE;
    throw e;
  });

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user, db } = context.get(sessionContext);
  const [sessions, current, connections, groupRows] = await Promise.all([
    listSessions(request, user.id),
    currentSession(request),
    listConnections(request, user.id),
    readRows<GroupRow>(db, myGroupsQuery(user.id)),
  ]);
  if (sessions === OFFLINE || current === OFFLINE || connections === OFFLINE)
    return {
      online: false as const,
      devices: [] as DeviceRow[],
      connections: [] as MyConnection[],
      userId: user.id,
      groupRows,
    };
  return {
    online: true as const,
    devices: deviceRows(sessions ?? [], current?.session.id ?? null),
    connections,
    userId: user.id,
    groupRows,
  };
}

export async function clientAction({
  request,
}: Route.ClientActionArgs): Promise<DevicesActionResult | Answered> {
  const form = await request.formData();
  const disconnect = connectionIntent(form);
  if (disconnect) return disconnectAssistant(disconnect.id, formString(form, FOR_USER_FIELD));
  const intent = devicesIntent(form);
  if (!intent) return { ok: false, error: textOf(settings)("devices.signOutFailed") };
  if (intent.intent === "signOutOthers") {
    const done = await revokeOtherSessions(request, intent.userId);
    return done === OFFLINE ? { ok: false, error: textOf(settings)("devices.offline") } : { ok: true };
  }
  const [sessions, current] = await Promise.all([
    listSessions(request, intent.userId),
    currentSession(request),
  ]);
  if (sessions === OFFLINE || current === OFFLINE)
    return { ok: false, error: textOf(settings)("devices.offline") };
  // This device signs out through Sign out, never here; a session already gone is done.
  if (intent.id === current?.session.id)
    return { ok: false, error: textOf(settings)("devices.signOutFailed") };
  const target = sessions?.find((s) => s.id === intent.id);
  if (!target) return { ok: true };
  const done = await revokeSession(request, intent.userId, target.token);
  return done === OFFLINE ? { ok: false, error: textOf(settings)("devices.offline") } : { ok: true };
}

/** Disconnect one of `userId`'s assistants; one already gone is done. */
const disconnectAssistant = async (
  grantId: string,
  userId: string,
): Promise<DevicesActionResult | Answered> => {
  try {
    await rpc.connector.revoke({ grantId }, { context: { forUser: userId } });
    return { ok: true };
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: textOf(settings)("devices.offline") };
    if (e instanceof ORPCError && e.code === "NOT_FOUND") return { ok: true };
    return refusedFor(e, userId, {
      ok: false,
      error: textOf(settings)("assistants.disconnectFailed"),
      issues: [],
    });
  }
};

export default function DevicesSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  const { online, devices, connections, userId, groupRows } = loaderData;
  return (
    <SettingsPage
      id="devices"
      title={t("pages.devices.label")}
      offlineNotice={online ? undefined : t("devices.offline")}
    >
      {online && (
        <SettingsCard>
          <p className="text-muted text-sm">{t("devices.help")}</p>
          <DeviceList key={userId} userId={userId} devices={devices} />
        </SettingsCard>
      )}
      {online && (
        <ConnectedAssistants key={`assistants-${userId}`} userId={userId} connections={connections} />
      )}
      {online && <AssistantsLink key={`link-${userId}`} userId={userId} initial={groupRows} />}
    </SettingsPage>
  );
}
