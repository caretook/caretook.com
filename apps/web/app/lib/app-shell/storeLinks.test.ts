import { expect, it } from "vitest";

import { appOffer, appStoreUrl, PLAY_URL, storeFor, storeUrl } from "./storeLinks";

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

it("has no App Store address without the app's id there, and Play's always", () => {
  expect(appStoreUrl(null)).toBeNull();
  expect(storeUrl("ios", null)).toBeNull();
  expect(storeUrl("ios", "0000000000")).toBe("https://apps.apple.com/app/id0000000000");
  expect(storeUrl("android", null)).toBe(PLAY_URL);
  expect(new URL(PLAY_URL).searchParams.get("id")).toBe("com.caretook.app");
});

it("offers a phone its own store, a computer each store with the app, and an iPhone nothing without an id", () => {
  const apple = { store: "ios", url: "https://apps.apple.com/app/id0000000000" };
  const play = { store: "android", url: PLAY_URL };
  expect(appOffer("android", null)).toEqual({ device: "phone", link: play });
  expect(appOffer("ios", "0000000000")).toEqual({ device: "phone", link: apple });
  expect(appOffer("ios", null)).toBeNull();
  expect(appOffer(null, "0000000000")).toEqual({ device: "computer", links: [apple, play] });
  expect(appOffer(null, null)).toEqual({ device: "computer", links: [play] });
});
