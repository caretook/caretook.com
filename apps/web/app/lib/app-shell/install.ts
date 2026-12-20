import { useSyncExternalStore } from "react";
import { canDictate, hasCoarsePointer, type DictationNav } from "../assistant/canDictate";
import { onDemo } from "../marketing/noindex";
import { installListeners, installState, markInstalled, setInstall, STANDALONE_QUERY } from "./installWatch";

export { STANDALONE_QUERY, watchInstall, type InstallPromptEvent } from "./installWatch";

/**
 * How this device can install the app: the browser's own `prompt`, or the steps
 * of Safari on iOS (`ios`), of Chrome, Samsung Internet, Edge or Firefox on
 * Android (`chrome`, `samsung`, `edge`, `firefox`) or of any other Android
 * browser (`menu`, which names no label: the browsers' differ, and change);
 * null when it can't, or needn't.
 */
export type InstallWay = "prompt" | "ios" | "chrome" | "samsung" | "edge" | "firefox" | "menu" | null;

/**
 * The parts of `navigator` the rule reads; `standalone` is Safari's own,
 * `brave` Brave's (its user agent is Safari's or Chrome's), `userAgentData` Chromium's.
 */
export type InstallNav = DictationNav & {
  standalone?: boolean;
  brave?: unknown;
  userAgentData?: { brands?: readonly { brand: string }[] };
};

export type InstallDevice = {
  nav: InstallNav;
  coarsePointer: boolean;
  standalone: boolean;
  target: "web" | "native";
  hasPrompt: boolean;
};

/** Safari's whole tail: other iOS browsers add their own name to it, and an in-app browser lacks `Version` or `Safari`. */
const SAFARI = /\(KHTML, like Gecko\) Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/;
/** Chrome's whole tail: Samsung Internet, Edge, Opera and the rest add their own name to it. */
const CHROME = /\(KHTML, like Gecko\) Chrome\/[\d.]+ (Mobile )?Safari\/[\d.]+$/;
/** An Android web view (`; wv`), or an app that names itself. */
const WEB_VIEW =
  /; wv\)|\b(FB_IAB|FBAN|FBAV|Instagram|MicroMessenger|Snapchat|Pinterest|LinkedInApp|BytedanceWebview|GSA)\b|\bLine\//;

const isChrome = ({ userAgent, brave, userAgentData }: InstallNav): boolean =>
  CHROME.test(userAgent) &&
  !brave &&
  (userAgentData?.brands?.some(({ brand }) => brand === "Google Chrome") ?? true);

/** An iPhone's or iPad's, of a device that passes the mobile rule: a Mac that does is an iPad in desktop mode. */
const isIos = ({ userAgent }: InstallNav): boolean => /iPhone|iPad|iPod|Macintosh/i.test(userAgent);

const isSafari = ({ userAgent, brave }: InstallNav): boolean => SAFARI.test(userAgent) && !brave;

/** An iPhone or iPad in a browser other than Safari, not the installed app: where `installWay` has no steps to give. */
export const onIosOutsideSafari = ({
  nav,
  coarsePointer,
  standalone,
  target,
}: Omit<InstallDevice, "hasPrompt">): boolean =>
  target === "web" &&
  !standalone &&
  !nav.standalone &&
  canDictate(nav, coarsePointer) &&
  isIos(nav) &&
  !isSafari(nav);

/** The way for a device as described. */
export function installWay({ nav, coarsePointer, standalone, target, hasPrompt }: InstallDevice): InstallWay {
  if (target === "native" || standalone || nav.standalone) return null;
  if (!canDictate(nav, coarsePointer)) return null;
  if (isIos(nav)) return isSafari(nav) ? "ios" : null;
  if (WEB_VIEW.test(nav.userAgent)) return null;
  if (hasPrompt) return "prompt";
  if (isChrome(nav)) return "chrome";
  if (/SamsungBrowser\//.test(nav.userAgent)) return "samsung";
  if (/EdgA\//.test(nav.userAgent)) return "edge";
  if (/Android.*Firefox\//.test(nav.userAgent)) return "firefox";
  return "menu";
}

/**
 * Shows the kept prompt. Call it in the press itself: the browser wants a user
 * gesture. Each prompt shows once, and is dropped when it is answered. Once
 * accepted the app counts as installed, so the menu steps never show while the
 * browser is still installing it. `onRefused` runs when the person refuses it,
 * before the way changes; not when the browser fails to show it.
 */
export function promptInstall(onRefused?: () => void): void {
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
      if (outcome !== "accepted") {
        onRefused?.();
        drop();
      } else if (installState.kept === asking) markInstalled();
    }, drop);
  } catch {
    drop();
  }
}

/** The way right now, on this device; none on the demo, so nothing there offers it: a visitor's copy is temporary. */
export function currentInstallWay(): InstallWay {
  if (installState.installed || onDemo()) return null;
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
