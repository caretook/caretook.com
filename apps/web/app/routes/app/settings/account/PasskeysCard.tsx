import { accountSettings } from "@caretook/data/i18n";
import { Fingerprint, KeyRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, requestFailure, unreached } from "~/lib/auth/authMessages";
import { clearPasskeyHere, markPasskeyHere, passkeysSupported } from "~/lib/auth/passkeyDevice";
import { useOnce } from "~/lib/auth/useOnce";
import { useFormat } from "~/lib/i18n/useFormat";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

/** A passkey as the list shows it. */
type PasskeyRow = { id: string; name: string | null; aaguid: string | null; createdAt: string };

/**
 * A few authenticators' names by their model's id (AAGUID), from the
 * community list (github.com/passkeydeveloper/passkey-authenticator-aaguids),
 * as the plugin's `getAuthenticatorName` has them (its module is server-side).
 * Most phones report all zeros: those passkeys are just "Passkey".
 */
const AUTHENTICATORS: Readonly<Record<string, string>> = {
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Apple Passwords",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain (Managed)",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
};

/** The list's answer as rows (Better Auth's client revives dates; a plain fetch leaves strings). */
const rowsOf = (data: unknown): PasskeyRow[] =>
  Array.isArray(data)
    ? data.map((p: { id: string; name?: string | null; aaguid?: string | null; createdAt: unknown }) => ({
        id: p.id,
        name: p.name ?? null,
        aaguid: p.aaguid ?? null,
        createdAt: new Date(p.createdAt as string | Date).toISOString(),
      }))
    : [];

/** Why adding a passkey didn't, as the card says it. */
const addFailure = (error: { status?: number; code?: string; message?: string }) => {
  const t = textOf(accountSettings);
  if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return t("passkeys.already");
  if (error.code?.startsWith("ERROR_") || error.code === "AUTH_CANCELLED") return t("passkeys.cancelled");
  return requestFailure(error) ?? authMessages.failed;
};

/**
 * Account settings' passkeys: each one by its authenticator's name (most
 * read "Passkey") and the day it was added, Add a passkey (this device's
 * Face ID, Touch ID or screen lock, or another it offers), and Remove behind
 * a confirm, as removing a device is: the row is gone from the server, and
 * the device can't add the same one back. Adding marks this device as
 * holding one (the offer after sign-in skips it); an empty list clears the
 * mark. Adding or removing emails the account (the server's). Staff with
 * none are told /admin needs one (B-3116; by role alone, from the session).
 * Needs a connection.
 */
export function PasskeysCard({ userId, staff = false }: { userId: string; staff?: boolean }) {
  const t = useText(accountSettings);
  const format = useFormat();
  const [rows, setRows] = useState<PasskeyRow[] | null>(null);
  const [busy, setBusy] = useState<"adding" | "removing" | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [removing, setRemoving] = useState<PasskeyRow | null>(null);
  const oneAtATime = useOnce();

  /** The list's answer, shown; an empty one clears this device's mark. */
  const show = useCallback(
    ({ data, error: failed }: { data: unknown; error: { status?: number; code?: string } | null }) => {
      if (failed) {
        setError(requestFailure(failed) ?? authMessages.failed);
        return;
      }
      const list = rowsOf(data);
      if (list.length === 0) clearPasskeyHere(userId);
      setRows(list);
    },
    [userId],
  );
  const load = () => authClient.passkey.listUserPasskeys().catch(unreached).then(show);

  useEffect(() => {
    void authClient.passkey.listUserPasskeys().catch(unreached).then(show);
  }, [show]);

  const nameOf = (row: PasskeyRow) =>
    row.name?.trim() || AUTHENTICATORS[row.aaguid?.trim().toLowerCase() ?? ""] || t("passkeys.fallbackName");

  const add = () =>
    oneAtATime(async () => {
      setError(undefined);
      setNotice(undefined);
      if (!passkeysSupported()) {
        setError(t("passkeys.unsupported"));
        return;
      }
      setBusy("adding");
      try {
        const { error: failed } = await authClient.passkey.addPasskey().catch(unreached);
        if (failed) {
          setError(addFailure(failed));
          return;
        }
        markPasskeyHere(userId);
        setNotice(t("passkeys.addedNotice"));
        await load();
      } finally {
        setBusy(null);
      }
    });

  const remove = (row: PasskeyRow) =>
    oneAtATime(async () => {
      setRemoving(null);
      setError(undefined);
      setNotice(undefined);
      setBusy("removing");
      try {
        const { error: failed } = await authClient.passkey.deletePasskey({ id: row.id }).catch(unreached);
        if (failed) {
          setError(requestFailure(failed) ?? authMessages.failed);
          return;
        }
        setNotice(t("passkeys.removed"));
        await load();
      } finally {
        setBusy(null);
      }
    });

  return (
    <SettingsCard id="passkeys" title={t("passkeys.title")}>
      <div className="space-y-4" data-passkeys="">
        <p>{t("passkeys.intro")}</p>
        {rows === null && !error && <Message>{t("passkeys.loading")}</Message>}
        {rows && rows.length === 0 && <EmptyState>{t("passkeys.none")}</EmptyState>}
        {staff && rows?.length === 0 && <Message tone="warning">{t("passkeys.staffNeeded")}</Message>}
        {rows && rows.length > 0 && (
          <List>
            {rows.map((row) => {
              const name = nameOf(row);
              const date = format.day(row.createdAt);
              return (
                <ListRow
                  key={row.id}
                  data-passkey={row.id}
                  trailing={
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      aria-label={t("passkeys.removeLabel", { name, date })}
                      onClick={() => setRemoving(row)}
                    >
                      {t("passkeys.remove")}
                    </Button>
                  }
                >
                  <div className="flex items-center gap-3">
                    <KeyRound aria-hidden="true" className="text-muted size-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{name}</p>
                      <p className="text-muted text-sm">{t("passkeys.added", { date })}</p>
                    </div>
                  </div>
                </ListRow>
              );
            })}
          </List>
        )}
        <Button
          icon={Fingerprint}
          busy={busy === "adding"}
          busyLabel={t("passkeys.adding")}
          disabled={busy !== null}
          onClick={() => void add()}
        >
          {t("passkeys.add")}
        </Button>
        <Message>{busy === "removing" ? t("passkeys.removing") : (notice ?? "")}</Message>
        <Message tone="error">{error}</Message>
      </div>
      <ConfirmDialog
        open={!!removing}
        title={t("passkeys.removeTitle")}
        message={t("passkeys.removeMessage")}
        confirmLabel={t("passkeys.remove")}
        onConfirm={() => removing && void remove(removing)}
        onClose={() => setRemoving(null)}
      />
    </SettingsCard>
  );
}
