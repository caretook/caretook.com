import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { accountUrls } from "~/lib/auth/accountUrls";
import * as offer from "./route";
import { getByCss } from "../../../../test/locators";

// The passkey offer after a sign-in without one (B-3117): shown to someone
// signed in on a device that can make a passkey and holds none of theirs;
// straight on otherwise. Set up passkey adds one (the browser's WebAuthn call
// stubbed with an answer the stubbed server takes), marks the device and goes
// on; a cancel stays; Not now goes on. The ceremony's checks are the server's.

const realFetch = window.fetch.bind(window);
const realCreate = navigator.credentials.create.bind(navigator.credentials);
const realPlatform =
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.bind(PublicKeyCredential);
const USER = { id: "u-offer", email: "robin@example.test", emailVerified: true };
const MARK = `caretook:passkeyHere:${USER.id}`;
const TO = "/landed/groups/g-1/timeline";

afterEach(() => {
  window.fetch = realFetch;
  Object.defineProperty(navigator.credentials, "create", { value: realCreate, configurable: true });
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = realPlatform;
  localStorage.removeItem(MARK);
});

function Landed() {
  const { pathname, search } = useLocation();
  return <p data-landed="">{pathname + search}</p>;
}

const open = (url: string) => {
  const Stub = createRoutesStub([
    { path: "/landed/*", Component: Landed },
    { path: "/app", Component: Landed },
    {
      path: "/passkey-offer",
      loader: offer.clientLoader as never,
      action: offer.clientAction as never,
      Component: offer.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

/** The device and the server: who is signed in, whether a passkey can be made here, and what adding one answers. */
/** Who the server's session is now: changed by a test to sign someone else in from "another tab". */
let sessionUser: typeof USER | null = null;

const world = ({ signedIn = true, platform = true, made = true } = {}) => {
  const sent: string[] = [];
  sessionUser = signedIn ? USER : null;
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(platform);
  const bytes = (text: string) => new TextEncoder().encode(text).buffer;
  Object.defineProperty(navigator.credentials, "create", {
    configurable: true,
    value: () =>
      made
        ? Promise.resolve({
            id: "bmV3LWNyZWQ",
            rawId: bytes("new-cred"),
            type: "public-key",
            authenticatorAttachment: "platform",
            response: { clientDataJSON: bytes("{}"), attestationObject: bytes("attestation") },
            getClientExtensionResults: () => ({}),
          })
        : Promise.reject(new DOMException("cancelled", "NotAllowedError")),
  });
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (pathname === "/api/auth/get-session")
      return Promise.resolve(
        Response.json(
          sessionUser ? { session: { id: "s-1", userId: sessionUser.id }, user: sessionUser } : null,
        ),
      );
    if (pathname === "/api/auth/passkey/generate-register-options") {
      sent.push("options");
      return Promise.resolve(
        Response.json({
          challenge: "Y2hhbGxlbmdl",
          rp: { name: "Caretook", id: "localhost" },
          user: { id: "dXNlcg", name: USER.email, displayName: USER.email },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        }),
      );
    }
    if (pathname === "/api/auth/passkey/verify-registration") {
      sent.push("verify");
      return Promise.resolve(Response.json({ id: "pk-1" }));
    }
    return realFetch(input, init);
  };
  return sent;
};

const shown = () => getByCss("[data-passkey-offer]");
const landed = () => getByCss("[data-landed]");

describe("the passkey offer", () => {
  test("shows for someone signed in with no passkey on this device; Not now goes on", async () => {
    world();
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(shown()).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: "Not now" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  test("Set up passkey adds one, marks this device and goes on", async () => {
    const sent = world();
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(sent).toEqual(["options", "verify"]);
    expect(localStorage.getItem(MARK)).toBe("1");
  });

  // Codex, B-3117: the passkey goes on the session's account, so it must be the one the page showed.
  test("someone else signed in since: no passkey is made, and the page asks again for them", async () => {
    const sent = world();
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(shown()).toBeVisible();
    sessionUser = { id: "u-other", email: "sam@example.test", emailVerified: true };
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.poll(() => getByCss('input[name="userId"]').element().getAttribute("value")).toBe("u-other");
    expect(sent).toEqual([]);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  test("a cancel stays, saying so", async () => {
    world({ made: false });
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.element(page.getByText(/No passkey was set up/)).toBeVisible();
    await expect.element(shown()).toBeVisible();
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  const goesOn = async () => {
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(shown().elements()).toHaveLength(0);
  };

  test("goes straight on when this device holds the account's passkey", async () => {
    world();
    localStorage.setItem(MARK, "1");
    await goesOn();
  });

  test("goes straight on when this device can't make one", async () => {
    world({ platform: false });
    await goesOn();
  });

  test("goes straight on when nobody is signed in", async () => {
    world({ signedIn: false });
    await goesOn();
  });

  test("an off-site next falls back to /app", async () => {
    world({ platform: false });
    await open("/passkey-offer?next=https%3A%2F%2Fevil.example%2F");
    await expect.element(landed()).toHaveTextContent("/app");
  });
});
