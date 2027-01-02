import type { PushSpared } from "../native/pushMark";

import { forgetGroups } from "../app-shell/lastGroup";
import { forgetSettings } from "../app-shell/me";
import { forgetMyAvatar } from "../app-shell/myAvatar";
import { forgetReports } from "../app-shell/waitingReports";
import { forgetCalendarSettings } from "../calendars/calendarSettings";
import { forgetRecentLines } from "../assistant/recentLines";
import { forgetQuickEntryTips } from "../assistant/quickEntryTips";
import { forgetRecentSearches } from "../search/recentSearches";
import { forgetDeletedHere } from "../core/deletedHere";
import { forgetRecentlyViewed } from "../core/recentlyViewed";
import { forgetToggles } from "../assistant/easyModeToggle";
import { clearRecentActions } from "../app-shell/recentActions";
import { forgetDeviceFiles } from "../documents/deviceFiles";
import { forgetGroupKeys } from "../documents/groupKey";
import { endPushMark } from "../native/pushMark";
import { forgetTakenPlans } from "../profiles/takenPlans";
import { forgetUsageQueue } from "../usage-analytics/usage";
import { clearChangesKept, pendingEntries } from "./keptChanges";
import { forgetAdded } from "./onForget";

/**
 * The forget list: everything a user leaves in this device's localStorage
 * besides the session itself: settings and calendar settings (pending changes
 * too), problem reports waiting to be sent or refused, last group, recent searches, recently viewed records, quick entry's recent lines and
 * tips panel, easy-mode toggles, and the usage events waiting to be sent
 * (`forgetUsageQueue`, everyone's, whatever `keepPending` says); and, in memory, the recent actions and what
 * their Undos keep (`clearRecentActions`), what modules added themselves (`onForget`: scans not yet saved), and the groups' file keys
 * (`forgetGroupKeys`); in sessionStorage and memory, the insurance plans the
 * server took ahead of the device's copy (`forgetTakenPlans`) and the ids of records deleted here
 * (`forgetDeletedHere`); and, in IndexedDB, the device's kept and waiting files
 * (`forgetDeviceFiles`, started here, its failure logged), and in the app the files handed to the share sheet (`forgetSharedFiles`) and the phone's push token (`endNativePush`); a browser forgets only whose reminders are on there (`endPushMark`). Sign-out runs it (`wipeDevice`), and so does opening
 * the local database for a different user (`open` in lib/sync/client.ts), so
 * the next person on a shared device sees none of it (B-317).
 *
 * `keepPending` spares unsent settings, avatar and calendar changes and
 * problem reports (keptChanges.ts); the rest goes:
 * - `true`: everyone's. A session the server ended with changes waiting keeps
 *   the local copy for its owner (B-290), and these with it, so they're sent
 *   after the owner's next sign-in.
 * - `{ of }`: that person's only. Their session ended with nothing waiting, or
 *   they're opening the database after it did. All of them or, with storage
 *   refusing one, none.
 *
 * `push` spares one person's reminders on this device: paused as their sign-in
 * lapses, or left as they are for the file's opener or a kept copy's owner
 * (`PushSpared`). Its own option: `keepPending` is left out when no changes wait.
 *
 * Without `keepPending`, the mark saying changes are kept goes too. The same `keepPending`
 * spares the same people's files waiting to upload; kept files always go.
 *
 * Everything but the files is done before it returns; it returns the files'
 * wipe, for a caller to wait on, which always resolves: whether they're gone (a failure is logged).
 */
export const forgetUserData = ({
  keepPending,
  push,
}: { keepPending?: true | { of: string }; push?: PushSpared } = {}) => {
  const kept = keepPending ? pendingEntries(keepPending === true ? undefined : keepPending.of) : [];
  forgetSettings();
  forgetMyAvatar();
  forgetReports();
  forgetCalendarSettings();
  forgetGroups();
  forgetRecentSearches();
  forgetRecentlyViewed();
  forgetRecentLines();
  forgetQuickEntryTips();
  forgetToggles();
  forgetUsageQueue();
  clearRecentActions();
  // What product modules hold in memory and added themselves (`onForget`): a scan not yet saved.
  forgetAdded();
  forgetGroupKeys();
  forgetTakenPlans();
  forgetDeletedHere();
  const done = (wipe: Promise<unknown>, name: string) =>
    wipe.then(
      () => true,
      (e: unknown) => {
        console.error(`${name} failed`, e);
        return false;
      },
    );
  let files = done(forgetDeviceFiles({ keepWaiting: keepPending }), "forgetDeviceFiles");
  // The app's shared exports and documents, and its pushes (lib/native); the web build drops this.
  if (import.meta.env.BUILD_TARGET === "native")
    files = Promise.all([
      files,
      done(
        import("../native/platform").then(({ forgetSharedFiles }) => forgetSharedFiles()),
        "forgetSharedFiles",
      ),
      // A passkey sign-in still out in the phone's browser, or on its way back: it signs nobody in.
      import("../native/passkeySignIn")
        .then(({ dropPasskeySignIn }) => dropPasskeySignIn())
        .catch((e: unknown) => console.error("Forgetting a passkey sign-in failed", e)),
      import("../native/push")
        .then(({ endNativePush }) => endNativePush(push))
        .catch((e: unknown) => console.error("endNativePush failed", e)),
    ]).then(([kept, shared]) => kept && shared);
  else endPushMark(push);
  if (!keepPending) clearChangesKept();
  try {
    for (const [key, value] of kept) localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: nothing was kept.
    if (keepPending !== true) {
      for (const [key] of kept) localStorage.removeItem(key);
      clearChangesKept();
    }
  }
  return files;
};
