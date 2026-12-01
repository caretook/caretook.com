import type { ApiOutputs } from "~/lib/core/rpc";

import { ORPCError } from "@orpc/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkSessionNow } from "~/lib/auth/session";
import { rpc } from "~/lib/core/rpc";

export type GoogleStatus = ApiOutputs["calendars"]["google"]["status"];

/**
 * The member's Google connection for the group (`calendars.google.status`),
 * loaded when the card shows online, and again on `reload` (after
 * Disconnect). `failed` when the status couldn't be read. The call names the
 * user; refused as signed out, it asks who is signed in (once, not each time),
 * and someone else's session replaces the page.
 */
export function useGoogleStatus(userId: string, groupId: string, online: boolean) {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const checked = useRef(false);

  useEffect(() => {
    if (!online) return;
    let live = true;
    rpc.calendars.google.status({ groupId }, { context: { forUser: userId } }).then(
      (next) => {
        if (!live) return;
        setStatus(next);
        setFailed(false);
      },
      (e: unknown) => {
        if (!live) return;
        setFailed(true);
        if (checked.current || !(e instanceof ORPCError) || e.code !== "UNAUTHORIZED") return;
        checked.current = true;
        void checkSessionNow(userId);
      },
    );
    return () => {
      live = false;
    };
  }, [userId, groupId, online, asked]);

  const reload = useCallback(() => setAsked((n) => n + 1), []);
  return { status, failed, reload };
}
