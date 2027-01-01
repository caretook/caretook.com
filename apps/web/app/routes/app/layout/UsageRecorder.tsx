import { useEffect, useEffectEvent, useRef } from "react";
import { useMatches } from "react-router";
import { screenOf } from "~/lib/app-shell/reportDetails";
import { startUsage, track } from "~/lib/usage-analytics/usage";

/**
 * Runs the device's usage recorder for the signed-in user and records each
 * screen opened: once per change of the deepest route or of the user, with its
 * group if it has one. Renders nothing.
 */
export function UsageRecorder({ userId }: { userId: string }) {
  // store-build:
  // Before the effect below: nothing is recorded until the recorder has started.
  useEffect(() => startUsage(userId), [userId]);

  const match = useMatches().at(-1);
  const routeId = match?.id;
  const opened = useEffectEvent(() =>
    track("page.opened", { screen: screenOf(routeId) }, match?.params.groupId),
  );
  // StrictMode reruns the effect for the same user and screen: that is no new open.
  const last = useRef<string>(undefined);
  useEffect(() => {
    const key = `${userId} ${routeId}`;
    if (last.current === key) return;
    last.current = key;
    opened();
  }, [userId, routeId]);
  // store-build end

  return null;
}
