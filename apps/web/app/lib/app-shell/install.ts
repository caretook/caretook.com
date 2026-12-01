import { useSyncExternalStore } from "react";
import { canDictate, hasCoarsePointer, type DictationNav } from "../assistant/canDictate";

/** The installed app (opened from the home screen), which has no browser bar of its own. */
export const STANDALONE_QUERY = "(display-mode: standalone)";

/**
 * How this device can install the app: the browser's own `prompt`, the `ios`
 * Share sheet, the browser's `menu`; null when it can't, or needn't.
 */
export type InstallWay = "prompt" | "ios" | "menu" | null;

/** The parts of `navigator` the rule reads; `standalone` is Safari's own. */
export type InstallNav = DictationNav & { standalone?: boolean };

/** Chrome's `beforeinstallprompt` event, which TypeScript's DOM types don't have. */
export type InstallPromptEvent = Event & {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallDevice = {
  nav: InstallNav;
  coarsePointer: boolean;
  standalone: boolean;
  target: "web" | "native";
  hasPrompt: boolean;
};

/** The way for a device as described; a Mac that passes the mobile rule is an iPad in desktop mode. */
export function installWay({ nav, coarsePointer, standalone, target, hasPrompt }: InstallDevice): InstallWay {
  if (target === "native" || standalone || nav.standalone) return null;
  if (!canDictate(nav, coarsePointer)) return null;
  if (hasPrompt) return "prompt";
  return /iPhone|iPad|iPod|Macintosh/i.test(nav.userAgent) ? "ios" : "menu";
}

/** The kept prompt event, kept too while its answer is awaited (`asked`). */
let kept: { event: InstallPromptEvent; asked: boolean } | null = null;
/** The app was installed while this page was open. */
let installed = false;
const listeners = new Set<() => void>();

const tell = () => listeners.forEach((listener) => listener());

const markInstalled = () => {
  kept = null;
  installed = true;
  tell();
};

/** Keeps the browser's install prompt for a button of ours, and sees an install; returns how to stop. */
export function watchInstall(win: EventTarget): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault();
    kept = { event: event as InstallPromptEvent, asked: false };
    tell();
  };
  win.addEventListener("beforeinstallprompt", onPrompt);
  win.addEventListener("appinstalled", markInstalled);
  return () => {
    win.removeEventListener("beforeinstallprompt", onPrompt);
    win.removeEventListener("appinstalled", markInstalled);
  };
}

/**
 * Shows the kept prompt. Call it in the press itself: the browser wants a user
 * gesture. Each prompt shows once, and is dropped when it is answered. Once
 * accepted the app counts as installed, so the menu steps never show while the
 * browser is still installing it.
 */
export function promptInstall(): void {
  const asking = kept;
  if (!asking || asking.asked) return;
  asking.asked = true;
  const drop = () => {
    if (kept !== asking) return;
    kept = null;
    tell();
  };
  try {
    asking.event.prompt().catch(drop);
    asking.event.userChoice.then(({ outcome }) => {
      if (outcome !== "accepted") drop();
      else if (kept === asking) markInstalled();
    }, drop);
  } catch {
    drop();
  }
}

/** The way right now, on this device. */
export function currentInstallWay(): InstallWay {
  if (installed) return null;
  return installWay({
    nav: navigator,
    coarsePointer: hasCoarsePointer(),
    standalone: window.matchMedia(STANDALONE_QUERY).matches,
    target: import.meta.env.BUILD_TARGET,
    hasPrompt: kept !== null,
  });
}

/** Calls back when the prompt, an install or the standalone query changes the way. */
export function subscribeInstall(onChange: () => void): () => void {
  const query = window.matchMedia(STANDALONE_QUERY);
  listeners.add(onChange);
  query.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    query.removeEventListener("change", onChange);
  };
}

/** `currentInstallWay()` for a component, live; null on the server and before hydration. */
export const useInstallWay = (): InstallWay =>
  useSyncExternalStore(subscribeInstall, currentInstallWay, () => null);

/** Tests only: forgets the kept prompt and any install seen. */
export function resetInstall(): void {
  kept = null;
  installed = false;
  tell();
}
