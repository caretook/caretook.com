// The part of `install.ts` every page loads: it catches the browser's install
// prompt, which can come before the page is up, and keeps it. How to ask and
// what this device can do (`install.ts`) load with the pages that show them, so
// this imports nothing.

/** The installed app (opened from the home screen), which has no browser bar of its own. */
export const STANDALONE_QUERY = "(display-mode: standalone)";

/**
 * Whether this is the installed app: the native build (its web view says display-mode browser), or the website
 * opened from the home screen (`navigator.standalone` is Safari's own word for it).
 */
export const inInstalledApp = () =>
  import.meta.env.BUILD_TARGET === "native" ||
  window.matchMedia(STANDALONE_QUERY).matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** Chrome's `beforeinstallprompt` event, which TypeScript's DOM types don't have. */
export type InstallPromptEvent = Event & {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** For `install.ts`. */
export const installState: {
  /** The kept prompt event, kept too while its answer is awaited (`asked`). */
  kept: { event: InstallPromptEvent; asked: boolean } | null;
  /** The app was installed while this page was open. */
  installed: boolean;
} = { kept: null, installed: false };
export const installListeners = new Set<() => void>();

/** Changes what is known and tells the subscribers. */
export const setInstall = (change: Partial<typeof installState>) => {
  Object.assign(installState, change);
  installListeners.forEach((listener) => listener());
};

export const markInstalled = () => setInstall({ kept: null, installed: true });

/** Keeps the browser's install prompt for a button of ours, and sees an install; returns how to stop. */
export function watchInstall(win: EventTarget): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault();
    setInstall({ kept: { event: event as InstallPromptEvent, asked: false } });
  };
  win.addEventListener("beforeinstallprompt", onPrompt);
  win.addEventListener("appinstalled", markInstalled);
  return () => {
    win.removeEventListener("beforeinstallprompt", onPrompt);
    win.removeEventListener("appinstalled", markInstalled);
  };
}
