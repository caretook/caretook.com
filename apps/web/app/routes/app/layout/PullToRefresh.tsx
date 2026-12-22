import { useSyncExternalStore } from "react";
import { STANDALONE_QUERY } from "~/lib/app-shell/installWatch";
import { LayoutChunk, layoutChunk, startChunk } from "./layoutChunk";

export { STANDALONE_QUERY };

/** The gesture and its indicator (PullToRefreshView.tsx): off the first load of a browser tab, which never uses them. */
const loadView = layoutChunk((chunks) => chunks.pullToRefresh());

/** The installed web app, or the iPhone and Android apps, whose web view says display-mode browser (B-3189). */
const installed = () =>
  import.meta.env.BUILD_TARGET === "native" || window.matchMedia(STANDALONE_QUERY).matches;

// The installed app starts loading it with the layout's own code, before the page is there to pull.
startChunk(loadView, installed);

const subscribeStandalone = (onChange: () => void) => {
  const query = window.matchMedia(STANDALONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** True in the installed app (web or native); false in a browser tab and on the server. */
const useStandalone = () => useSyncExternalStore(subscribeStandalone, installed, () => false);

/**
 * Pull to refresh, in the installed app only: its code starts loading with
 * the layout's, and mounts with the frame. If its chunk can't load, the page
 * goes on without it.
 */
export function PullToRefresh() {
  return <LayoutChunk on={useStandalone()} load={loadView} props={{}} />;
}
