import { expect, it } from "vitest";

import { PLAY_URL } from "~/lib/app-shell/storeLinks";
import { getTarget, loader } from "./get";

const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

it("sends an Android phone to Play, and a computer or no user agent to the site's home", () => {
  expect(getTarget(ANDROID)).toBe(PLAY_URL);
  expect(getTarget(MAC)).toBe("/");
  expect(getTarget(null)).toBe("/");
});

it("sends an iPhone to a store's page or the site's home, never to Play", () => {
  expect(getTarget(IPHONE)).toMatch(/^(\/|https:\/\/apps\.apple\.com\/app\/id\d+)$/);
});

it("redirects without letting the answer be cached", () => {
  const response = loader({
    request: new Request("https://caretook.test/get", { headers: { "user-agent": ANDROID } }),
  });
  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe(PLAY_URL);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});
