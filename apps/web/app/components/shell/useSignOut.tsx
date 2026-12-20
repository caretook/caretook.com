import type { SyncState } from "~/lib/sync";

import { frame } from "@caretook/data/i18n";
import { useState } from "react";
import { useSubmit } from "react-router";
import { ConfirmDialog } from "~/components/ui";
import { waitingReportCount } from "~/lib/app-shell/waitingReports";
import { localCopyFate } from "~/lib/auth/localCopyRules";
import { useWaitingCount } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";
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
 * The app's one Sign out, in the account menu and Settings > Account: press it
 * with `start`, and render `dialog`. A POST to `/sign-out` at once (B-290), or,
 * with changes, files or problem reports waiting (`localCopyFate` says ask), the
 * dialog first: signing out wipes them with the rest of the device's copy.
 * The POST names `userId`, so a stale tab never ends someone else's session;
 * their reports are counted when Sign out is pressed. The upload queue
 * is read then too, and followed only while the dialog asks, so its screen
 * doesn't render again on each write.
 */
export function useSignOut(userId: string) {
  const t = useText(frame);
  const submit = useSubmit();
  const readSync = useSyncStateReader();
  const files = useWaitingCount();
  const [reports, setReports] = useState(0);
  const [asking, setAsking] = useState(false);
  const queued = useSyncState(asking ? selectWaiting : selectNothing) ?? 0;
  // POST, as the old header form did (a GET link could be triggered by any page).
  const signOut = () => void submit({ userId }, { method: "post", action: "/sign-out" });
  const waiting = queued + files + reports;
  const warning = signOutWarning(waiting);
  return {
    waiting,
    start: () => {
      const kept = waitingReportCount(userId);
      setReports(kept);
      const unsent = (readSync()?.waiting ?? 0) + files;
      if (localCopyFate({ reason: "signOut", waiting: unsent + kept }) === "ask") setAsking(true);
      else signOut();
    },
    dialog: (
      <ConfirmDialog
        open={asking}
        title={warning.title}
        message={warning.message}
        cancelLabel={t("signOut.stay")}
        confirmLabel={t("signOut.anyway")}
        onConfirm={() => {
          setAsking(false);
          signOut();
        }}
        onClose={() => setAsking(false)}
      />
    ),
  };
}
