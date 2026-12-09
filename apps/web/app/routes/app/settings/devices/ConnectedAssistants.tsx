import type { DevicesActionResult, MyConnection } from "./route";

import { connectPage, settings } from "@caretook/data/i18n";
import { Bot } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { FOR_USER_FIELD } from "../account/refusedFor";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

/**
 * Settings → Devices' "Connected assistants": the AI assistants the member
 * connected (Claude, ChatGPT…), each to one care group, with Disconnect
 * behind a confirm. Online only, like the sessions above it.
 */
export function ConnectedAssistants({
  userId,
  connections,
}: {
  userId: string;
  connections: MyConnection[];
}) {
  const t = useText(settings);
  const tc = useText(connectPage);
  const format = useFormat();
  const groupOf = (c: MyConnection) => c.groupName ?? t("assistants.unnamedGroup");
  // What the assistant may do; a scope this build doesn't know shows as it is.
  const scopeOf = ({ scope, readOnlyByOwner }: MyConnection) =>
    readOnlyByOwner
      ? tc("scope.readOnlyByOwner")
      : scope === "read" || scope === "readWrite"
        ? tc(`scope.${scope}`)
        : scope;
  const fetcher = useFetcher<DevicesActionResult>();
  const [pending, setPending] = useState<MyConnection | null>(null);
  // What the last disconnect was, said once it has gone through.
  const [asked, setAsked] = useState<string | null>(null);
  const busy = fetcher.state !== "idle";

  const confirm = () => {
    if (!pending) return;
    setAsked(t("assistants.disconnected", { name: pending.clientName, group: groupOf(pending) }));
    void fetcher.submit(
      { intent: "disconnect", id: pending.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setPending(null);
  };

  return (
    <SettingsCard id="connected-assistants" title={t("assistants.title")}>
      {connections.length === 0 ? (
        <EmptyState>{t("assistants.none")}</EmptyState>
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
                  aria-label={t("assistants.disconnectFrom", { name: c.clientName, group: groupOf(c) })}
                  onClick={() => setPending(c)}
                >
                  {t("assistants.disconnect")}
                </Button>
              }
            >
              <div className="flex items-center gap-3">
                <Bot aria-hidden="true" className="text-muted size-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {c.clientName} · {groupOf(c)}
                  </p>
                  <p className="text-muted text-sm">
                    {scopeOf(c)} · {t("assistants.connected", { when: format.ago(c.consentedAt) })} ·{" "}
                    {c.lastUsedAt
                      ? t("assistants.lastUsed", { when: format.ago(c.lastUsedAt) })
                      : t("assistants.notUsed")}
                  </p>
                </div>
              </div>
            </ListRow>
          ))}
        </List>
      )}
      <Message>{busy ? t("assistants.disconnecting") : fetcher.data?.ok ? (asked ?? "") : ""}</Message>
      {!busy && fetcher.data && !fetcher.data.ok && <Message tone="error">{fetcher.data.error}</Message>}
      <ConfirmDialog
        open={!!pending}
        title={
          pending
            ? t("assistants.disconnectTitle", { name: pending.clientName })
            : t("assistants.disconnectTitleClosing")
        }
        message={pending ? t("assistants.disconnectMessage", { group: groupOf(pending) }) : null}
        confirmLabel={t("assistants.disconnect")}
        onConfirm={confirm}
        onClose={() => setPending(null)}
      />
    </SettingsCard>
  );
}
