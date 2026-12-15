import { useEffect, useState } from "react";
import { onWarmQuickEntry } from "~/lib/assistant/quickEntryOpen";

/** At most this long after the group page mounts before the box's reads open, idle or not. */
export const IDLE_TIMEOUT_MS = 2_000;
/** Safari has no `requestIdleCallback`: a short wait instead. */
const NO_IDLE_WAIT_MS = 500;

/**
 * Whether the quick entry sheet should hold its box's device reads open
 * (`QuickEntrySheet`): from the page's first idle moment (at most
 * `IDLE_TIMEOUT_MS` in), an opener's press (`warmQuickEntry`) or the sheet's
 * first open (`shown`), whichever comes first; then for as long as the sheet
 * is mounted.
 */
export function useQuickEntryWarm(shown: boolean) {
  const [warm, setWarm] = useState(shown);
  if (shown && !warm) setWarm(true);
  useEffect(() => {
    if (warm) return;
    const go = () => setWarm(true);
    const stop = onWarmQuickEntry(go);
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(go, { timeout: IDLE_TIMEOUT_MS });
      return () => {
        stop();
        window.cancelIdleCallback(idle);
      };
    }
    const timer = setTimeout(go, NO_IDLE_WAIT_MS);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [warm]);
  return warm || shown;
}
