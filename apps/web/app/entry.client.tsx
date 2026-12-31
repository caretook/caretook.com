// React Router's default client entry, plus the service worker (B-144):
// registered on production web builds only, after the page has loaded, so it
// never competes with the first paint, and on a first launch into the app after
// the first sync (lib/app-shell/serviceWorkerTurn.ts). The dev server would fight Vite's hot
// reload, and the native app ships its files: both conditions are constants
// at build, so dev and native builds drop the registration altogether.
// A failed chunk after a deploy reloads to where the person was going, once
// (lib/app-shell/staleChunk.ts, B-735); not on native, whose chunks ship inside.
// In the store app, links to other origins open in the in-app browser (lib/native).
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { HydratedRouter } from "react-router/dom";

import { watchInstall } from "./lib/app-shell/installWatch";
import { registerServiceWorker, tellWorkerLanguage } from "./lib/app-shell/serviceWorkerRegister";
import { installTurn } from "./lib/app-shell/serviceWorkerTurn";
import { watchStaleChunks } from "./lib/app-shell/staleChunk";
import { startLanguage } from "./lib/i18n/language";
import { deviceText } from "./lib/i18n/text";
import { ageMark } from "./lib/native/ageMark";
import { sourceOf, startArrival, takeArrival, withArrival } from "./lib/marketing/arrival";
import { browserPage } from "./routes/marketing/site/browserPage";
import { pageAt } from "./routes/marketing/site/pages";

// Production only: the dev server reloads for its own reasons (a module that doesn't compile).
const instrumentations = import.meta.env.PROD ? watchStaleChunks(import.meta.env.BUILD_TARGET, window) : [];

const start = () =>
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <I18nextProvider i18n={deviceText}>
          <HydratedRouter instrumentations={instrumentations} />
        </I18nextProvider>
      </StrictMode>,
    );
  });

// The store app asks the phone for an age group at its first start (docs/domain/age-group.md), and nothing
// starts before that is settled: the router's loaders already check the session and sync.
const begin = () => {
  if (import.meta.env.BUILD_TARGET !== "native" || ageMark() === "open") return start();
  import("./components/age/openAgeGate")
    .then(({ openAgeGate }) => openAgeGate())
    .then(start, (error: unknown) => {
      console.error("The age group page failed", error);
      // Our own fault lets people in, but never undoes a stop.
      if (ageMark() !== "stopped") start();
    });
};

// The browser can offer its install prompt before the page is up, so it is caught from the start.
if (import.meta.env.BUILD_TARGET === "web") watchInstall(window);
// Loaded in the native build only: a static import stays in the web's entry, unused.
if (import.meta.env.BUILD_TARGET === "native") {
  // The app's web view reports display-mode browser: CSS for the installed app reads this too (B-3189).
  document.documentElement.dataset.nativeApp = "";
  void import("./lib/native/platform").then(({ installNativeLinks }) => installNativeLinks());
  // From the first paint: the opening screen has a clock over it too.
  void import("./lib/native/systemBars").then(({ followPageTheme }) => followPageTheme());
  // What a save and a todo's tick feel like.
  void Promise.all([import("./lib/core/savedTap"), import("./lib/native/textCapture")]).then(
    ([{ feltBy }, { buzz }]) => feltBy(buzz),
  );
}

// A public page follows the browser's language (B-1776): the prerendered file is replaced by its
// other-language address before anything starts. Only the page list is read, no page content.
const elsewhere =
  import.meta.env.BUILD_TARGET === "web"
    ? browserPage(location.pathname, navigator.languages, navigator.userAgent)
    : null;

// Where a visit to a public page came from, worked out before anything starts. Our pages send
// no referrer, so it travels in the address to the other-language page, and comes off there.
let query = location.search;
if (import.meta.env.BUILD_TARGET === "web" && pageAt(location.pathname)) {
  const arrival = takeArrival(location.search);
  const loaded = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const source =
    arrival.source ??
    sourceOf({ referrer: document.referrer, host: location.hostname, loaded: loaded?.type ?? "navigate" });
  if (elsewhere) query = withArrival(arrival.search, source);
  else {
    if (arrival.search !== location.search)
      history.replaceState(history.state, "", location.pathname + arrival.search + location.hash);
    startArrival(location.pathname, source);
  }
}

if (elsewhere) {
  location.replace(elsewhere + query + location.hash);
} else {
  // Another language's text loads first, so the page doesn't flash English; English starts at once.
  const language = startLanguage();
  if (language) void language.then(begin);
  else begin();
}

if (import.meta.env.PROD && import.meta.env.BUILD_TARGET === "web" && "serviceWorker" in navigator) {
  const register = () =>
    installTurn({
      controlled: !!navigator.serviceWorker.controller,
      path: () => window.location.pathname,
      // Loaded on demand, so the sync's code stays out of the entry chunk.
      synced: async () => (await import("./lib/sync")).firstSyncFinished(),
    })
      .then(() => registerServiceWorker(navigator.serviceWorker))
      // The worker keeps the language's text for offline, now and after a switch.
      .then(() => tellWorkerLanguage(navigator.serviceWorker, deviceText))
      .catch((error: unknown) => {
        // No worker means no offline reload, nothing worse: say so, don't break the page.
        console.warn("Service worker registration failed", error);
      });
  if (document.readyState === "complete") void register();
  else window.addEventListener("load", () => void register(), { once: true });
}
