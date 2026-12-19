import type { Language } from "@caretook/data/language";

import { useSyncExternalStore } from "react";
import { useMatches } from "react-router";
import { parseLanguage } from "@caretook/data/language";
import { documentLanguage } from "~/lib/i18n/documentLanguage";
import { useLanguage } from "~/lib/i18n/useText";
import { startupDisplay, useStartup } from "~/lib/sync/startup";
import { LoadingMark } from "./LoadingMark";
import { StagingTimings } from "./StagingTimings";

/** Nothing to hear: the language on screen is `useLanguage`'s, which renders again by itself. */
const subscribe = () => () => {};

/**
 * The language to show the start in. Hydration has to render what the page
 * holds, which the service worker (or the native file) may have kept in
 * another language: so it takes the page's own `<html lang>`, and the language
 * on screen right after. The server renders both in the same one.
 */
const useStartLanguage = (): Language => {
  const ids = useMatches().map(({ id }) => id);
  const language = documentLanguage(useLanguage(), ids);
  return useSyncExternalStore(
    subscribe,
    () => language,
    () => (typeof document === "undefined" ? null : parseLanguage(document.documentElement.lang)) ?? language,
  );
};

/**
 * The app starting (B-806): the mark, the startup's step ("Opening
 * Caretook…", B-957) and a progress bar, centred, while the first load waits
 * on the route chunks, the session and the local database. It's root.tsx's
 * `HydrateFallback`, so the server's page and the native SPA's file show it
 * (at its first step) before any script runs: its look is plain classes on
 * the theme tokens (THEME_SCRIPT has set them by then), and app.css's
 * `[data-app-loading]` keeps it invisible for its first 300 ms (a quick start
 * doesn't flicker) and drops the spinner and the bar under reduced motion.
 * The steps come from `lib/sync/startup`. It says nothing about being
 * offline; the frame's banner does once the app is up. Its look is
 * `LoadingMark`, shared with the in-app `ui/PageLoading`.
 */
export function AppLoading() {
  const display = startupDisplay(useStartup(), useStartLanguage());
  return (
    <main data-app-loading="" className="grid min-h-dvh place-items-center bg-base-200 p-6 text-base-content">
      <LoadingMark {...display} />
      <StagingTimings />
    </main>
  );
}
