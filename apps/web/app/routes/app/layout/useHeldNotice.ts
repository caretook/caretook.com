import { frame } from "@caretook/data/i18n";
import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, toast } from "~/components/ui";
import { heldReload } from "~/lib/app-shell/unsaved";
import { useText } from "~/lib/i18n/useText";

/**
 * The held notice (B-4132): a tap whose code is missing after a deploy did nothing, since the reload it needs
 * would lose what waits in Jot. A toast, with no time limit, says so; it goes with the next navigation.
 */
export function useHeldNotice() {
  const t = useText(frame);
  const held = useSyncExternalStore(heldReload.subscribe, heldReload.get, () => null);
  useEffect(() => {
    if (held === null) return;
    const id = toast({ message: t("held.message"), timeout: null, data: { "data-held-notice": "" } });
    return () => dismissToast(id);
  }, [held, t]);
}
