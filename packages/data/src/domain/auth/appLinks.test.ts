import { describe, expect, it } from "vitest";

import { isAppLinkPath, SIGN_IN_LINK_PATH, SIGN_IN_LINK_WEB_PATH, signInLinkPath } from "./appLinks";
import { PASSKEY_OFFER_PATH } from "./passkeyOffer";

const offered = (next: string) => `${PASSKEY_OFFER_PATH}?next=${encodeURIComponent(next)}`;

describe("signInLinkPath", () => {
  it.each(["/app", "/app/groups/x", "/invite/t", "/join?code=A"])(
    "gives a sign-in headed to %s the app's address, bare and through the passkey offer",
    (next) => {
      expect(signInLinkPath(next)).toBe(SIGN_IN_LINK_PATH);
      expect(signInLinkPath(offered(next))).toBe(SIGN_IN_LINK_PATH);
    },
  );

  it("takes an offer with nothing after it for the app's home", () => {
    expect(signInLinkPath(PASSKEY_OFFER_PATH)).toBe(SIGN_IN_LINK_PATH);
  });

  it.each(["/admin", "/connect?client_id=x", "/accounts/x/invites", "/app/../admin", "//evil.example/app"])(
    "keeps a sign-in headed to %s in the browser, bare and through the passkey offer",
    (next) => {
      expect(signInLinkPath(next)).toBe(SIGN_IN_LINK_WEB_PATH);
      expect(signInLinkPath(offered(next))).toBe(SIGN_IN_LINK_WEB_PATH);
    },
  );
});

it("the browser's address is not one the app opens", () => {
  expect(isAppLinkPath(SIGN_IN_LINK_PATH)).toBe(true);
  expect(isAppLinkPath(SIGN_IN_LINK_WEB_PATH)).toBe(false);
});
