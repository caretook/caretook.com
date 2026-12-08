import { frame } from "@caretook/data/i18n";
import { CloudOff } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Notice } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useSyncState } from "~/lib/sync";

/** The strip's words in English, what the tests read. */
export const OFFLINE_TEXT = frame.text.sync.banner;

/**
 * How long the device must stay not connected, with the browser offline
 * (`navigator.onLine` false), before the banner shows. A cold load is "not
 * connected" until PowerSync connects, and a drop waits PowerSync's retry
 * delay (`retryDelayMs`, 5 s ± 10% by default) before it reconnects (B-840):
 * the grace outlasts that delay plus a reconnect.
 */
export const OFFLINE_GRACE_MS = 10_000;

/**
 * The same, while the browser says it's online (B-904): PowerSync drops
 * `connected` whenever its sync stream ends, and with the network up that's
 * the sync service, not the device: its restart, a closed stream, a reconnect
 * stretched past one retry by a loaded machine, or the network gone in a way
 * the browser can't see. Only a drop past PowerSync's own connect timeout
 * (30 s), with its retries failing, shows the strip then.
 */
export const UNREACHABLE_GRACE_MS = 30_000;

/**
 * On the dev server the local PowerSync container and the dev server itself
 * restart under you (`docker compose restart powersync`, `risa serve
 * --restart`), and a busy machine stretches each reconnect: the drops that
 * showed the strip at random while online (B-904). Dev only; production keeps
 * `UNREACHABLE_GRACE_MS`.
 */
export const DEV_UNREACHABLE_GRACE_MS = 90_000;

/**
 * A strip on every /app page while the device is offline (B-804): the same
 * connection state the header's `SyncIndicator` reads, never a second source,
 * once it has been not connected for `OFFLINE_GRACE_MS` with the browser
 * offline, or for `UNREACHABLE_GRACE_MS` while the browser says it's online
 * (from mount or from the drop). Not dismissable; it goes at once when the
 * connection is back. A kit `Notice` fixed at the bottom of the screen,
 * centred (`[data-offline-banner]` in app.css places it): on phones above the
 * tab bar and its Jot circle, else above the safe area; from `sm` its sides
 * stop short of the corner Jot button. Fixed, it takes no room, so showing it
 * never moves the page (B-905), and at the bottom it never covers the header
 * or a page's title and header row (B-1566). While it shows, the page gets
 * room at its end (app.css, from `--offline-height`, measured here) so its
 * last rows scroll clear of it, and a toast sits just above it (B-1575). Its
 * layer (`z-30`) stays under the header, the tab bar and the corner Jot button
 * (`z-40`) and sheets (`z-50`). The live region stays mounted and only its
 * content changes, so going offline is announced once.
 */
export function OfflineBanner() {
  const t = useText(frame);
  const state = useSyncState();
  const offline = useOfflineAfterGrace(!!state && !state.connected, useBrowserOnline());
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => followHeight(region.current), []);
  return (
    <div
      ref={region}
      role="status"
      data-offline-banner=""
      className="pointer-events-none fixed inset-x-0 z-30 px-4 print:hidden"
    >
      {offline && (
        <Notice
          tone="warning"
          icon={CloudOff}
          role="none"
          data-offline-strip=""
          className="pointer-events-auto mx-auto max-w-2xl shadow-md"
        >
          {t("sync.banner")}
        </Notice>
      )}
    </div>
  );
}

/**
 * The strip's height, as `--offline-height` on the root, through every resize
 * (its words wrap on a narrow screen): app.css reserves that much room at the
 * page's end and lifts the toasts over it while the strip shows.
 */
function followHeight(region: HTMLDivElement | null) {
  if (!region) return;
  const root = document.documentElement;
  const fit = () => root.style.setProperty("--offline-height", `${region.getBoundingClientRect().height}px`);
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(region);
  return () => {
    observer.disconnect();
    root.style.removeProperty("--offline-height");
  };
}

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

/** The browser's own idea of a connection (`navigator.onLine`); online on the server. */
const useBrowserOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

/** How long a drop must hold before the banner shows, by what the browser says. */
export const offlineGraceMs = (browserOnline: boolean, dev = import.meta.env.DEV) =>
  browserOnline ? (dev ? DEV_UNREACHABLE_GRACE_MS : UNREACHABLE_GRACE_MS) : OFFLINE_GRACE_MS;

/**
 * `offline`, once it has held for its grace (`offlineGraceMs`), counted from
 * the drop (or mount): the browser going offline mid-drop shortens what's
 * left, never restarts it. False at once when it ends.
 */
function useOfflineAfterGrace(offline: boolean, browserOnline: boolean) {
  const [graceOver, setGraceOver] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    if (!offline) return;
    since.current = Date.now();
    return () => setGraceOver(false);
  }, [offline]);
  const grace = offlineGraceMs(browserOnline);
  useEffect(() => {
    if (!offline) return;
    const timer = setTimeout(() => setGraceOver(true), Math.max(0, since.current + grace - Date.now()));
    return () => clearTimeout(timer);
  }, [offline, grace]);
  return offline && graceOver;
}
