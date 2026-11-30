import type { Blocker } from "./useDeleteAccount";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, Field, LINK, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSyncState } from "~/lib/sync";
import { BLOCKERS_FAILED, useDeleteAccount } from "./useDeleteAccount";

/** Why there's no button without a connection. */
export const DELETE_OFFLINE = "Needs a connection to delete your account.";

/** What goes with the account. */
export const DELETE_GOES =
  "Your account and everything in it are deleted, and so is any care group only you are in, with all its records. This can't be undone.";

/** What stays after it. */
export const DELETE_STAYS =
  'In care groups you share, the records you added stay for the other members, shown as added by "Former member".';

/** What's lost with the device's copy when `waiting` changes haven't been sent. */
export const deleteWaiting = (waiting: number) =>
  waiting === 1
    ? "1 change on this device hasn't reached the server and will be lost."
    : `${waiting} changes on this device haven't reached the server and will be lost.`;

/** The same address, spaces around it and capitals aside, as the server compares it. */
const sameEmail = (typed: string, email: string) => typed.trim().toLowerCase() === email.trim().toLowerCase();

/**
 * Delete my account. Online only. With shared groups they're the only owner
 * of, it lists them with a link to each one's Members page and has no button;
 * with none, a confirm asks for the account's email, then the account is
 * deleted and this device signed out and wiped (`useDeleteAccount`).
 */
export function DeleteAccountCard({ userId, email }: { userId: string; email: string }) {
  const sync = useSyncState();
  const online = sync?.connected ?? false;
  const { blockers, loadFailed, retry, busy, error, remove } = useDeleteAccount(userId, online);
  const [open, setOpen] = useState(false);
  const blocked = online && !!blockers?.length;
  const ready = online && blockers?.length === 0;

  return (
    <SettingsCard id="delete-account" title="Delete my account">
      <div className="space-y-4">
        <p>{DELETE_GOES}</p>
        <p>{DELETE_STAYS}</p>
        {blocked && <BlockerList groups={blockers} />}
        {(busy || ready) && (
          <Button
            variant="dangerQuiet"
            icon={Trash2}
            busy={busy}
            busyLabel="Deleting…"
            onClick={() => setOpen(true)}
          >
            Delete account
          </Button>
        )}
        {sync !== null && !online && !busy && (
          <p className="text-muted text-sm" data-needs-connection="">
            {DELETE_OFFLINE}
          </p>
        )}
        {online && loadFailed && (
          <>
            <Message tone="warning">{BLOCKERS_FAILED}</Message>
            <Button onClick={retry}>Try again</Button>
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
          waiting={sync?.waiting ?? 0}
          onConfirm={(typed) => void remove(typed)}
          onClose={() => setOpen(false)}
        />
      )}
    </SettingsCard>
  );
}

/** The shared groups in the way, each linking to its Members page. */
function BlockerList({ groups }: { groups: Blocker[] }) {
  return (
    <div data-delete-blockers="" className="space-y-2">
      <p>
        You're the only owner of these care groups, and other people are in them. Make someone else an owner,
        or delete the care group, first:
      </p>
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
  waiting,
  onConfirm,
  onClose,
}: {
  open: boolean;
  email: string;
  online: boolean;
  waiting: number;
  onConfirm: (typed: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ready = online && sameEmail(typed, email);
  const close = () => {
    setTyped("");
    onClose();
  };
  const confirm = () => {
    if (!ready) return;
    close();
    onConfirm(typed);
  };
  return (
    <ConfirmDialog
      open={open}
      title="Delete your account?"
      message={DELETE_GOES}
      confirmLabel="Delete account"
      confirmDisabled={!ready}
      onConfirm={confirm}
      onClose={close}
    >
      <div className="space-y-3">
        <p>{DELETE_STAYS}</p>
        {waiting > 0 && <Message tone="warning">{deleteWaiting(waiting)}</Message>}
        {open && !online && <Message tone="warning">{DELETE_OFFLINE}</Message>}
        <Field kind="input" label={`Type ${email} to confirm`}>
          {(control) => (
            <input
              {...control}
              name="confirmEmail"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  confirm();
                }
              }}
            />
          )}
        </Field>
      </div>
    </ConfirmDialog>
  );
}
