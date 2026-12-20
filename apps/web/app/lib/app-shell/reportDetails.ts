import type { ProblemReportDetails } from "@caretook/data/domain";
import type { SyncState } from "~/lib/sync";

import { problemReportDetailsZSchema } from "@caretook/data/domain";
import { deviceInfo } from "~/lib/auth/deviceLabel";
import { APP_VERSION_META } from "./appVersion";
import { recentErrorCodes } from "./recentErrors";

// The technical details that go with a problem report. Loaded with the report
// sheet only.

/**
 * The commit this page was built from. A page the service worker kept names the
 * one it was cached from: its client files are the same, or it would be replaced.
 */
export const pageVersion = () => {
  const meta = document.querySelector<HTMLMetaElement>(`meta[name="${APP_VERSION_META}"]`);
  const version = problemReportDetailsZSchema.shape.appVersion.safeParse(meta?.content);
  return version.success ? version.data : "unknown";
};

/** The kind of screen a route's id names (`groups/timeline/new`): never an address, so no id from one. */
export const screenOf = (routeId: string | undefined) => {
  const name = routeId?.replace(/^routes\/app\//, "").replace(/\/route$/, "");
  const screen = problemReportDetailsZSchema.shape.screen.safeParse(name);
  return screen.success ? screen.data : "unknown";
};

const syncOf = (sync: SyncState | null): ProblemReportDetails["sync"] => {
  if (!sync) return { state: "unknown", waiting: 0 };
  const { connected, stalled, uploadFailed, waiting } = sync;
  if (stalled) return { state: "failing", waiting };
  if (!connected) return { state: "offline", waiting };
  return { state: uploadFailed ? "failing" : "ok", waiting };
};

/** The details as they are now. `matches` are the page's routes (`useMatches()`); `sync` is null while it isn't known. */
export const reportDetails = (
  sync: SyncState | null,
  matches: readonly { id: string }[],
): ProblemReportDetails => ({
  appVersion: pageVersion(),
  screen: screenOf(matches.at(-1)?.id),
  ...deviceInfo(navigator.userAgent),
  online: navigator.onLine,
  sync: syncOf(sync),
  errorCodes: recentErrorCodes(),
});
