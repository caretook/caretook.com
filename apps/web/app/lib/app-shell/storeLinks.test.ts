import { expect, it } from "vitest";

import { appOffer, appStoreUrl, listedIn, PLAY_URL, storeFor, storeUrl } from "./storeLinks";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

it.each([
  ["an iPhone", { userAgent: IPHONE, maxTouchPoints: 5 }, true, "ios"],
  ["an iPad in desktop mode", { userAgent: MAC, maxTouchPoints: 5 }, true, "ios"],
  ["an Android phone", { userAgent: ANDROID, maxTouchPoints: 5 }, true, "android"],
  ["a Mac", { userAgent: MAC, maxTouchPoints: 0 }, false, null],
  ["a touch Windows laptop", { userAgent: WINDOWS, maxTouchPoints: 10 }, true, null],
  ["a phone's user agent on a computer (a browser's device mode)", { userAgent: IPHONE }, false, null],
  ["a Mac's user agent alone, as the server sees an iPad in desktop mode", { userAgent: MAC }, true, null],
] as const)("picks the store for %s", (_, nav, coarsePointer, store) => {
  expect(storeFor(nav, coarsePointer)).toBe(store);
});

it("has a store's address only once the store has the app", () => {
  expect(appStoreUrl(null)).toBeNull();
  expect(storeUrl("ios", { appleId: null, play: true })).toBeNull();
  expect(storeUrl("ios", { appleId: "0000000000", play: false })).toBe(
    "https://apps.apple.com/app/id0000000000",
  );
  expect(storeUrl("android", { appleId: null, play: true })).toBe(PLAY_URL);
  expect(storeUrl("android", { appleId: "0000000000", play: false })).toBeNull();
  expect(new URL(PLAY_URL).searchParams.get("id")).toBe("com.caretook.app");
});

it("offers a phone its own store, a computer each store with the app, and either nothing where no store has it", () => {
  const apple = { store: "ios", url: "https://apps.apple.com/app/id0000000000" };
  const play = { store: "android", url: PLAY_URL };
  const both = { appleId: "0000000000", play: true };
  const onlyPlay = { appleId: null, play: true };
  const onlyApple = { appleId: "0000000000", play: false };
  expect(appOffer("android", onlyPlay)).toEqual({ device: "phone", link: play });
  expect(appOffer("android", onlyApple)).toBeNull();
  expect(appOffer("ios", onlyApple)).toEqual({ device: "phone", link: apple });
  expect(appOffer("ios", onlyPlay)).toBeNull();
  expect(appOffer(null, both)).toEqual({ device: "computer", links: [apple, play] });
  expect(appOffer(null, onlyPlay)).toEqual({ device: "computer", links: [play] });
  expect(appOffer(null, onlyApple)).toEqual({ device: "computer", links: [apple] });
  expect(appOffer(null, { appleId: null, play: false })).toBeNull();
});

const FRONT = { ios: "https://apps.apple.com/", android: "https://play.google.com/store" };

it("on staging's site, offers both stores at their front pages, and our own page once there is one", () => {
  const listed = listedIn("staging", "web");
  expect(appOffer("ios", listed)).toEqual({ device: "phone", link: { store: "ios", url: FRONT.ios } });
  expect(appOffer("android", listed)).toEqual({
    device: "phone",
    link: { store: "android", url: FRONT.android },
  });
  expect(appOffer(null, listed)).toMatchObject({ links: [{ url: FRONT.ios }, { url: FRONT.android }] });
  expect(storeUrl("ios", { ...listed, appleId: "0000000000" })).toBe(
    "https://apps.apple.com/app/id0000000000",
  );
  expect(storeUrl("android", { ...listed, play: true })).toBe(PLAY_URL);
});

it.each([
  ["production", "production", "web"],
  ["the demo", "demo", "web"],
  ["dev and a check build", undefined, "web"],
  ["staging's phone apps", "staging", "native"],
  ["production's phone apps", "production", "native"],
])("in %s, leads to no store's front page", (_, appEnv, target) => {
  const listed = listedIn(appEnv, target);
  expect(listed.frontPages).toBe(false);
  for (const store of ["ios", "android"] as const) {
    expect(storeUrl(store, { ...listed, appleId: null, play: false })).toBeNull();
    expect(storeUrl(store, listed)).not.toBe(FRONT[store]);
  }
});
