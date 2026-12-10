import { accountSettings } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { useEffect, useRef, useState } from "react";
import { useSubmit } from "react-router";
import { checkSessionNow } from "~/lib/auth/session";
import { toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { whoseSession } from "~/lib/auth/whoseSession";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** The check for groups in the way failed. */
export const BLOCKERS_FAILED = accountSettings.text.delete.blockersFailed;

/** A deletion with no answer from the server: it may have gone through. */
export const DELETE_UNANSWERED = accountSettings.text.delete.unanswered;

/** A shared care group they're the only owner of. */
export type Blocker = Awaited<ReturnType<typeof rpc.account.deleteBlockers>>[number];

/** Our error code on a refusal, or null. */
const refusalCode = (e: unknown) => {
  if (!(e instanceof ORPCError)) return null;
  const code = (e.data as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : null;
};

/** The server didn't settle it: no answer, or a server error. */
const unanswered = (e: unknown) => !(e instanceof ORPCError) || e.status >= 500;

/** What a refused deletion shows: the service's own words (a 403's too, unlike `toActionResult`). */
const refusalMessage = (e: unknown) => {
  if (unanswered(e)) return textOf(accountSettings)("delete.unanswered");
  if (refusalCode(e)?.startsWith("accountDeletionService:")) return errorText(e);
  const result = toActionResult(e);
  return result.ok ? null : result.error;
};

/**
 * Deleting your own account. While `online`, loads the groups in the way
 * (`blockers`: null until known). `remove` deletes the account, then signs out as Sign
 * out does: a POST to `/sign-out`, which wipes the device before telling the
 * server (no session is left there, and that's fine) and opens `/sign-in`.
 * All three name the user, so they're refused once the session is someone
 * else's, whose account, session and device copy are then left alone.
 */
export function useDeleteAccount(userId: string, online: boolean) {
  const submit = useSubmit();
  const [blockers, setBlockers] = useState<Blocker[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An attempt the server never answered may have deleted the account.
  const unsure = useRef(false);
  // Each change checks the groups again.
  const [turn, setTurn] = useState(0);
  const reload = () => setTurn((n) => n + 1);

  useEffect(() => {
    if (!online) return;
    let current = true;
    rpc.account.deleteBlockers(undefined, { context: { forUser: userId } }).then(
      (found) => {
        if (!current) return;
        setBlockers(found);
        setLoadFailed(false);
      },
      () => current && setLoadFailed(true),
    );
    return () => {
      current = false;
    };
  }, [userId, online, turn]);

  const signOut = () => submit({ userId }, { method: "post", action: "/sign-out" });

  const remove = async (confirmEmail: string) => {
    setError(null);
    setBusy(true);
    try {
      await rpc.account.delete({ confirmEmail }, { context: { forUser: userId } });
    } catch (e) {
      const signedOut = e instanceof ORPCError && e.code === "UNAUTHORIZED";
      // Gone already: an earlier attempt went through after all. A call refused as signed out says
      // so only when the session isn't someone else's: signing out would end theirs and wipe their copy.
      const gone =
        refusalCode(e) === "accountDeletionService:notFound" ||
        (signedOut && unsure.current && ["theirs", "nobody"].includes(await whoseSession(userId)));
      if (gone) return void (await signOut());
      unsure.current ||= unanswered(e);
      setError(refusalMessage(e));
      if (refusalCode(e) === "accountDeletionService:lastOwner") reload();
      // Signed out elsewhere, nothing deleted: unsent changes are kept, as any ended session's are.
      if (signedOut) await checkSessionNow(userId);
      setBusy(false);
      return;
    }
    await signOut();
  };

  return { blockers, loadFailed, retry: reload, busy, error, remove };
}
