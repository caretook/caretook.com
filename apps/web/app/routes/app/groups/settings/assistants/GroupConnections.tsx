import type { ActionResult } from "~/lib/core/api";
import type { GroupConnection } from "./route";

import { connections as connectionsText } from "@caretook/data/i18n";
import { Bot } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "../../../settings/account/refusedFor";
import { memberName } from "../groupSettings";
import { connectionScopeLabel } from "./assistants";

/** Every member's connected assistants (owners and admins, online), each with Disconnect behind a confirm. */
export function GroupConnections({
  userId,
  connections,
}: {
  /** The user the page was loaded for, whom a change names. */
  userId: string;
  connections: GroupConnection[];
}) {
  const t = useText(connectionsText);
  const words = useWords();
  const format = useFormat();
  const fetcher = useFetcher<ActionResult>();
  const [pending, setPending] = useState<GroupConnection | null>(null);
  // What the last disconnect was, said once it has gone through.
  const [asked, setAsked] = useState<string | null>(null);
  const busy = fetcher.state !== "idle";
  const who = (c: GroupConnection) => memberName(c.memberName);

  const confirm = () => {
    if (!pending) return;
    setAsked(t("assistants.connections.disconnected", { who: who(pending), client: pending.clientName }));
    void fetcher.submit(
      { intent: "disconnect", id: pending.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setPending(null);
  };

  return (
    <SettingsCard id="group-connections" title={t("assistants.connections.title")}>
      {connections.length === 0 ? (
        <EmptyState>{t("assistants.connections.none")}</EmptyState>
      ) : (
        <List data-connections="">
          {connections.map((c) => (
            <ListRow
              key={c.id}
              data-connection={c.id}
              trailing={
                <Button
                  size="sm"
                  disabled={busy}
                  aria-label={t("assistants.connections.disconnectLabel", {
                    who: who(c),
                    client: c.clientName,
                  })}
                  onClick={() => setPending(c)}
                >
                  {t("assistants.connections.disconnect")}
                </Button>
              }
            >
              <div className="flex items-center gap-3">
                <Bot aria-hidden="true" className="text-muted size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {t("assistants.connections.who", { who: who(c), client: c.clientName })}
                  </p>
                  <p className="text-muted text-sm">
                    {connectionScopeLabel(c, words)} ·{" "}
                    {t("assistants.connections.connected", { when: format.ago(c.consentedAt) })} ·{" "}
                    {c.lastUsedAt
                      ? t("assistants.connections.lastUsed", { when: format.ago(c.lastUsedAt) })
                      : t("assistants.connections.notUsed")}
                  </p>
                </div>
              </div>
            </ListRow>
          ))}
        </List>
      )}
      <Message>
        {busy ? t("assistants.connections.disconnecting") : fetcher.data?.ok ? (asked ?? "") : ""}
      </Message>
      {!busy && fetcher.data && !fetcher.data.ok && <Message tone="error">{fetcher.data.error}</Message>}
      <ConfirmDialog
        open={!!pending}
        title={
          pending
            ? t("assistants.connections.confirmTitle", { who: who(pending), client: pending.clientName })
            : t("assistants.connections.confirmTitleClosing")
        }
        message={t("assistants.connections.confirmMessage")}
        confirmLabel={t("assistants.connections.disconnect")}
        onConfirm={confirm}
        onClose={() => setPending(null)}
      />
    </SettingsCard>
  );
}
