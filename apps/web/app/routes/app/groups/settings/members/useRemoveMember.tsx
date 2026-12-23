import type { ActionResult } from "~/lib/core/api";

import { members } from "@caretook/data/i18n";
import { useState } from "react";
import { useFetcher } from "react-router";
import { ConfirmDialog } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "./forUser";

export type RemoveTarget = { userId: string; name: string; isSelf: boolean };

/**
 * Removing a member, or leaving yourself: `ask` opens the one confirm
 * (`dialog`), whose yes posts `removeMember` to the route's action. `target`
 * is who it's about, `busy` while it runs, `error` why it was refused.
 */
export function useRemoveMember(userId: string) {
  const t = useText(members);
  const [confirming, setConfirming] = useState<RemoveTarget | null>(null);
  const [target, setTarget] = useState<RemoveTarget | null>(null);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const confirm = () => {
    if (!confirming) return;
    setTarget(confirming);
    setConfirming(null);
    void fetcher.submit(
      { intent: "removeMember", userId: confirming.userId, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
  };
  return {
    ask: setConfirming,
    target,
    busy,
    error: result && !result.ok ? result.error : undefined,
    dialog: (
      <ConfirmDialog
        open={!!confirming}
        title={
          confirming?.isSelf
            ? t("list.leaveConfirm")
            : t("list.removeConfirm", { name: confirming?.name ?? t("list.thisMember") })
        }
        confirmLabel={confirming?.isSelf ? t("list.leave") : t("list.remove")}
        onConfirm={confirm}
        onClose={() => setConfirming(null)}
      />
    ),
  };
}
