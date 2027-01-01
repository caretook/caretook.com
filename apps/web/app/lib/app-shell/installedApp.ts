import { APP_BUNDLE_ID } from "@caretook/data/push";
import { useSyncExternalStore } from "react";
import { currentAppOffer } from "./appOffer";

// Whether this phone has our app already, so that what offers the app opens it instead of its store. Only a
// browser on Android that can say so (Chrome's `getInstalledRelatedApps`) is asked, and only where Google Play's
// link would be offered. It answers by the site's manifest (`related_applications`) and the app's own word that it
// belongs to this site (`asset_statements`, the Android app's strings.xml). An iPhone has no such question.

type RelatedApp = { platform: string; id?: string };
type AskingNavigator = { getInstalledRelatedApps?: () => Promise<RelatedApp[]> };

let asked: Promise<boolean> | undefined;
let installed = false;
const listeners = new Set<() => void>();

/** Whether the phone has the app, asked once a page load. Anything but a clear yes is a no. */
function appInstalled(): Promise<boolean> {
  asked ??= (async () => {
    const offer = currentAppOffer();
    const nav = navigator as AskingNavigator;
    if (offer?.device !== "phone" || offer.link.store !== "android" || !nav.getInstalledRelatedApps)
      return false;
    try {
      const apps = await nav.getInstalledRelatedApps();
      installed = apps.some(({ platform, id }) => platform === "play" && id === APP_BUNDLE_ID);
    } catch (error) {
      console.warn("The browser couldn't say whether the app is installed", error);
    }
    if (installed) listeners.forEach((listener) => listener());
    return installed;
  })();
  return asked;
}

/** How long a page is held for the answer before it offers the store. */
const ANSWER_WAIT_MS = 300;

/** The answer, or no where it is slow: for a page whose button mustn't change under a thumb. */
export function appInstalledSoon(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ANSWER_WAIT_MS);
  });
  return Promise.race([appInstalled(), late]).finally(() => clearTimeout(timer));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  void appInstalled();
  return () => void listeners.delete(listener);
};

/** The answer for a component, live: no until the browser has said yes, and on the server. */
export const useAppInstalled = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => installed,
    () => false,
  );

/**
 * The address that opens `path` (one of `APP_LINK_PATHS`) in the installed Android app: this site's own page,
 * handed to our app by name. Where the app is gone by then, Chrome goes to its page in Google Play.
 */
export function openInAppUrl(path: string): string {
  const offer = currentAppOffer();
  const parts = ["scheme=https", `package=${APP_BUNDLE_ID}`];
  if (offer?.device === "phone") parts.push(`S.browser_fallback_url=${encodeURIComponent(offer.link.url)}`);
  return `intent://${window.location.host}${path}#Intent;${parts.join(";")};end`;
}

/** Tests and pictures only: the browser is asked afresh. */
export function resetAppInstalled(): void {
  asked = undefined;
  installed = false;
}
