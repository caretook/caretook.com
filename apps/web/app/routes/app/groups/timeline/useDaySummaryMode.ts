import type { DaySummaryMode } from "@caretook/data/schema";

import { saveSettings } from "~/lib/app-shell/me";

/**
 * The day summaries' setting (off, or on: `highlights`), per user. `current`
 * comes from the settings store (`useMySettings`), which a change publishes to
 * at once, so it switches straight away; offline, it's saved on the next
 * online visit (see `saveSettings`). A device's older copy may still say
 * `full` (once a third mode): anything but off reads as on.
 */
export function useDaySummaryMode(userId: string, current: DaySummaryMode) {
  const changeMode = (next: DaySummaryMode) => {
    saveSettings(userId, { daySummary: next }).catch(() => undefined);
  };
  const mode: DaySummaryMode = current === "off" ? "off" : "highlights";
  return [mode, changeMode] as const;
}
