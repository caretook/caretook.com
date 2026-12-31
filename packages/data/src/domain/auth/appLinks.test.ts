import { describe, expect, it } from "vitest";

import {
  AGREE_PATH,
  isAppLinkPath,
  SIGN_IN_LINK_PATH,
  SIGN_IN_LINK_WEB_PATH,
  signInLinkPath,
} from "./appLinks";
import { PASSKEY_OFFER_PATH } from "./passkeyOffer";

const offered = (next: string) => `${PASSKEY_OFFER_PATH}?next=${encodeURIComponent(next)}`;
const agreeing = (next: string) => `${AGREE_PATH}?redirectTo=${encodeURIComponent(next)}`;

describe("signInLinkPath", () => {
  it.each(["/app", "/app/groups/x", "/invite/t", "/join?code=A"])(
    "gives a sign-in headed to %s the app's address, bare and through the passkey offer",
    (next) => {
      expect(signInLinkPath(next)).toBe(SIGN_IN_LINK_PATH);
      expect(signInLinkPath(offered(next))).toBe(SIGN_IN_LINK_PATH);
    },
  );

  it("takes an offer, or the terms, with nothing after it for the app's home", () => {
    expect(signInLinkPath(PASSKEY_OFFER_PATH)).toBe(SIGN_IN_LINK_PATH);
    expect(signInLinkPath(AGREE_PATH)).toBe(SIGN_IN_LINK_PATH);
  });

  it.each(["", "//evil.example", "//[", "/\\["])(
    "takes the address %j for the app's home, as the pages do, bare and after the offer or the terms",
    (next) => {
      for (const to of [next, offered(next), agreeing(next)])
        expect(signInLinkPath(to)).toBe(SIGN_IN_LINK_PATH);
    },
  );

  it("tells a sign-in headed to the terms by the page after them, bare and through the passkey offer", () => {
    for (const wrap of [agreeing, (next: string) => offered(agreeing(next))]) {
      expect(signInLinkPath(wrap("/app/groups/x"))).toBe(SIGN_IN_LINK_PATH);
      expect(signInLinkPath(wrap("/connect?client_id=x"))).toBe(SIGN_IN_LINK_WEB_PATH);
    }
  });

  it.each(["/admin", "/connect?client_id=x", "/accounts/x/invites", "/app/../admin"])(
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
