import type { SyncState } from "~/lib/sync";

import { frame } from "@caretook/data/i18n";
import { useState } from "react";
import { useSubmit } from "react-router";
import { toast } from "~/components/ui";
import { waitingReportCount } from "~/lib/app-shell/waitingReports";
import { localCopyFate } from "~/lib/auth/localCopyRules";
import { useWaitingCount } from "~/lib/documents/waitingFiles";
import { textOf } from "~/lib/i18n/text";
import { useSyncState, useSyncStateReader } from "~/lib/sync";
import { SignOutDialog } from "./SignOutDialog";

/** All a wipe loses: a change the server refuses leaves the queue for "Changes not saved", so an empty queue alone isn't safe. */
const selectUnsent = (s: SyncState) => s.waiting + s.notSaved;
const selectNothing = () => 0;

/**
 * The app's one Sign out, in the account menu and Settings > Account: press it
 * with `start`, and render `dialog`. A POST to `/sign-out` at once (B-290), or,
 * with changes, files or problem reports waiting (`localCopyFate` says ask), the
 * dialog first: signing out wipes them with the rest of the device's copy.
 * The POST names `userId`, so a stale tab never ends someone else's session;
 * their reports are counted when Sign out is pressed. The upload queue
 * is read then too, and followed only while the dialog asks, so its screen
 * doesn't render again on each write. It counts the lines of
 * "Changes not saved" too, though those alone don't make it ask.
 */
export function useSignOut(userId: string) {
  const submit = useSubmit();
  const readSync = useSyncStateReader();
  const files = useWaitingCount();
  const [reports, setReports] = useState(0);
  const [asking, setAsking] = useState(false);
  const queued = useSyncState(asking ? selectUnsent : selectNothing) ?? 0;
  // POST, as the old header form did (a GET link could be triggered by any page).
  // It can take some seconds (the wipe, then the server): a toast says it is under way, and goes with the frame.
  const signOut = () => {
    toast({ message: textOf(frame)("signOut.busy") });
    void submit({ userId }, { method: "post", action: "/sign-out" });
  };
  const waiting = queued + files + reports;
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
      <SignOutDialog
        open={asking}
        waiting={waiting}
        onConfirm={() => {
          setAsking(false);
          signOut();
        }}
        onClose={() => setAsking(false)}
      />
    ),
  };
}
