import type { SyncState } from "~/lib/sync";

import { frame } from "@caretook/data/i18n";
import { useState } from "react";
import { useSubmit } from "react-router";
import { waitingReportCount } from "~/lib/app-shell/waitingReports";
import { localCopyFate } from "~/lib/auth/localCopyRules";
import { activeWords } from "~/lib/i18n/useWords";
import { useWaitingCount } from "~/lib/documents/uploadOutbox";
import { useSyncState, useSyncStateReader } from "~/lib/sync";

/** The sign-out dialog's words for `waiting` changes still on this device. */
export const signOutWarning = (waiting: number) => {
  const t = activeWords().of(frame);
  return {
    title: t("signOut.title", { count: waiting }),
    message: t("signOut.message", { count: waiting }),
  };
};

const selectWaiting = (s: SyncState) => s.waiting;
const selectNothing = () => 0;

/**
 * The account menu's Sign out (B-290): a POST to `/sign-out` at once, or,
 * with changes, files or problem reports waiting (`localCopyFate` says ask), a
 * dialog first: signing out wipes them with the rest of the device's copy.
 * `userId`'s reports are counted when Sign out is pressed. The upload queue
 * is read then too, and followed only while the dialog asks, so the menu
 * doesn't render again on each write.
 */
export function useSignOut(userId: string) {
  const submit = useSubmit();
  const readSync = useSyncStateReader();
  const files = useWaitingCount();
  const [reports, setReports] = useState(0);
  const [asking, setAsking] = useState(false);
  const queued = useSyncState(asking ? selectWaiting : selectNothing) ?? 0;
  // POST, as the old header form did (a GET link could be triggered by any page).
  const signOut = () => void submit(null, { method: "post", action: "/sign-out" });
  return {
    waiting: queued + files + reports,
    asking,
    start: () => {
      const kept = waitingReportCount(userId);
      setReports(kept);
      const unsent = (readSync()?.waiting ?? 0) + files;
      if (localCopyFate({ reason: "signOut", waiting: unsent + kept }) === "ask") setAsking(true);
      else signOut();
    },
    confirm: () => {
      setAsking(false);
      signOut();
    },
    cancel: () => setAsking(false),
  };
}
