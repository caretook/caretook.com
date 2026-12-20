import { frame } from "@caretook/data/i18n";
import { ConfirmDialog } from "~/components/ui/plain";
import { useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";

/** The sign-out dialog's words for `waiting` changes still on this device; null when they couldn't be counted. */
export const signOutWarning = (waiting: number | null) => {
  const t = activeWords().of(frame);
  return waiting === null
    ? { title: t("signOut.uncounted.title"), message: t("signOut.uncounted.message") }
    : {
        title: t("signOut.title", { count: waiting }),
        message: t("signOut.message", { count: waiting }),
      };
};

/**
 * What every Sign out asks before it wipes changes that haven't reached the
 * server: the app's (`useSignOut`) and the pages' outside /app
 * (routes/account/SignOutForm.tsx). Light: those pages load no React Aria.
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
  const warning = signOutWarning(waiting);
  return (
    <ConfirmDialog
      open={open}
      title={warning.title}
      message={warning.message}
      cancelLabel={t("signOut.stay")}
      confirmLabel={t("signOut.anyway")}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
