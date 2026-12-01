import { useEffect, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";

/**
 * Whether this member has an assistant connected to the group: true or false
 * once the server has answered, null before that, offline, on any error and
 * while not `enabled`. Connections aren't synced, so it asks
 * `connector.listMine`, on enabling and each time the window is focused.
 * Coming back makes the last answer unknown until the new one, since a
 * connection may have been made in another tab; only the latest read counts,
 * and only for the group it was made for. It's read as this member only: under
 * anyone else's session it's an error.
 */
export function useConnected(groupId: string, enabled: boolean): boolean | null {
  const { userId } = useGroup();
  const [answer, setAnswer] = useState<{ groupId: string; connected: boolean } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let latest = 0;
    const forget = () => {
      latest++;
      setAnswer(null);
    };
    const read = async () => {
      const mine = ++latest;
      const connected = await rpc.connector.listMine(undefined, { context: { forUser: userId } }).then(
        (grants) => grants.some((g) => g.groupId === groupId),
        () => null,
      );
      if (mine === latest) setAnswer(connected === null ? null : { groupId, connected });
    };
    const onFocus = (e: Event) => {
      // Capturing hears every field's and link's focus too: only the window's own counts.
      if (e.target !== window) return;
      forget();
      void read();
    };
    // Forgotten on leaving: the page turns visible, and the nudges look again, before it's focused.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") forget();
    };
    void read();
    // Capturing, so the answer is unknown before the nudges' own listeners look again.
    window.addEventListener("focus", onFocus, true);
    document.addEventListener("visibilitychange", onVisibility, true);
    return () => {
      window.removeEventListener("focus", onFocus, true);
      document.removeEventListener("visibilitychange", onVisibility, true);
      forget();
    };
  }, [userId, groupId, enabled]);

  return enabled && answer?.groupId === groupId ? answer.connected : null;
}
