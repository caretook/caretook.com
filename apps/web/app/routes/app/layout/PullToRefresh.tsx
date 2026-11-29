import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { pullRefresh, usePullToRefresh } from "./usePullToRefresh";

/**
 * The page's own background while a pull lasts (B-1136): the theme's primary,
 * so what the pull uncovers above the page (the root's background) is the
 * brand colour, in either theme. Set on `<html>` only: `<body>` keeps its own
 * base colour over the page itself.
 */
export const PULL_SURFACE = "bg-primary";

/**
 * The pull-to-refresh indicator (`usePullToRefresh`, the installed app only):
 * a round primary chip pinned to the top of the viewport (under the top safe
 * area, over the header), so it shows from the first pixels of the pull and
 * never depends on how the page has scrolled. It follows the finger, its arrow
 * turning as the pull nears the threshold, then spins while the page reloads.
 * While it shows, the root's background is `PULL_SURFACE`; it goes back as
 * soon as the pull ends or is dropped. It moves only with the finger; the spin
 * is motion-safe. A status named for what letting go will do. Draws nothing
 * while idle.
 */
export function PullToRefresh() {
  const { distance, armed, refreshing } = usePullToRefresh();
  const pulling = distance > 0;
  useEffect(() => {
    if (!pulling) return;
    const root = document.documentElement;
    root.classList.add(PULL_SURFACE);
    return () => root.classList.remove(PULL_SURFACE);
  }, [pulling]);
  if (!pulling) return null;
  const label = refreshing ? "Refreshing" : armed ? "Release to refresh" : "Pull to refresh";
  const turn = Math.min(distance / pullRefresh.threshold, 1) * 270;
  return (
    <div
      role="status"
      aria-label={label}
      data-pull-refresh={refreshing ? "refreshing" : armed ? "armed" : "pulling"}
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+0.5rem)] z-50 flex justify-center print:hidden"
      style={{ transform: `translateY(${distance / 2}px)` }}
    >
      <span
        className={`flex size-10 items-center justify-center rounded-full bg-primary text-primary-content shadow-md ${armed ? "" : "opacity-80"}`}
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
