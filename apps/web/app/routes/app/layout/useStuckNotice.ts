import { frame } from "@caretook/data/i18n";
import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { stuckDatabase } from "~/lib/sync/stuckDatabase";
import { useHeldNotice } from "./useHeldNotice";

const reloadPage = () => window.location.reload();

/**
 * The stuck notice (B-1046): while `stuckDatabase` is set, a toast, with no
 * time limit, whose Reload reloads the page. Its x dismisses it; a new stuck
 * time (the next stuck resume) shows it again. The toast goes when the store clears.
 */
export function useStuckNotice(reload: () => void = reloadPage) {
  const t = useText(frame);
  const stuck = useSyncExternalStore(stuckDatabase.subscribe, stuckDatabase.get, () => null);
  useEffect(() => {
    if (stuck === null) return;
    const id = toast({
      message: t("stuck.message"),
      action: { label: t("update.reload"), onAction: reload },
      timeout: null,
      data: { "data-stuck-notice": "" },
    });
    return () => dismissToast(id);
  }, [stuck, t, reload]);
}

/** Runs `useStuckNotice` and `useHeldNotice`; draws nothing. A component, so the frame can load it off its first load. */
export function StuckNotice() {
  useStuckNotice();
  useHeldNotice();
  return null;
}
