import { useSyncExternalStore } from "react";
import { canDictate, hasCoarsePointer, type DictationNav } from "../assistant/canDictate";
import { installListeners, installState, markInstalled, setInstall, STANDALONE_QUERY } from "./installWatch";

export { STANDALONE_QUERY, watchInstall, type InstallPromptEvent } from "./installWatch";

/**
 * How this device can install the app: the browser's own `prompt`, the `ios`
 * Share sheet, the browser's `menu`; null when it can't, or needn't.
 */
export type InstallWay = "prompt" | "ios" | "menu" | null;

/** The parts of `navigator` the rule reads; `standalone` is Safari's own. */
export type InstallNav = DictationNav & { standalone?: boolean };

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

/**
 * Shows the kept prompt. Call it in the press itself: the browser wants a user
 * gesture. Each prompt shows once, and is dropped when it is answered. Once
 * accepted the app counts as installed, so the menu steps never show while the
 * browser is still installing it.
 */
export function promptInstall(): void {
  const asking = installState.kept;
  if (!asking || asking.asked) return;
  asking.asked = true;
  setInstall({ kept: asking });
  const drop = () => {
    if (installState.kept === asking) setInstall({ kept: null });
  };
  try {
    asking.event.prompt().catch(drop);
    asking.event.userChoice.then(({ outcome }) => {
      if (outcome !== "accepted") drop();
      else if (installState.kept === asking) markInstalled();
    }, drop);
  } catch {
    drop();
  }
}

/** The way right now, on this device. */
export function currentInstallWay(): InstallWay {
  if (installState.installed) return null;
  return installWay({
    nav: navigator,
    coarsePointer: hasCoarsePointer(),
    standalone: window.matchMedia(STANDALONE_QUERY).matches,
    target: import.meta.env.BUILD_TARGET,
    hasPrompt: installState.kept !== null,
  });
}

/** Calls back when the prompt (kept, asked or dropped), an install or the standalone query changes the way. */
export function subscribeInstall(onChange: () => void): () => void {
  const query = window.matchMedia(STANDALONE_QUERY);
  installListeners.add(onChange);
  query.addEventListener("change", onChange);
  return () => {
    installListeners.delete(onChange);
    query.removeEventListener("change", onChange);
  };
}

/** `currentInstallWay()` for a component, live; null on the server and before hydration. */
export const useInstallWay = (): InstallWay =>
  useSyncExternalStore(subscribeInstall, currentInstallWay, () => null);

/** The kept prompt has been shown and its answer is awaited, so it can't be shown again. */
export const promptAsked = (): boolean => installState.kept?.asked ?? false;

/** `promptAsked()` for a component, live. */
export const usePromptAsked = (): boolean => useSyncExternalStore(subscribeInstall, promptAsked, () => false);

/** Tests only: forgets the kept prompt and any install seen. */
export function resetInstall(): void {
  setInstall({ kept: null, installed: false });
}
