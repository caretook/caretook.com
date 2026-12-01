import type { Connected } from "~/lib/app-shell/setupNudges";

import { useEffect, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";

/** How long an answer may stay "reading" before it counts as unknown. */
export const CONNECTED_TIMEOUT_MS = 5_000;

/**
 * Whether this member has an assistant connected to the group: true or false
 * once the server has answered, `"reading"` until then, and null (unknown)
 * offline, on any error, with no answer within `CONNECTED_TIMEOUT_MS` (a later
 * one still counts) and while not `enabled`. Connections aren't synced, so it
 * asks `connector.listMine`, on enabling and each time the window is focused.
 * Leaving and coming back put the last answer back to reading until the new
 * one, since a connection may have been made in another tab; only the latest
 * read counts, and only for the group it was made for. It's read as this
 * member only: under anyone else's session it's an error.
 */
export function useConnected(groupId: string, enabled: boolean): Connected {
  const { userId } = useGroup();
  /** The group's settled answer (null: unknown); none while it's being read. */
  const [answer, setAnswer] = useState<{ groupId: string; connected: boolean | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const forget = () => {
      latest++;
      clearTimeout(timer);
      setAnswer(null);
    };
    const giveUpLater = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => setAnswer((settled) => settled ?? { groupId, connected: null }),
        CONNECTED_TIMEOUT_MS,
      );
    };
    const read = async () => {
      const mine = ++latest;
      giveUpLater();
      const connected = await rpc.connector.listMine(undefined, { context: { forUser: userId } }).then(
        (grants) => grants.some((g) => g.groupId === groupId),
        () => null,
      );
      if (mine !== latest) return;
      clearTimeout(timer);
      setAnswer({ groupId, connected });
    };
    const onFocus = (e: Event) => {
      // Capturing hears every field's and link's focus too: only the window's own counts.
      if (e.target !== window) return;
      forget();
      void read();
    };
    // Forgotten on leaving: the page turns visible, and the nudges look again, before it's focused.
    // Visible and never focused (another window has it), it's unknown after the same time.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") forget();
      else giveUpLater();
    };
    void read();
    // Capturing, so the answer is reading before the nudges' own listeners look again.
    window.addEventListener("focus", onFocus, true);
    document.addEventListener("visibilitychange", onVisibility, true);
    return () => {
      window.removeEventListener("focus", onFocus, true);
      document.removeEventListener("visibilitychange", onVisibility, true);
      forget();
    };
  }, [userId, groupId, enabled]);

  if (!enabled) return null;
  return answer?.groupId === groupId ? answer.connected : "reading";
}
