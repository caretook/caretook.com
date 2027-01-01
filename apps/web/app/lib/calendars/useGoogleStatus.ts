import type { ApiOutputs } from "~/lib/core/rpc";

import { ORPCError } from "@orpc/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkSessionNow } from "~/lib/auth/session";
import { readItem, writeItem } from "~/lib/auth/storedItem";
import { rpc } from "~/lib/core/rpc";

export type GoogleStatus = ApiOutputs["calendars"]["google"]["status"];
export type GoogleStatusRead = ReturnType<typeof useGoogleStatus>;

/**
 * Whether to say Google Calendar is coming soon: this server has no Google
 * set up and the member has no connection. Not while that isn't known.
 */
const googleComingSoon = (status: GoogleStatus | null) =>
  status !== null && !status.connected && !status.configured;

/**
 * That this app's server has Google set up, as it last said: for a phone that is offline or still asking. A fact of
 * the server's and nobody's own, so a sign-out leaves it.
 */
const SET_UP = "caretook:googleSetUp";
export const rememberGoogle = ({ configured }: GoogleStatus) => writeItem(SET_UP, configured ? "1" : null);

/**
 * How a sentence about what leaves Caretook names Google Calendar: as it is, as coming soon, or not at all. The
 * phone apps name it only once the server says it is there: Apple and Google Play want nothing announced that
 * isn't (B-5326); while that isn't known, by what the server last said. The website says it's coming.
 */
export type GoogleNamed = "named" | "soon" | "unnamed";
export const googleNamed = (
  status: GoogleStatus | null,
  target: string | undefined = import.meta.env.BUILD_TARGET,
): GoogleNamed => {
  if (target === "native") {
    const isThere = status ? status.connected || status.configured : readItem(SET_UP) !== null;
    return isThere ? "named" : "unnamed";
  }
  return googleComingSoon(status) ? "soon" : "named";
};

/**
 * The member's Google connection for the group (`calendars.google.status`),
 * loaded when the page shows online, and again on `reload` (after
 * Disconnect). Null until it's known, and while offline; `failed` when it
 * couldn't be read. An answer is only for the user and group it was read for.
 * The call names the user; refused as signed out, it asks who is signed in
 * (once per user, not each time), and someone else's session replaces the page.
 */
export function useGoogleStatus(userId: string, groupId: string, online: boolean) {
  const readFor = `${userId}:${groupId}`;
  /** The last answer; a null status is a failed read. */
  const [answer, setAnswer] = useState<{ readFor: string; status: GoogleStatus | null } | null>(null);
  const [asked, setAsked] = useState(0);
  const checked = useRef<string | null>(null);

  useEffect(() => {
    if (!online) return;
    let live = true;
    rpc.calendars.google.status({ groupId }, { context: { forUser: userId } }).then(
      (status) => {
        rememberGoogle(status);
        if (live) setAnswer({ readFor, status });
      },
      (e: unknown) => {
        if (!live) return;
        setAnswer({ readFor, status: null });
        if (checked.current === userId || !(e instanceof ORPCError) || e.code !== "UNAUTHORIZED") return;
        checked.current = userId;
        void checkSessionNow(userId);
      },
    );
    return () => {
      live = false;
    };
  }, [readFor, userId, groupId, online, asked]);

  const reload = useCallback(() => setAsked((n) => n + 1), []);
  const current = online && answer?.readFor === readFor ? answer : null;
  return { status: current?.status ?? null, failed: current !== null && current.status === null, reload };
}
