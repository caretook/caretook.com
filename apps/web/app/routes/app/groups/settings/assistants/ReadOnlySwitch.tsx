import type { ActionResult } from "~/lib/core/api";

import { connections } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { Message, ToggleField } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";

/**
 * The owners' read-only choice (online, while assistants are on). Either way
 * saves at once: it disconnects no one. The choice shows until the group's
 * row syncs back; a refused change shows what's saved, with the reason.
 */
export function ReadOnlySwitch({
  userId,
  readOnly,
}: {
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  readOnly: boolean;
}) {
  const t = useText(connections);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const failed = !busy && fetcher.data?.ok === false ? fetcher.data.error : null;
  // What we last sent, until the synced value says the same.
  const [wanted, setWanted] = useState<boolean | null>(null);
  if (wanted !== null && wanted === readOnly) setWanted(null);
  const shown = wanted !== null && !failed ? wanted : readOnly;

  const send = (on: boolean) => {
    setWanted(on);
    void fetcher.submit(
      { intent: "setReadOnly", readOnly: on ? "on" : "off", [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  return (
    <>
      <ToggleField
        label={t("assistants.readOnly.label")}
        help={t("assistants.readOnlyHelp")}
        checked={shown}
        disabled={busy}
        data-assistants-read-only-switch=""
        onChange={(event) => send(event.target.checked)}
      />
      <Message>
        {busy
          ? t("assistants.switch.saving")
          : fetcher.data?.ok
            ? shown
              ? t("assistants.readOnly.saved")
              : t("assistants.readOnly.savedOff")
            : ""}
      </Message>
      {failed && <Message tone="error">{failed}</Message>}
    </>
  );
}
