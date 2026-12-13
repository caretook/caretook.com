import { describe, expect, test } from "vitest";
import { appUrls } from "./appUrls";
import { inSetupFlow } from "./setupFlow";

const G = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FLOW = { setupFlow: true };

describe("inSetupFlow", () => {
  test.each([appUrls.setup(G, "profile"), appUrls.welcome(G), appUrls.setupInstall(G)])(
    "is true on %s",
    (pathname) => {
      expect(inSetupFlow({ pathname, state: undefined }, G)).toBe(true);
    },
  );

  test.each([appUrls.profileAllergies(G), appUrls.newCondition(G), appUrls.editCondition(G, "c1")])(
    "is true on %s with the state, false without it",
    (pathname) => {
      expect(inSetupFlow({ pathname, state: FLOW }, G)).toBe(true);
      expect(inSetupFlow({ pathname, state: { profileSheet: true } }, G)).toBe(false);
      expect(inSetupFlow({ pathname, state: null }, G)).toBe(false);
    },
  );

  test("is true on the Members page with the state, false without it or on another settings page", () => {
    const members = appUrls.groupSettings(G, "members");
    expect(inSetupFlow({ pathname: members, state: FLOW }, G)).toBe(true);
    expect(inSetupFlow({ pathname: members, state: undefined }, G)).toBe(false);
    expect(inSetupFlow({ pathname: members, state: FLOW }, OTHER)).toBe(false);
    expect(inSetupFlow({ pathname: appUrls.groupSettings(G, "details"), state: FLOW }, G)).toBe(false);
  });

  test("is false on the timeline and the profile itself, and in another group", () => {
    expect(inSetupFlow({ pathname: appUrls.timeline(G), state: FLOW }, G)).toBe(false);
    expect(inSetupFlow({ pathname: appUrls.profile(G), state: FLOW }, G)).toBe(false);
    expect(inSetupFlow({ pathname: appUrls.setup(G, "profile"), state: undefined }, OTHER)).toBe(false);
    expect(inSetupFlow({ pathname: appUrls.profileAllergies(G), state: FLOW }, OTHER)).toBe(false);
  });

  test("is false with no group", () => {
    expect(inSetupFlow({ pathname: appUrls.setup(G, "profile"), state: FLOW }, undefined)).toBe(false);
  });
});
