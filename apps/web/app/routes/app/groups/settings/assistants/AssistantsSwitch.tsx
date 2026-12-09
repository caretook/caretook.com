import type { ActionResult } from "~/lib/core/api";

import { connections } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { ConfirmDialog, Message, ToggleField } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";
import { turnOffMessage } from "./assistants";

/**
 * The owners' switch (online). Turning it on saves at once; turning it off
 * asks first, saying how many assistants it disconnects. The choice shows
 * while it saves and until the group's row syncs back; a refused change
 * shows what's saved, with the reason.
 */
export function AssistantsSwitch({
  userId,
  enabled,
  connected,
}: {
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  enabled: boolean;
  connected: number;
}) {
  const t = useText(connections);
  const words = useWords();
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const failed = !busy && fetcher.data?.ok === false ? fetcher.data.error : null;
  // What we last sent, until the synced value says the same.
  const [wanted, setWanted] = useState<boolean | null>(null);
  if (wanted !== null && wanted === enabled) setWanted(null);
  const shown = wanted !== null && !failed ? wanted : enabled;
  const [confirming, setConfirming] = useState(false);

  const send = (on: boolean) => {
    setWanted(on);
    void fetcher.submit(
      { intent: "setEnabled", enabled: on ? "on" : "off", [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  return (
    <>
      <ToggleField
        label={t("assistants.switch.label")}
        checked={shown}
        disabled={busy}
        data-assistants-switch=""
        onChange={(event) => (event.target.checked ? send(true) : setConfirming(true))}
      />
      <Message>
        {busy
          ? t("assistants.switch.saving")
          : fetcher.data?.ok
            ? shown
              ? t("assistants.switch.on")
              : t("assistants.switch.off")
            : ""}
      </Message>
      {failed && <Message tone="error">{failed}</Message>}
      <ConfirmDialog
        open={confirming}
        title={t("assistants.switch.turnOffTitle")}
        message={turnOffMessage(connected, words)}
        confirmLabel={t("assistants.switch.turnOff")}
        onConfirm={() => {
          setConfirming(false);
          send(false);
        }}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
