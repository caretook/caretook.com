import type { ActionResult } from "~/lib/core/api";

import { common, groupSettings, settings } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Message, ToggleField } from "~/components/ui";
import { googleNamed, useGoogleStatus } from "~/lib/calendars/useGoogleStatus";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

const EXPLAINED = {
  named: "details.outside.explained",
  soon: "details.outside.explainedGoogleSoon",
  unnamed: "details.outside.explainedNoGoogle",
} as const;

/**
 * The owners' switch for what members may send outside Caretook (calendars):
 * online, through `calendars.group.setDetailsAllowed`, as `userId` (the user
 * the page was loaded for). `allowed` is the
 * device's copy (live); the choice shows while it saves and until the
 * group's row syncs back, and a refused change shows what's saved with the
 * reason. Offline it's a status line. Online it reads whether this server
 * has Google set up, for how the card names Google Calendar (`googleNamed`).
 */
export function DetailsOutsideCard({
  userId,
  groupId,
  allowed,
  editable,
}: {
  userId: string;
  groupId: string;
  allowed: boolean;
  editable: boolean;
}) {
  const t = useText(groupSettings);
  const shared = useText(common);
  const saved = useText(settings);
  const google = googleNamed(useGoogleStatus(userId, groupId, editable).status);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const failed = !busy && fetcher.data?.ok === false ? fetcher.data.error : null;
  // What we last sent, until the synced value says the same.
  const [wanted, setWanted] = useState<boolean | null>(null);
  if (wanted !== null && wanted === allowed) setWanted(null);
  const shown = wanted !== null && !failed ? wanted : allowed;

  const send = (on: boolean) => {
    setWanted(on);
    void fetcher.submit(
      { intent: "detailsOutside", allowed: on ? "on" : "off", [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  return (
    <SettingsCard id="details-outside-allowed" title={t("details.outside.title")}>
      <p className="text-muted text-sm">{t(EXPLAINED[google])}</p>
      {editable ? (
        <ToggleField
          label={t("details.outside.label")}
          checked={shown}
          busy={busy}
          data-details-allowed=""
          onChange={(event) => send(event.target.checked)}
        />
      ) : (
        <p className="text-sm" data-details-allowed-status="">
          {allowed ? t("details.outside.on") : t("details.outside.off")}
        </p>
      )}
      <Message>{busy ? shared("actions.saving") : fetcher.data?.ok ? saved("saved.done") : ""}</Message>
      {failed && <Message tone="error">{failed}</Message>}
    </SettingsCard>
  );
}
