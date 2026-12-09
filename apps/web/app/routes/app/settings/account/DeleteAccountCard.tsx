import type { Blocker } from "./useDeleteAccount";

import { accountSettings } from "@caretook/data/i18n";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, LINK, Message } from "~/components/ui";
import { TypedConfirmDialog } from "~/components/ui/typed";
import { appUrls } from "~/lib/app-shell/appUrls";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useSyncState } from "~/lib/sync";
import { useDeleteAccount } from "./useDeleteAccount";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** Why there's no button without a connection. */
export const DELETE_OFFLINE = accountSettings.text.delete.offline;

/** What's lost with the device's copy when `waiting` changes haven't been sent (in the language in use). */
export const deleteWaiting = (waiting: number, t = textOf(accountSettings)) =>
  t("delete.waiting", { count: waiting });

/** The same address, spaces around it and capitals aside, as the server compares it. */
const sameEmail = (typed: string, email: string) => typed.trim().toLowerCase() === email.trim().toLowerCase();

/**
 * Delete my account. Online only. With shared groups they're the only owner
 * of, it lists them with a link to each one's Members page and has no button;
 * with none, a confirm asks for the account's email, then the account is
 * deleted and this device signed out and wiped (`useDeleteAccount`).
 */
export function DeleteAccountCard({ userId, email }: { userId: string; email: string }) {
  const t = useText(accountSettings);
  const sync = useSyncState();
  const online = sync?.connected ?? false;
  const { blockers, loadFailed, retry, busy, error, remove } = useDeleteAccount(userId, online);
  const [open, setOpen] = useState(false);
  const blocked = online && !!blockers?.length;
  const ready = online && blockers?.length === 0;

  return (
    <SettingsCard id="delete-account" title={t("delete.title")}>
      <div className="space-y-4">
        <p>{t("delete.goes")}</p>
        <p>{t("delete.stays")}</p>
        {blocked && <BlockerList groups={blockers} />}
        {(busy || ready) && (
          <Button
            variant="dangerQuiet"
            icon={Trash2}
            busy={busy}
            busyLabel={t("delete.deleting")}
            onClick={() => setOpen(true)}
          >
            {t("delete.button")}
          </Button>
        )}
        {sync !== null && !online && !busy && (
          <p className="text-muted text-sm" data-needs-connection="">
            {t("delete.offline")}
          </p>
        )}
        {online && loadFailed && (
          <>
            <Message tone="warning">{t("delete.blockersFailed")}</Message>
            <Button onClick={retry}>{t("delete.tryAgain")}</Button>
          </>
        )}
        <Message tone="error">{!blocked && error}</Message>
      </div>
      {/* Only with its button; one already open stays when the connection drops. */}
      {(ready || open) && (
        <ConfirmDelete
          open={open}
          email={email}
          online={online}
          busy={busy}
          waiting={sync?.waiting ?? 0}
          onConfirm={(typed) => {
            setOpen(false);
            void remove(typed);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </SettingsCard>
  );
}

/** The shared groups in the way, each linking to its Members page. */
function BlockerList({ groups }: { groups: Blocker[] }) {
  const t = useText(accountSettings);
  return (
    <div data-delete-blockers="" className="space-y-2">
      <p>{t("delete.blockers")}</p>
      <ul className="space-y-2">
        {groups.map(({ id, name }) => (
          <li key={id}>
            <Link to={appUrls.groupSettings(id, "members")} className={LINK}>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The confirm: what goes and stays, unsent changes, and the email to type. */
function ConfirmDelete({
  open,
  email,
  online,
  busy,
  waiting,
  onConfirm,
  onClose,
}: {
  open: boolean;
  email: string;
  online: boolean;
  busy: boolean;
  waiting: number;
  onConfirm: (typed: string) => void;
  onClose: () => void;
}) {
  const t = useText(accountSettings);
  return (
    <TypedConfirmDialog
      open={open}
      title={t("delete.confirmTitle")}
      message={t("delete.goes")}
      confirmLabel={t("delete.button")}
      confirmDisabled={!online || busy}
      typed={{
        label: t("delete.typed", { email }),
        matches: (text) => sameEmail(text, email),
        inputMode: "email",
        name: "confirmEmail",
      }}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p>{t("delete.stays")}</p>
        {waiting > 0 && <Message tone="warning">{deleteWaiting(waiting, t)}</Message>}
        {open && !online && <Message tone="warning">{t("delete.offline")}</Message>}
      </div>
    </TypedConfirmDialog>
  );
}
