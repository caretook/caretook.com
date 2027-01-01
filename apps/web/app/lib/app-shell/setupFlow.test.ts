import { describe, expect, test } from "vitest";
import { appUrls } from "./appUrls";
import { inSetupFlow } from "./setupFlow";

const G = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("inSetupFlow", () => {
  test.each([appUrls.setup(G, "medications"), appUrls.setupApp(G), appUrls.setupAppReady(G)])(
    "is true on %s",
    (pathname) => {
      expect(inSetupFlow({ pathname }, G)).toBe(true);
    },
  );

  test("is false on the timeline, the profile's sheets and the Members page, and in another group", () => {
    for (const pathname of [
      appUrls.timeline(G),
      appUrls.profile(G),
      appUrls.newCondition(G),
      appUrls.groupSettings(G, "members"),
    ])
      expect(inSetupFlow({ pathname }, G), pathname).toBe(false);
    expect(inSetupFlow({ pathname: appUrls.setup(G, "medications") }, OTHER)).toBe(false);
  });

  test("is false with no group", () => {
    expect(inSetupFlow({ pathname: appUrls.setup(G, "medications") }, undefined)).toBe(false);
  });
});
