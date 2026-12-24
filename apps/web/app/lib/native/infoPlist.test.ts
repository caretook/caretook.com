import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("the iPhone app says why it uses the camera: iOS ends an app that opens it from a file field without that", () => {
  const plist = readFileSync(new URL("../../../ios/App/App/Info.plist", import.meta.url), "utf8");
  expect(plist).toMatch(/<key>NSCameraUsageDescription<\/key>\s*<string>[^<]+<\/string>/);
  // Two uses, one question: a second entry would win or lose silently.
  expect(plist.match(/<key>NSCameraUsageDescription</g)).toHaveLength(1);
});
