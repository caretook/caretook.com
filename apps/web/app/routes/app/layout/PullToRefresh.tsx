import type { ComponentType } from "react";

import { useEffect, useState, useSyncExternalStore } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";

/** The installed app (opened from the home screen), which has no reload control of its own. */
export const STANDALONE_QUERY = "(display-mode: standalone)";

/** The gesture and its indicator (PullToRefreshView.tsx): off the first load of a browser tab, which never uses them. */
const loadView = () => optionalChunk(() => import("./PullToRefreshView"));

// The installed app starts loading it with the layout's own code, before the page is there to pull.
if (typeof window !== "undefined" && window.matchMedia(STANDALONE_QUERY).matches) loadView().catch(() => {});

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
  const standalone = useStandalone();
  const [View, setView] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (!standalone) return;
    let live = true;
    loadView().then(
      (m) => live && setView(() => m.PullToRefreshView),
      () => {},
    );
    return () => void (live = false);
  }, [standalone]);
  return standalone && View ? <View /> : null;
}
