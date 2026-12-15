import { frame } from "@caretook/data/i18n";
import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { applyUpdate, waitingWorker } from "~/lib/app-shell/serviceWorkerRegister";

/**
 * The update notice: while a new version waits, a toast whose Reload hands
 * over to it and reloads once it has taken over. Reload runs once (the toast
 * closes); the toast goes when the waiting worker does.
 */
export function useUpdateNotice() {
  const t = useText(frame);
  const worker = useSyncExternalStore(waitingWorker.subscribe, waitingWorker.get, () => null);
  useEffect(() => {
    if (!worker) return;
    const id = toast({
      message: t("update.ready"),
      action: {
        label: t("update.reload"),
        onAction: () => applyUpdate(worker, navigator.serviceWorker, () => window.location.reload()),
      },
      timeout: null,
      data: { "data-update-notice": "" },
    });
    return () => dismissToast(id);
  }, [worker, t]);
}
