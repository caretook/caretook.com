import { describe, expect, it } from "vitest";
import { needsLandscapeHint } from "./landscapeHint";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const MAC_SAFARI = `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15`;
const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0";

describe("needsLandscapeHint", () => {
  it.each([
    ["Safari on an iPhone", `${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`, 5],
    ["Chrome on an iPhone", `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, 5],
    ["Firefox on an iPhone", `${IPHONE} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`, 5],
    ["Edge on an iPhone", `${IPHONE} EdgiOS/140.0 Mobile/15E148 Safari/605.1.15`, 5],
    ["an iPad that calls itself a Mac", MAC_SAFARI, 5],
    ["Safari on a Mac", MAC_SAFARI, 0],
  ])("is true in %s", (_browser, agent, touch) => {
    expect(needsLandscapeHint(agent, touch, "web")).toBe(true);
  });

  it.each([
    ["Chrome on a Mac", `${MAC} ${CHROME} Safari/537.36`, 0, "web"],
    ["Edge on a Mac", `${MAC} ${CHROME} Safari/537.36 Edg/140.0.0.0`, 0, "web"],
    [
      "Firefox on a Mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0",
      0,
      "web",
    ],
    [
      "Chrome on a touch-screen PC",
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`,
      10,
      "web",
    ],
    ["Chrome on Android", `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`, 5, "web"],
    ["the iPhone app", `${IPHONE} Mobile/15E148`, 5, "ios"],
  ])("is false in %s", (_browser, agent, touch, platform) => {
    expect(needsLandscapeHint(agent, touch, platform)).toBe(false);
  });
});
