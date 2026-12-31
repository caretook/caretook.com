import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { APP_LINK_PATHS } from "@caretook/data/domain";
import { accountUrls } from "../auth/accountUrls";
import { appLinkTarget } from "./appLinks";

const SITE = "https://caretook.com";

describe("appLinkTarget", () => {
  it("opens the app's screens, an invite and an access code in the app, keeping query and hash", () => {
    expect(appLinkTarget(new URL("https://caretook.com/app"), SITE)).toBe("/app");
    expect(appLinkTarget(new URL("https://caretook.com/app/groups/g-1/timeline?day=2#e-1"), SITE)).toBe(
      "/app/groups/g-1/timeline?day=2#e-1",
    );
    expect(appLinkTarget(new URL("https://staging.caretook.com/invite/t0ken"), SITE)).toBe("/invite/t0ken");
    expect(appLinkTarget(new URL("https://caretook.com/join?code=ABCD"), SITE)).toBe("/join?code=ABCD");
  });

  it("opens the emailed sign-in and reset links in the app, keeping their query", () => {
    const signIn = "/sign-in-link?token=fictional&next=%2Fapp%2Fgroups%2Fx";
    expect(appLinkTarget(new URL(signIn, SITE), SITE)).toBe(signIn);
    expect(appLinkTarget(new URL("/reset-password?token=fictional", SITE), SITE)).toBe(
      "/reset-password?token=fictional",
    );
  });

  it("turns down another site's emailed link without its token, and still opens its other links", () => {
    const other = "https://staging.caretook.com";
    expect(appLinkTarget(new URL("/sign-in-link?token=fictional&next=%2Fapp", other), SITE)).toBe(
      accountUrls.magicLinkError(),
    );
    expect(appLinkTarget(new URL("/reset-password?token=fictional", other), SITE)).toBe(
      accountUrls.resetPassword(),
    );
    expect(appLinkTarget(new URL("/invite/t0ken", other), SITE)).toBe("/invite/t0ken");
  });

  it("leaves every other link to the browser", () => {
    for (const url of [
      "https://caretook.com/",
      "https://caretook.com/apple",
      "https://caretook.com/application/x",
      "https://caretook.com/invite",
      "https://caretook.com/joined",
      "https://caretook.com/sign-in",
      "https://caretook.com/sign-in-link/web?token=x",
      "https://caretook.com/verify-email?token=x",
      "http://caretook.com/app",
      "com.caretook.app://native/return?code=x",
    ])
      expect(appLinkTarget(new URL(url), SITE), url).toBeNull();
  });
});

describe("the Android manifest's App Links filter", () => {
  it("names the same paths as the one list (by hand: XML can't import it)", () => {
    const manifest = readFileSync(
      new URL("../../../android/app/src/main/AndroidManifest.xml", import.meta.url),
      "utf8",
    );
    const named = [...manifest.matchAll(/android:(path|pathPrefix)="([^"]+)"/g)].map(([, kind, path]) =>
      kind === "pathPrefix" ? `${path}*` : path,
    );
    expect(named.sort()).toEqual([...APP_LINK_PATHS].sort());
  });
});
