import type { ProblemReportDetails } from "@caretook/data/domain";
import type { SyncState } from "~/lib/sync";

import { problemReportDetailsZSchema } from "@caretook/data/domain";
import { deviceInfo } from "~/lib/auth/deviceLabel";

// The technical details that go with a problem report. Loaded with the report
// sheet only, so the app version is in no other chunk.

/** The kind of screen a route's id names (`groups/timeline/new`): never an address, so no id from one. */
const screenOf = (routeId: string | undefined) => {
  const name = routeId?.replace(/^routes\/app\//, "").replace(/\/route$/, "");
  const screen = problemReportDetailsZSchema.shape.screen.safeParse(name);
  return screen.success ? screen.data : "unknown";
};

const syncOf = (sync: SyncState | null): ProblemReportDetails["sync"] => {
  if (!sync) return { state: "unknown", waiting: 0 };
  const { connected, uploadFailed, waiting } = sync;
  if (!connected) return { state: "offline", waiting };
  return { state: uploadFailed ? "failing" : "ok", waiting };
};

/** The details as they are now. `matches` are the page's routes (`useMatches()`); `sync` is null while it isn't known. */
export const reportDetails = (
  sync: SyncState | null,
  matches: readonly { id: string }[],
): ProblemReportDetails => ({
  appVersion: import.meta.env.APP_VERSION,
  screen: screenOf(matches.at(-1)?.id),
  ...deviceInfo(navigator.userAgent),
  online: navigator.onLine,
  sync: syncOf(sync),
  errorCodes: [],
});
