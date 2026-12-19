import { lazy, Suspense, useSyncExternalStore } from "react";
import { showsTimings } from "~/lib/sync/firstSyncTimings";

const FirstSyncTimings = lazy(() =>
  import("./FirstSyncTimings").then((m) => ({ default: m.FirstSyncTimings })),
);

const subscribe = () => () => {};

/**
 * `FirstSyncTimings` on the two loading screens, on staging only. Nothing on
 * the server and while hydrating, so the page stays as the server made it,
 * and nothing until its code has come. Temporary, as the line is (B-2955).
 */
export function StagingTimings() {
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted || !showsTimings(import.meta.env.APP_ENV)) return null;
  return (
    <Suspense fallback={null}>
      <FirstSyncTimings />
    </Suspense>
  );
}
