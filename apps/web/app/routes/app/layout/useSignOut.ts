import { frame } from "@caretook/data/i18n";
import { useState } from "react";
import { useSubmit } from "react-router";
import { localCopyFate } from "~/lib/auth/localCopyRules";
import { activeWords } from "~/lib/i18n/useWords";
import { useWaitingCount } from "~/lib/documents/uploadOutbox";
import { useSyncState } from "~/lib/sync";

/** The sign-out dialog's words for `waiting` changes still on this device. */
export const signOutWarning = (waiting: number) => {
  const t = activeWords().of(frame);
  return {
    title: t("signOut.title", { count: waiting }),
    message: t("signOut.message", { count: waiting }),
  };
};

/**
 * The account menu's Sign out (B-290): a POST to `/sign-out` at once, or,
 * with changes or files waiting to upload (`localCopyFate` says ask), a dialog
 * first: signing out wipes them with the rest of the device's copy.
 */
export function useSignOut() {
  const submit = useSubmit();
  const waiting = (useSyncState()?.waiting ?? 0) + useWaitingCount();
  const [asking, setAsking] = useState(false);
  // POST, as the old header form did (a GET link could be triggered by any page).
  const signOut = () => void submit(null, { method: "post", action: "/sign-out" });
  return {
    waiting,
    asking,
    start: () => (localCopyFate({ reason: "signOut", waiting }) === "ask" ? setAsking(true) : signOut()),
    confirm: () => {
      setAsking(false);
      signOut();
    },
    cancel: () => setAsking(false),
  };
}
