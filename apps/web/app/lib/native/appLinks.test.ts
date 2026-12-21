import { describe, expect, it } from "vitest";

import { appLinkTarget } from "./appLinks";

describe("appLinkTarget", () => {
  it("opens the app's screens, an invite and an access code in the app, keeping query and hash", () => {
    expect(appLinkTarget(new URL("https://caretook.com/app"))).toBe("/app");
    expect(appLinkTarget(new URL("https://caretook.com/app/groups/g-1/timeline?day=2#e-1"))).toBe(
      "/app/groups/g-1/timeline?day=2#e-1",
    );
    expect(appLinkTarget(new URL("https://staging.caretook.com/invite/t0ken"))).toBe("/invite/t0ken");
    expect(appLinkTarget(new URL("https://caretook.com/join?code=ABCD"))).toBe("/join?code=ABCD");
  });

  it("leaves every other link to the browser", () => {
    for (const url of [
      "https://caretook.com/",
      "https://caretook.com/apple",
      "https://caretook.com/application/x",
      "https://caretook.com/invite",
      "https://caretook.com/joined",
      "https://caretook.com/sign-in",
      "http://caretook.com/app",
      "com.caretook.app://native/return?code=x",
    ])
      expect(appLinkTarget(new URL(url)), url).toBeNull();
  });
});
