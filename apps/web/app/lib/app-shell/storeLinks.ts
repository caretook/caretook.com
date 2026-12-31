// Where the app is in the stores, and which store a device wants. Pure: the
// setup pages that offer the app read it in the browser, and `/get` on the server.
import { APP_BUNDLE_ID } from "@caretook/data/push";

import { canDictate, type DictationNav } from "../assistant/canDictate";

export type Store = "ios" | "android";

/**
 * The app's id in the App Store (the digits of its address there), or null
 * while it has none: nothing then offers the App Store.
 */
export const APPLE_APP_ID: string | null = null;

/**
 * Whether Google Play has the app's page yet. Until it is listed the address
 * answers 404, so nothing offers it.
 */
export const PLAY_LISTED: boolean = false;

/**
 * What the stores have of the app: its App Store id, or null, and whether
 * Google Play lists it. With `frontPages` a store without our page counts as
 * having it, at its own front page.
 */
export type Listed = { appleId: string | null; play: boolean; frontPages?: boolean };

/**
 * What they have, as a build for `appEnv` says it: on staging's site both
 * stores count as listed, so what offers the app can be seen there before the
 * app is out. Everywhere else (production, the demo, dev, check builds, the
 * phone apps) only what is true.
 */
export const listedIn = (appEnv: string | undefined, target: string | undefined): Listed => ({
  appleId: APPLE_APP_ID,
  play: PLAY_LISTED,
  frontPages: appEnv?.trim() === "staging" && target !== "native",
});

/** What they have now, in this build. */
export const LISTED: Listed = listedIn(import.meta.env.APP_ENV, import.meta.env.BUILD_TARGET);

/** The app's page in Google Play, once it is listed. */
export const PLAY_URL = `https://play.google.com/store/apps/details?id=${APP_BUNDLE_ID}`;

/** The app's page in the App Store, or null without an id. */
export const appStoreUrl = (appleId: string | null = APPLE_APP_ID): string | null =>
  appleId ? `https://apps.apple.com/app/id${appleId}` : null;

/** The stores' own front pages, which staging leads to until the app has pages there. */
const FRONT_PAGES: Record<Store, string> = {
  ios: "https://apps.apple.com/",
  android: "https://play.google.com/store",
};

/** A store's address for the app; null for a store that hasn't listed it. */
export const storeUrl = (store: Store, listed: Listed = LISTED): string | null => {
  const page = store === "ios" ? appStoreUrl(listed.appleId) : listed.play ? PLAY_URL : null;
  return page ?? (listed.frontPages ? FRONT_PAGES[store] : null);
};

/** The address that sends a phone to its own store (web only): what a computer's code holds. */
export const GET_PATH = "/get";

/** An iPhone's or iPad's user agent, of a device that passes the mobile rule: a Mac that does is an iPad in desktop mode. */
export const isIosAgent = (userAgent: string): boolean => /iPhone|iPad|iPod|Macintosh/i.test(userAgent);

/**
 * The store a device wants: an iPhone's or iPad's (in desktop mode too), an
 * Android phone's, or null for a computer. `coarsePointer` is whether touch is
 * its main input; the server, which can't ask, passes true and so takes a
 * phone's user agent at its word and an iPad in desktop mode for a Mac.
 */
export const storeFor = (nav: DictationNav, coarsePointer: boolean): Store | null => {
  if (!canDictate(nav, coarsePointer)) return null;
  return isIosAgent(nav.userAgent) ? "ios" : "android";
};

/** A store and the app's page in it. */
export type StoreLink = { store: Store; url: string };

/**
 * What a device on the web is offered: a phone its own store, a computer every
 * store that has the app (beside a code for `GET_PATH`). Null for a phone
 * whose store has no page of ours, and for a computer while no store has one:
 * nothing is offered that would lead nowhere.
 */
export type AppOffer = { device: "phone"; link: StoreLink } | { device: "computer"; links: StoreLink[] };

export const appOffer = (store: Store | null, listed: Listed = LISTED): AppOffer | null => {
  const linkTo = (to: Store): StoreLink[] => {
    const url = storeUrl(to, listed);
    return url ? [{ store: to, url }] : [];
  };
  if (!store) {
    const links = [...linkTo("ios"), ...linkTo("android")];
    return links.length ? { device: "computer", links } : null;
  }
  const [link] = linkTo(store);
  return link ? { device: "phone", link } : null;
};
