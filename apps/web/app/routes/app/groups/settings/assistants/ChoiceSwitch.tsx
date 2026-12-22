import type { ActionResult } from "~/lib/core/api";
import type { ReactNode } from "react";

import { connections } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { Message, ToggleField } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

/**
 * One of the owners' choices about assistants (online, while assistants are
 * on): read only, or seeing files. Either way saves at once: it disconnects
 * no one. The choice shows until the group's row syncs back; a refused change
 * shows what's saved, with the reason.
 */
export function ChoiceSwitch({
  userId,
  on,
  intent,
  field,
  label,
  help,
  saved,
  savedOff,
}: {
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  /** The saved choice. */
  on: boolean;
  /** The form's post: `intent`, with "on" or "off" in `field`. */
  intent: "setReadOnly" | "setFiles";
  field: "readOnly" | "files";
  label: string;
  help: ReactNode;
  saved: string;
  savedOff: string;
}) {
  const t = useText(connections);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const failed = !busy && fetcher.data?.ok === false ? fetcher.data.error : null;
  // What we last sent, until the synced value says the same.
  const [wanted, setWanted] = useState<boolean | null>(null);
  if (wanted !== null && wanted === on) setWanted(null);
  const shown = wanted !== null && !failed ? wanted : on;

  const send = (next: boolean) => {
    setWanted(next);
    void fetcher.submit(
      { intent, [field]: next ? "on" : "off", [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };

  return (
    <>
      <ToggleField
        label={label}
        help={help}
        checked={shown}
        disabled={busy}
        data-assistants-choice={intent}
        onChange={(event) => send(event.target.checked)}
      />
      <Message>
        {busy ? t("assistants.switch.saving") : fetcher.data?.ok ? (shown ? saved : savedOff) : ""}
      </Message>
      {failed && <Message tone="error">{failed}</Message>}
    </>
  );
}
