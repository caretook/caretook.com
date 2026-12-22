import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub } from "react-router";
import * as handback from "./route";
import { getByCss } from "../../../../test/locators";

// The passkey handback page (web only): a passkey sign-in, then a code for
// the app's challenge, sent back to our app alone. The browser's
// WebAuthn call and the auth server are stubbed.

const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const realFetch = window.fetch.bind(window);
const realGet = navigator.credentials.get.bind(navigator.credentials);
const bytes = (text: string) => new TextEncoder().encode(text).buffer;

afterEach(() => {
  window.fetch = realFetch;
  Object.defineProperty(navigator.credentials, "get", { value: realGet, configurable: true });
});

/** The device answers the passkey ceremony with `picked`; the server records what it's asked. */
const setUp = (picked: () => Promise<unknown>) => {
  Object.defineProperty(navigator.credentials, "get", { configurable: true, value: picked });
  const minted: unknown[] = [];
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (pathname === "/api/auth/passkey/generate-authenticate-options")
      return Response.json({ challenge: "Y2hhbGxlbmdl", rpId: "localhost", userVerification: "required" });
    if (pathname === "/api/auth/passkey/verify-authentication")
      return Response.json({ session: { id: "s-1" }, user: { id: "u-1" } });
    if (pathname === "/api/auth/native-handback/mint") {
      minted.push(await request.json());
      return Response.json({ code: "fictional-code" });
    }
    return realFetch(input, init);
  };
  return minted;
};

const assertion = () => ({
  id: "Y3JlZGVudGlhbA",
  rawId: bytes("credential"),
  type: "public-key",
  authenticatorAttachment: "platform",
  response: {
    clientDataJSON: bytes("{}"),
    authenticatorData: bytes("data"),
    signature: bytes("signature"),
    userHandle: bytes("user"),
  },
  getClientExtensionResults: () => ({}),
});

const open = (url: string) => {
  const Stub = createRoutesStub([
    {
      path: "/native/passkey",
      loader: handback.clientLoader as never,
      action: handback.clientAction as never,
      Component: handback.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

describe("the passkey handback page", () => {
  test("signs in, mints a code for the app's challenge and offers the way back to the app", async () => {
    const minted = setUp(() => Promise.resolve(assertion()));
    await open(`/native/passkey?challenge=${CHALLENGE}`);
    await userEvent.click(getByCss("[data-native-passkey] button[type=submit]"));
    await expect
      .element(getByCss("[data-handback-return]"))
      // This page's own origin is a dev server's: http, where the scheme is the only way back.
      .toHaveAttribute("href", "com.caretook.app://native/return?code=fictional-code");
    expect(minted).toEqual([{ challenge: CHALLENGE }]);
  });

  test("on an Android phone the way back is an intent link naming our package", async () => {
    const agent = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile");
    setUp(() => Promise.resolve(assertion()));
    await open(`/native/passkey?challenge=${CHALLENGE}`);
    await userEvent.click(getByCss("[data-native-passkey] button[type=submit]"));
    await expect
      .element(getByCss("[data-handback-return]"))
      .toHaveAttribute("href", expect.stringMatching(/^intent:.*;package=com\.caretook\.app;end$/));
    agent.mockRestore();
  });

  test("mints nothing when the passkey isn't given, and says why", async () => {
    const minted = setUp(() => Promise.reject(new DOMException("cancelled", "NotAllowedError")));
    await open(`/native/passkey?challenge=${CHALLENGE}`);
    await userEvent.click(getByCss("[data-native-passkey] button[type=submit]"));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(minted).toEqual([]);
    await expect.element(getByCss("[data-handback-return]")).not.toBeInTheDocument();
  });

  test("offers no sign-in without the app's challenge", async () => {
    setUp(() => Promise.resolve(assertion()));
    await open("/native/passkey?challenge=short");
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(getByCss("[data-native-passkey]")).not.toBeInTheDocument();
  });
});
