import { useEffect } from "react";
import { loadDrugNames } from "~/lib/medications/drugNames";

/** At most this long before the names are asked for, idle or not. */
const IDLE_TIMEOUT_MS = 5000;

/** Asks for the long list of medicine names once the app is idle, so a form or a scan has it. Renders nothing. */
export function DrugNameLoader() {
  useEffect(() => {
    const go = () => void loadDrugNames();
    // Safari has no `requestIdleCallback`: a wait instead.
    if (typeof window.requestIdleCallback !== "function") {
      const timer = setTimeout(go, IDLE_TIMEOUT_MS / 2);
      return () => clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(go, { timeout: IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(idle);
  }, []);
  return null;
}
