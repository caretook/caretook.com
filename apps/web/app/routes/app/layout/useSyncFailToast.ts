import { frame } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A toast the first time an upload fails while the frame is up, once: the
 * retries that fail again, or fail after one succeeded, show none. The header's
 * indicator keeps the warning on screen while it lasts.
 */
export function useSyncFailToast(failed: boolean) {
  const t = useText(frame);
  const told = useRef(false);
  useEffect(() => {
    if (!failed || told.current) return;
    told.current = true;
    toast({ message: t("sync.failedToast"), data: { "data-sync-failed-toast": "" } });
  }, [failed, t]);
}
