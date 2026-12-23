import { useState } from "react";
import { frame } from "@caretook/data/i18n";
import { ConfirmDialog } from "~/components/ui/plain";
import { useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";

/**
 * The sign-out dialog's words for `waiting` changes still on this device: null
 * when they couldn't be counted, 0 when none is waiting any more, though it asked.
 */
export const signOutWarning = (waiting: number | null) => {
  const t = activeWords().of(frame);
  if (waiting === null)
    return { title: t("signOut.uncounted.title"), message: t("signOut.uncounted.message") };
  if (waiting === 0) return { title: t("signOut.sent.title"), message: t("signOut.sent.message") };
  return {
    title: t("signOut.title", { count: waiting }),
    message: t("signOut.message", { count: waiting }),
  };
};

/**
 * What every Sign out asks before it wipes changes that haven't reached the
 * server: the app's (`useSignOut`) and the pages' outside /app
 * (routes/account/SignOutForm.tsx). Light: those pages load no React Aria.
 * Once nothing is left to lose it says so, and still waits for a press. As it
 * closes it keeps the words it had: the queue is no longer followed then.
 */
export function SignOutDialog({
  open,
  waiting,
  onConfirm,
  onClose,
}: {
  open: boolean;
  /** Changes, files and problem reports it would lose; null when they couldn't be counted. */
  waiting: number | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useText(frame);
  const [last, setLast] = useState(waiting);
  if (open && last !== waiting) setLast(waiting);
  const shown = open ? waiting : last;
  const warning = signOutWarning(shown);
  return (
    <ConfirmDialog
      open={open}
      title={warning.title}
      message={warning.message}
      cancelLabel={t("signOut.stay")}
      confirmLabel={t(shown === 0 ? "signOut.sent.confirm" : "signOut.anyway")}
      confirmVariant={shown === 0 ? "primary" : "danger"}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
