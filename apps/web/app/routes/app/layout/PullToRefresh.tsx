import { RefreshCw } from "lucide-react";
import { SURFACE } from "~/components/ui";
import { pullRefresh, usePullToRefresh } from "./usePullToRefresh";

/**
 * The pull-to-refresh indicator (`usePullToRefresh`, the installed app only):
 * a round chip under the header that follows the finger, its arrow turning
 * as the pull nears the threshold, then spinning while the page reloads. It
 * moves only with the finger; the spin and the settle are motion-safe. A
 * status named for what letting go will do. Draws nothing while idle.
 */
export function PullToRefresh() {
  const { distance, armed, refreshing } = usePullToRefresh();
  if (!distance) return null;
  const label = refreshing ? "Refreshing" : armed ? "Release to refresh" : "Pull to refresh";
  const turn = Math.min(distance / pullRefresh.threshold, 1) * 270;
  return (
    <div
      role="status"
      aria-label={label}
      data-pull-refresh={refreshing ? "refreshing" : armed ? "armed" : "pulling"}
      className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center print:hidden"
      style={{ transform: `translateY(${distance - 24}px)` }}
    >
      <span
        className={`${SURFACE} flex size-10 items-center justify-center rounded-full ${armed ? "text-primary" : "text-muted"}`}
      >
        <RefreshCw
          aria-hidden="true"
          className={`size-5 ${refreshing ? "motion-safe:animate-spin" : ""}`}
          style={refreshing ? undefined : { transform: `rotate(${turn}deg)` }}
        />
      </span>
    </div>
  );
}
