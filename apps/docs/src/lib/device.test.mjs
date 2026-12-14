import { describe, expect, it } from "vitest";
import { readDevice } from "./device.mjs";

const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const IPHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT}`;
const MAC_SAFARI = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/18.0 Safari/605.1.15`;
const BLINK = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)";
const ANDROID_CHROME = `${BLINK} Chrome/140.0.0.0 Mobile Safari/537.36`;
const WEB_VIEW = `${BLINK.replace("K)", "K; wv)")} Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36`;

const iphone = { device: "iphone", inApp: false, otherBrowser: false };
const android = { device: "android", inApp: false, otherBrowser: false };

describe("readDevice", () => {
  it.each([
    ["Safari on an iPhone", `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`, 5, iphone],
    ["an iPad that calls itself a Mac", MAC_SAFARI, 5, iphone],
    ["a Mac", MAC_SAFARI, 0, { device: null, inApp: false, otherBrowser: false }],
    ["Chrome on Android", ANDROID_CHROME, 5, android],
    [
      "another maker's Android browser",
      `${BLINK} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
      5,
      android,
    ],
    [
      "Chrome on an iPhone, which is not in an app",
      `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`,
      5,
      { ...iphone, otherBrowser: true },
    ],
    [
      "an app's browser on an iPhone",
      `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`,
      5,
      { device: "iphone", inApp: true, otherBrowser: true },
    ],
    ["an app's browser on Android", `${ANDROID_CHROME} Instagram 300.0.0.0`, 5, { ...android, inApp: true }],
    ["an Android web view", WEB_VIEW, 5, { ...android, inApp: true }],
  ])("reads %s", (_, userAgent, touchPoints, expected) => {
    expect(readDevice({ userAgent, touchPoints })).toEqual(expected);
  });
});
