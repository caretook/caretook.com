import type { Route } from "./+types/route";
import type { Answered } from "../../../settings/account/refusedFor";
import type { ApiOutputs } from "~/lib/core/rpc";

import { CONNECTOR_READ_ONLY_BY_OWNER_LABEL } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { Link } from "react-router";
import { ConnectGuide } from "~/components/connectors";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { load } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { loadAssistantsSwitch, useAssistantsSetting } from "~/lib/care-groups/assistantsSwitch.sync";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";
import { failedSaveFor } from "../api";
import { AssistantsSwitch } from "./AssistantsSwitch";
import {
  assistantsAccess,
  assistantsExplained,
  assistantsIntent,
  assistantsStatus,
  OFFLINE_ASSISTANTS,
} from "./assistants";
import { GroupConnections } from "./GroupConnections";
import { ReadOnlySwitch } from "./ReadOnlySwitch";
import { useConnectionsFollowReadOnly } from "./useConnectionsFollowReadOnly";

// `…/settings/assistants`. Shared by web + native.
// Whether members may connect their own AI assistant comes from the
// device's copy (`care_group.connectors_enabled`, live, so it shows offline
// and follows another owner's change). Owners turn it on or off, online,
// through `careGroup.update` (off disconnects everyone; on reconnects no
// one). Owners and admins see every member's connection to the group and
// disconnect any of them (`connector.listForGroup`, `connector.revoke`),
// online only. Everyone else sees the status and a link to their own
// connections on Settings → Devices. After the switch, for everyone, the
// connect guide: the address and each client's steps,
// or the off note while the switch is off, with "Ask owners to turn this on"
// for everyone but owners (`connector.requestEnable`). While
// assistants are on, owners choose read only and everyone
// else sees it, from the same local row.

export const meta = () => [{ title: "Assistants · Group settings · Caretook" }];

export { shouldRevalidate } from "../api";

export type GroupConnection = ApiOutputs["connector"]["listForGroup"][number];

/** fetch fails with a TypeError when there's no connection. */
const offline = (e: unknown) => {
  if (e instanceof TypeError) return null;
  throw e;
};

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  const group = getGroup(context);
  const { db, user } = context.get(sessionContext);
  const switchRows = await loadAssistantsSwitch(db, groupId);
  // Only owners and admins read the group's connections; the others' page is all local.
  const connections = assistantsAccess(group.role).manage
    ? await load(request, rpc.connector.listForGroup({ groupId }, { context: { forUser: user.id } })).catch(
        offline,
      )
    : null;
  return { userId: user.id, switchRows, connections, online: connections !== null };
}

/**
 * Every change is made as the user the page was shown to, not the session's:
 * its check may have found someone else since.
 */
export async function clientAction({ request, params }: Route.ClientActionArgs): Promise<Answered> {
  const { groupId } = params;
  const form = await request.formData();
  const intent = assistantsIntent(form);
  const forUser = formString(form, FOR_USER_FIELD);
  const asShownTo = { context: { forUser } };
  try {
    if (intent?.intent === "setEnabled") {
      await rpc.careGroup.update({ groupId, connectorsEnabled: intent.enabled }, asShownTo);
      return { ok: true };
    }
    if (intent?.intent === "setReadOnly") {
      await rpc.careGroup.update({ groupId, connectorsReadOnly: intent.readOnly }, asShownTo);
      return { ok: true };
    }
    if (intent?.intent === "disconnect") {
      await rpc.connector.revoke({ grantId: intent.id }, asShownTo);
      return { ok: true };
    }
    return { ok: false, error: "Unknown action.", issues: [] };
  } catch (e) {
    // Already disconnected (by its member, another manager, or the switch): done.
    if (intent?.intent === "disconnect" && e instanceof ORPCError && e.code === "NOT_FOUND")
      return { ok: true };
    return failedSaveFor(e, forUser);
  }
}

export default function GroupAssistants({ loaderData }: Route.ComponentProps) {
  const { userId, switchRows, connections, online } = loaderData;
  const group = useGroup();
  const access = assistantsAccess(group.role);
  const { enabled, readOnly } = useAssistantsSetting(group.id, switchRows);
  useConnectionsFollowReadOnly(readOnly, !!switchRows[0]?.connectors_read_only, connections !== null);

  return (
    // Another user is another page: nothing asked or loaded for the last one is left in it.
    <SettingsPage
      key={userId}
      title="Assistants"
      offlineNotice={access.manage && !online ? OFFLINE_ASSISTANTS : undefined}
    >
      <SettingsCard id="assistants-switch" title="AI assistants">
        <p className="text-muted text-sm">{assistantsExplained(enabled && readOnly)}</p>
        {access.toggle && online ? (
          <AssistantsSwitch userId={userId} enabled={enabled} connected={connections?.length ?? 0} />
        ) : (
          <p data-assistants-status="" className="text-sm">
            {assistantsStatus(enabled, access.toggle)}
          </p>
        )}
        {enabled && access.toggle && online && <ReadOnlySwitch userId={userId} readOnly={readOnly} />}
        {enabled && readOnly && !(access.toggle && online) && (
          <p data-assistants-read-only="" className="text-sm">
            {CONNECTOR_READ_ONLY_BY_OWNER_LABEL}
          </p>
        )}
        {!access.manage && (
          <p className="text-sm" data-devices-link="">
            Your own connected assistants are in{" "}
            <Link to={appUrls.settings("devices")} className={LINK}>
              Settings → Devices
            </Link>
            .
          </p>
        )}
      </SettingsCard>
      <ConnectGuide
        place="group"
        groups={[{ role: group.role, enabled }]}
        canToggle={access.toggle}
        askGroupId={access.toggle ? undefined : group.id}
        userId={userId}
      />
      {access.manage && online && connections && (
        <GroupConnections userId={userId} connections={connections} />
      )}
    </SettingsPage>
  );
}
