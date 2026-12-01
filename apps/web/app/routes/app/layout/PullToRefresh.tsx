import { useSyncExternalStore } from "react";
import { LayoutChunk, layoutChunk, startChunk } from "./layoutChunk";

/** The installed app (opened from the home screen), which has no reload control of its own. */
export const STANDALONE_QUERY = "(display-mode: standalone)";

/** The gesture and its indicator (PullToRefreshView.tsx): off the first load of a browser tab, which never uses them. */
const loadView = layoutChunk((chunks) => chunks.pullToRefresh());

// The installed app starts loading it with the layout's own code, before the page is there to pull.
startChunk(loadView, () => window.matchMedia(STANDALONE_QUERY).matches);

const subscribeStandalone = (onChange: () => void) => {
  const query = window.matchMedia(STANDALONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** True in the installed app; false in a browser tab and on the server. */
const useStandalone = () =>
  useSyncExternalStore(
    subscribeStandalone,
    () => window.matchMedia(STANDALONE_QUERY).matches,
    () => false,
  );

/**
 * Pull to refresh, in the installed app only: its code starts loading with
 * the layout's, and mounts with the frame. If its chunk can't load, the page
 * goes on without it.
 */
export function PullToRefresh() {
  return <LayoutChunk on={useStandalone()} load={loadView} props={{}} />;
}
