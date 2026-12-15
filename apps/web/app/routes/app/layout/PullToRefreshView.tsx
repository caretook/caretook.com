import { useEffect, useRef } from "react";
import { frame } from "@caretook/data/i18n";
import { RefreshCw } from "lucide-react";
import { useText } from "~/lib/i18n/useText";
import { pullRefresh, usePullToRefresh } from "./usePullToRefresh";

/**
 * The page's own background while a pull lasts (B-1136): the theme's primary,
 * so what the pull uncovers above the page (the root's background) is the
 * brand colour, in either theme. Set on `<html>` only: `<body>` keeps its own
 * base colour over the page itself.
 */
export const PULL_SURFACE = "bg-primary";

/**
 * How long the frame takes to ease back after a pull: app.css's `--motion`
 * (240 ms) and a margin. Until then `<html>` keeps `data-pull="settle"`.
 */
const SETTLE_MS = 320;

/**
 * Moves the whole /app frame with the pull (app.css's `--pull-y`): while
 * `distance` is above 0 `<html>` has `data-pull="drag"` and `--pull-y` set to
 * it, so the header, the screen and the tab bar follow the finger together;
 * when it drops to 0 they ease back (`"settle"`), and then both go, so
 * nothing is transformed between pulls.
 */
function useFrameFollows(distance: number) {
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const root = document.documentElement;
    if (distance > 0) {
      clearTimeout(settling.current);
      root.dataset.pull = "drag";
      root.style.setProperty("--pull-y", `${distance}px`);
      return;
    }
    if (root.dataset.pull !== "drag") return;
    root.dataset.pull = "settle";
    root.style.setProperty("--pull-y", "0px");
    settling.current = setTimeout(() => {
      delete root.dataset.pull;
      root.style.removeProperty("--pull-y");
    }, SETTLE_MS);
  }, [distance]);
  useEffect(
    () => () => {
      clearTimeout(settling.current);
      delete document.documentElement.dataset.pull;
      document.documentElement.style.removeProperty("--pull-y");
    },
    [],
  );
}

/**
 * Pull to refresh itself, the gesture (`usePullToRefresh`) and its indicator,
 * mounted by `PullToRefresh` in the installed app only: a round primary chip at the top of the viewport (under the top safe area),
 * so it shows from the first pixels of the pull and never depends on how the
 * page has scrolled. The whole frame moves down with the pull
 * (`useFrameFollows`); once the strip it uncovers is tall enough, the chip
 * sits in the middle of it, above the header, and over the header before
 * that. Its arrow turns as the pull nears the threshold, then spins while the
 * page reloads. While it shows, the root's background is `PULL_SURFACE`; it
 * goes back as soon as the pull ends or is dropped. It moves only with the
 * finger; the spin is motion-safe. A status named for what letting go will
 * do. Draws nothing while idle.
 */
export function PullToRefreshView() {
  const t = useText(frame);
  const { distance, armed, refreshing } = usePullToRefresh();
  const pulling = distance > 0;
  useFrameFollows(distance);
  useEffect(() => {
    if (!pulling) return;
    const root = document.documentElement;
    root.classList.add(PULL_SURFACE);
    return () => root.classList.remove(PULL_SURFACE);
  }, [pulling]);
  if (!pulling) return null;
  const label = t(refreshing ? "pull.refreshing" : armed ? "pull.release" : "pull.pull");
  const turn = Math.min(distance / pullRefresh.threshold, 1) * 270;
  return (
    <div
      role="status"
      aria-label={label}
      data-pull-refresh={refreshing ? "refreshing" : armed ? "armed" : "pulling"}
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top,0px)+0.5rem)] z-50 flex justify-center print:hidden"
      // Centred in the uncovered strip (from the safe area down to the moved header): the 40px chip and its 0.5rem top.
      style={{
        transform: `translateY(max(0px, calc((${distance}px - env(safe-area-inset-top, 0px) - 3.5rem) / 2)))`,
      }}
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
