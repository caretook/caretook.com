import { accountSettings, auth } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, requestFailure, unreached } from "~/lib/auth/authMessages";
import { passkeysSupported } from "~/lib/auth/passkeyDevice";
import { useOnce } from "~/lib/auth/useOnce";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { onDemo } from "~/lib/marketing/noindex";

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
 * removed. `hasPasskey` and `passkeyOnly` (the server's word that nothing but a
 * passkey signs this account in once it has one: Caretook staff) are what the
 * cards' words about signing in go by: `hasPasskey` is undefined until both are
 * in, while the list is read again after a change, and once a read of either
 * fails, so no card says what isn't known.
 */
export function usePasskeys(userId: string) {
  const [rows, setRows] = useState<PasskeyRow[] | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<"adding" | "removing" | null>(null);
  // Apart: a list that comes in says nothing of a change that failed meanwhile.
  const [listError, setListError] = useState<string>();
  const [changeError, setChangeError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [passkeyOnly, setPasskeyOnly] = useState<boolean>();
  const oneAtATime = useOnce();

  // The latest read alone counts: one from before a change would put the old list back.
  const latest = useRef(0);
  const read = useCallback(async () => {
    const mine = ++latest.current;
    const answer = await authClient.passkey.listUserPasskeys().catch(unreached);
    return mine === latest.current ? answer : null;
  }, []);
  const show = useCallback((answer: Awaited<ReturnType<typeof read>>) => {
    if (!answer) return;
    // Rows that may be gone aren't left to act on.
    setRows(answer.error ? null : rowsOf(answer.data));
    setListError(answer.error ? (requestFailure(answer.error) ?? authMessages.failed) : undefined);
  }, []);

  useEffect(() => {
    void read().then(show);
  }, [read, show]);

  useEffect(() => {
    rpc.me.signInRule(undefined, { context: { forUser: userId } }).then(
      (rule) => setPasskeyOnly(rule.passkeyOnly),
      () => setPasskeyOnly(undefined),
    );
  }, [userId]);

  /** One change at a time: what it says when done, or what went wrong; then the list as it is now. */
  const change = (kind: "adding" | "removing", request: () => Promise<{ failed?: string; done?: string }>) =>
    oneAtATime(async () => {
      setChangeError(undefined);
      setNotice(undefined);
      setBusy(kind);
      try {
        const { failed, done } = await request();
        if (failed) return setChangeError(failed);
        setNotice(done);
        setStale(true);
        show(await read());
        setStale(false);
      } finally {
        setBusy(null);
      }
    });

  const add = () =>
    change("adding", async () => {
      const t = textOf(accountSettings);
      if (!passkeysSupported()) return { failed: t("passkeys.unsupported") };
      const { error: failed } = await authClient.passkey.addPasskey().catch(unreached);
      if (failed) return { failed: addFailure(failed) };
      // The demo's sign-in page takes an email alone; its link then asks for the passkey.
      if (onDemo()) return { done: t("passkeys.addedNoticeDemo") };
      return { done: t("passkeys.addedNotice", { button: textOf(auth)("signIn.passkey") }) };
    });

  const remove = (row: PasskeyRow) =>
    change("removing", async () => {
      const { error: failed } = await authClient.passkey.deletePasskey({ id: row.id }).catch(unreached);
      return failed
        ? { failed: requestFailure(failed) ?? authMessages.failed }
        : { done: textOf(accountSettings)("passkeys.removed") };
    });

  const known = rows && !stale && passkeyOnly !== undefined;
  return {
    rows,
    hasPasskey: known ? rows.length > 0 : undefined,
    passkeyOnly: passkeyOnly === true,
    busy,
    error: changeError ?? listError,
    notice,
    add,
    remove,
  };
}
