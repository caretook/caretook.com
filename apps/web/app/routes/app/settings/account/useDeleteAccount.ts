import { ORPCError } from "@orpc/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSubmit } from "react-router";
import { checkSessionNow } from "~/lib/auth/session";
import { toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";

/** The check for groups in the way failed. */
export const BLOCKERS_FAILED = "Couldn't check your care groups. Check your connection and try again.";

/** A deletion with no answer from the server: it may have gone through. */
export const DELETE_UNANSWERED =
  "Couldn't tell whether your account was deleted. Check your connection and try again.";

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
  if (unanswered(e)) return DELETE_UNANSWERED;
  if (refusalCode(e)?.startsWith("accountDeletionService:")) return (e as Error).message;
  const result = toActionResult(e);
  return result.ok ? null : result.error;
};

/**
 * Deleting your own account. While `online`, loads the groups in the way
 * (`blockers`: null until known). `remove` deletes the account, then signs out as Sign
 * out does: a POST to `/sign-out`, which wipes the device before telling the
 * server (no session is left there, and that's fine) and opens `/sign-in`.
 */
export function useDeleteAccount(userId: string, online: boolean) {
  const submit = useSubmit();
  const [blockers, setBlockers] = useState<Blocker[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An attempt the server never answered may have deleted the account.
  const unsure = useRef(false);
  // Only the latest load counts, so a slow one never replaces a newer one's answer.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const found = await rpc.account.deleteBlockers().catch(() => null);
    if (turn !== latest.current) return;
    setLoadFailed(found === null);
    if (found) setBlockers(found);
  }, []);

  useEffect(() => {
    if (online) void load();
    return () => {
      latest.current++;
    };
  }, [online, load]);

  const signOut = () => submit(null, { method: "post", action: "/sign-out" });

  const remove = async (confirmEmail: string) => {
    setError(null);
    setBusy(true);
    try {
      await rpc.account.delete({ confirmEmail });
    } catch (e) {
      const signedOut = e instanceof ORPCError && e.code === "UNAUTHORIZED";
      // Gone already: an earlier attempt went through after all.
      const gone = refusalCode(e) === "accountDeletionService:notFound" || (signedOut && unsure.current);
      if (gone) return void (await signOut());
      unsure.current ||= unanswered(e);
      setError(refusalMessage(e));
      if (refusalCode(e) === "accountDeletionService:lastOwner") await load();
      // Signed out elsewhere, nothing deleted: unsent changes are kept, as any ended session's are.
      if (signedOut) await checkSessionNow(userId);
      setBusy(false);
      return;
    }
    await signOut();
  };

  return { blockers, loadFailed, retry: load, busy, error, remove };
}
