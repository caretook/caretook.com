import { accountSettings } from "@caretook/data/i18n";
import { useCallback, useEffect, useState } from "react";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, requestFailure, unreached } from "~/lib/auth/authMessages";
import { passkeysSupported } from "~/lib/auth/passkeyDevice";
import { useOnce } from "~/lib/auth/useOnce";
import { textOf } from "~/lib/i18n/text";

/** A passkey as the list shows it. */
export type PasskeyRow = { id: string; name: string | null; aaguid: string | null; createdAt: string };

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
 * The account's passkeys, for the Sign-in tab's cards: read once, added and
 * removed. `hasPasskey` is what the cards' words about signing in go by:
 * undefined until the list is in, and once a read of it fails, so no card says
 * what isn't known.
 */
export function usePasskeys() {
  const [rows, setRows] = useState<PasskeyRow[] | null>(null);
  const [known, setKnown] = useState(false);
  const [busy, setBusy] = useState<"adding" | "removing" | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const oneAtATime = useOnce();

  const show = useCallback(
    ({ data, error: failed }: { data: unknown; error: { status?: number; code?: string } | null }) => {
      setKnown(!failed);
      if (failed) setError(requestFailure(failed) ?? authMessages.failed);
      else setRows(rowsOf(data));
    },
    [],
  );
  const load = () => authClient.passkey.listUserPasskeys().catch(unreached).then(show);

  useEffect(() => {
    void authClient.passkey.listUserPasskeys().catch(unreached).then(show);
  }, [show]);

  /** One change at a time: what it says when done, or what went wrong; then the list as it is now. */
  const change = (kind: "adding" | "removing", request: () => Promise<{ failed?: string; done?: string }>) =>
    oneAtATime(async () => {
      setError(undefined);
      setNotice(undefined);
      setBusy(kind);
      try {
        const { failed, done } = await request();
        if (failed) return setError(failed);
        setNotice(done);
        await load();
      } finally {
        setBusy(null);
      }
    });

  const add = () =>
    change("adding", async () => {
      const t = textOf(accountSettings);
      if (!passkeysSupported()) return { failed: t("passkeys.unsupported") };
      const { error: failed } = await authClient.passkey.addPasskey().catch(unreached);
      return failed ? { failed: addFailure(failed) } : { done: t("passkeys.addedNotice") };
    });

  const remove = (row: PasskeyRow) =>
    change("removing", async () => {
      const { error: failed } = await authClient.passkey.deletePasskey({ id: row.id }).catch(unreached);
      return failed
        ? { failed: requestFailure(failed) ?? authMessages.failed }
        : { done: textOf(accountSettings)("passkeys.removed") };
    });

  return { rows, hasPasskey: known && rows ? rows.length > 0 : undefined, busy, error, notice, add, remove };
}
