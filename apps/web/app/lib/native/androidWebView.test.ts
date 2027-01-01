import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import config from "../../../capacitor.config";

// The page would else tell a phone whose web view is new enough to update it, or an old one to try again.
it("the page for a web view that is too old goes by the version the app asks for", () => {
  const page = readFileSync(new URL("../../../public/app-cannot-open.html", import.meta.url), "utf8");
  expect(Number(/LEAST = (\d+)/.exec(page)?.[1])).toBe(config.android?.minWebViewVersion);
});
