import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { accountUrls } from "~/lib/auth/accountUrls";
import { NETWORK_ANSWER_MS } from "~/lib/auth/sessionRules";
import { tellSignedOut } from "~/lib/auth/signedOutTabs";
import * as offer from "./route";
import { getByCss } from "../../../../test/locators";
import { timerSoon } from "../../../../test/holdTimers";

// Where the app opens the passkey handback (lib/native): an Android phone's
// system browser, or an iPhone's sign-in window, which the person closes.
const phone = vi.hoisted(() => ({ opened: [] as string[], windowed: [] as string[], available: true }));
vi.mock("@capacitor/browser", () => ({
  Browser: { open: ({ url }: { url: string }) => Promise.resolve(void phone.opened.push(url)) },
}));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({
    available: () => Promise.resolve({ available: phone.available }),
    start: ({ url }: { url: string }) => {
      phone.windowed.push(url);
      return Promise.resolve({ cancelled: true });
    },
  }),
}));

// The page after a sign-in without a passkey (B-3117). An account with a
// passkey is asked to use it, whatever this browser remembers; one with none is
// offered to set one up on a device that can; everyone else goes straight on.
// The browser's WebAuthn calls are stubbed with answers the stubbed server
// takes: the ceremonies' checks are the server's.

const realFetch = window.fetch.bind(window);
const realCreate = navigator.credentials.create.bind(navigator.credentials);
const realGet = navigator.credentials.get.bind(navigator.credentials);
const realPlatform =
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.bind(PublicKeyCredential);
const realCredential = window.PublicKeyCredential;
type User = { id: string; email: string; emailVerified: boolean; twoFactorEnabled?: boolean };
const USER: User = { id: "u-offer", email: "robin@example.test", emailVerified: true };
const TO = "/landed/groups/g-1/timeline";

afterEach(() => {
  window.fetch = realFetch;
  window.PublicKeyCredential = realCredential;
  Object.defineProperty(navigator.credentials, "create", { value: realCreate, configurable: true });
  Object.defineProperty(navigator.credentials, "get", { value: realGet, configurable: true });
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = realPlatform;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Object.assign(phone, { opened: [], windowed: [], available: true });
  localStorage.clear();
  sessionStorage.clear();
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

/** Who the server's session is now: changed by a test to sign someone else in from "another tab". */
let sessionUser: User | null = null;

/**
 * The device and the server: who is signed in and how, how many passkeys the
 * account has (`null`: the list fails), whether a passkey alone signs it in
 * once it has one (`null`: the server doesn't say, `hangs`: nor ever answers), whether one can be made here,
 * and whether the person goes through with the browser's ceremony.
 */
const world = ({
  user = USER,
  byPasskey = false,
  passkeys = 0,
  passkeyOnly = false,
  platform = true,
  goesThrough = true,
}: {
  user?: User | null;
  byPasskey?: boolean;
  passkeys?: number | null;
  passkeyOnly?: boolean | null | "hangs";
  platform?: boolean;
  goesThrough?: boolean;
} = {}) => {
  const sent: string[] = [];
  sessionUser = user;
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(platform);
  const bytes = (text: string) => new TextEncoder().encode(text).buffer;
  const ceremony = (response: object) => ({
    configurable: true,
    value: () =>
      goesThrough
        ? Promise.resolve({
            id: "bmV3LWNyZWQ",
            rawId: bytes("new-cred"),
            type: "public-key",
            authenticatorAttachment: "platform",
            response: { clientDataJSON: bytes("{}"), ...response },
            getClientExtensionResults: () => ({}),
          })
        : Promise.reject(new DOMException("cancelled", "NotAllowedError")),
  });
  Object.defineProperty(
    navigator.credentials,
    "create",
    ceremony({ attestationObject: bytes("attestation") }),
  );
  Object.defineProperty(
    navigator.credentials,
    "get",
    ceremony({ authenticatorData: bytes("data"), signature: bytes("signature"), userHandle: bytes("user") }),
  );
  const answers: Record<string, () => Response | Promise<Response>> = {
    "get-session": () =>
      Response.json(
        sessionUser
          ? {
              session: { id: "s-1", userId: sessionUser.id, signedInWithPasskey: byPasskey },
              user: sessionUser,
            }
          : null,
      ),
    "passkey/list-user-passkeys": () =>
      passkeys === null
        ? Response.json({ message: "down" }, { status: 503 })
        : Response.json(
            Array.from({ length: passkeys }, (_, i) => ({
              id: `pk-${i}`,
              createdAt: "2026-03-14T10:00:00.000Z",
            })),
          ),
    "/rpc/me/signInRule": () =>
      passkeyOnly === "hangs"
        ? new Promise<Response>(() => {})
        : passkeyOnly === null
          ? Response.json({ message: "down" }, { status: 503 })
          : Response.json({ json: { passkeyOnly }, meta: [] }),
    "passkey/generate-register-options": () =>
      Response.json({
        challenge: "Y2hhbGxlbmdl",
        rp: { name: "Caretook", id: "localhost" },
        user: { id: "dXNlcg", name: USER.email, displayName: USER.email },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      }),
    "passkey/verify-registration": () => Response.json({ id: "pk-1" }),
    "passkey/generate-authenticate-options": () =>
      Response.json({ challenge: "Y2hhbGxlbmdl", rpId: "localhost", userVerification: "required" }),
    "passkey/verify-authentication": () => Response.json({ session: { id: "s-2" }, user: { id: USER.id } }),
  };
  window.fetch = (input, init) => {
    const path = new URL(new Request(input, init).url).pathname.replace("/api/auth/", "");
    const answer = answers[path];
    if (!answer) return realFetch(input, init);
    if (/^passkey\/(generate|verify)/.test(path)) sent.push(path.slice("passkey/".length));
    return Promise.resolve(answer());
  };
  return sent;
};

const offered = () => getByCss('[data-passkey-offer="setUp"]');
const ask = () => getByCss('[data-passkey-offer="ask"]');
const landed = () => getByCss("[data-landed]");
const useIt = () => userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
const notNow = () => page.getByRole("link", { name: "Not now" });

const goesOn = async (url = accountUrls.passkeyOffer(TO), to = TO) => {
  await open(url);
  await expect.element(landed()).toHaveTextContent(to);
  expect(getByCss("[data-passkey-offer]").elements()).toHaveLength(0);
};

describe("an account with a passkey", () => {
  test("is asked for it, whatever this browser's old mark says; the passkey signs in and goes on", async () => {
    localStorage.setItem(`caretook:passkeyHere:${USER.id}`, "1");
    // A device that can't make one can still use one (a phone's, by its camera).
    const sent = world({ passkeys: 1, platform: false });
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(ask()).toBeVisible();
    await useIt();
    await expect.element(landed()).toHaveTextContent(TO);
    expect(sent).toEqual(["generate-authenticate-options", "verify-authentication"]);
  });

  test("Not now goes on to where it was going", async () => {
    const sent = world({ passkeys: 2 });
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(notNow());
    await expect.element(landed()).toHaveTextContent(TO);
    expect(sent).toEqual([]);
  });

  // A late answer would sign them in again, after a sign-out too.
  test("Not now ends a passkey sign-in on its way", async () => {
    world({ passkeys: 1 });
    const answered = window.fetch.bind(window);
    let verify: Request | undefined;
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (!request.url.endsWith("/passkey/verify-authentication")) return answered(input, init);
      verify = request;
      return new Promise((_resolve, reject) =>
        request.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    };
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.poll(() => verify?.signal.aborted).toBe(false);
    await userEvent.click(notNow());
    await expect.poll(() => verify?.signal.aborted).toBe(true);
  });

  test("a sign-out in another tab ends one on its way, and somebody else's doesn't", async () => {
    world({ passkeys: 1 });
    const answered = window.fetch.bind(window);
    let verify: Request | undefined;
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (!request.url.endsWith("/passkey/verify-authentication")) return answered(input, init);
      verify = request;
      return new Promise((_resolve, reject) =>
        request.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    };
    await open(accountUrls.passkeyOffer(TO));
    await useIt();
    await expect.poll(() => verify?.signal.aborted).toBe(false);
    const heard: unknown[] = [];
    const listener = new BroadcastChannel("caretook:signed-out");
    listener.onmessage = ({ data }) => void heard.push(data);
    tellSignedOut("u-other");
    await expect.poll(() => heard.length).toBe(1);
    expect(verify?.signal.aborted).toBe(false);
    tellSignedOut(USER.id);
    await expect.poll(() => verify?.signal.aborted).toBe(true);
    listener.close();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(ask()).toBeVisible();
  });

  test.each([
    { heard: true, then: "goes to the server, which knows" },
    { heard: false, then: "is never sent, the server not reached yet" },
  ])("one picked during another tab's sign-out waits for its end, then $then", async ({ heard }) => {
    const sent = world({ passkeys: 1 });
    let signedOut = () => undefined as void;
    const signingOut = navigator.locks.request(
      "caretook:device",
      () => new Promise<void>((resolve) => (signedOut = resolve)),
    );
    await open(accountUrls.passkeyOffer(TO));
    await useIt();
    await expect
      .poll(async () => (await navigator.locks.query()).pending?.map(({ name }) => name))
      .toContain("caretook:device");
    expect(sent).toEqual(["generate-authenticate-options"]);
    if (!heard) localStorage.setItem("caretook:sign-out-pending", JSON.stringify({ user: USER.id }));
    signedOut();
    await signingOut;
    if (heard) return expect.poll(() => sent).toContain("verify-authentication");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(sent).toEqual(["generate-authenticate-options"]);
  });

  test("Not now goes to the app's home when that was the admin pages, which would ask again", async () => {
    world({ passkeys: 1 });
    for (const admin of ["/admin", "/admin/users?q=a"]) {
      const screen = await open(accountUrls.passkeyOffer(admin));
      await expect.element(notNow()).toHaveAttribute("href", "/app");
      // The passkey still goes on to them.
      await expect.element(getByCss('input[name="next"]')).toHaveAttribute("value", admin);
      await screen.unmount();
    }
    await open(accountUrls.passkeyOffer("/administrators"));
    await expect.element(notNow()).toHaveAttribute("href", "/administrators");
  });

  test("a cancel stays, saying so", async () => {
    const sent = world({ passkeys: 1, goesThrough: false });
    await open(accountUrls.passkeyOffer(TO));
    await useIt();
    await expect.element(page.getByRole("alert")).toMatchTextContent(/No passkey was used/);
    await expect.element(ask()).toBeVisible();
    expect(sent).toEqual(["generate-authenticate-options"]);
  });

  test("someone else signed in since: no passkey is asked for, and the page asks again for them", async () => {
    const sent = world({ passkeys: 1 });
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(ask()).toBeVisible();
    sessionUser = { id: "u-other", email: "sam@example.test", emailVerified: true };
    await useIt();
    await expect.poll(() => getByCss('input[name="userId"]').element().getAttribute("value")).toBe("u-other");
    expect(sent).toEqual([]);
  });

  test("goes straight on when this session is a passkey's already", async () => {
    world({ passkeys: 1, byPasskey: true });
    await goesOn();
  });

  test("goes straight on in a browser that can't use passkeys", async () => {
    world({ passkeys: 1 });
    // @ts-expect-error -- a browser without WebAuthn has no such name.
    delete window.PublicKeyCredential;
    await goesOn();
  });
});

describe("in the app", () => {
  const inTheApp = (platform: "ios" | "android") => {
    vi.stubEnv("BUILD_TARGET", "native");
    vi.stubEnv("VITE_API_ORIGIN", "https://caretook.example");
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
  };
  const started = () =>
    JSON.parse(sessionStorage.getItem("caretook:passkey-handback") ?? "{}") as { userId?: string };

  test("an Android phone's ask leaves for its browser, for this account alone, and stays as it is", async () => {
    inTheApp("android");
    const sent = world({ passkeys: 1 });
    await open(accountUrls.passkeyOffer(TO));
    await useIt();
    await expect.poll(() => phone.opened.length).toBe(1);
    expect(phone.opened[0]).toContain("https://caretook.example/native/passkey?challenge=");
    expect(started().userId).toBe(USER.id);
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    // The WebView asks for no passkey itself.
    expect(sent).toEqual([]);
  });

  test("an iPhone's opens Apple's window; closed, the page says no passkey was used", async () => {
    inTheApp("ios");
    world({ passkeys: 1 });
    await open(accountUrls.passkeyOffer(TO));
    await useIt();
    await expect.element(page.getByRole("alert")).toMatchTextContent(/No passkey was used/);
    expect(phone.windowed).toHaveLength(1);
  });

  test("an iPhone without that window goes straight on, and so does an account with no passkey", async () => {
    inTheApp("ios");
    phone.available = false;
    world({ passkeys: 1 });
    const screen = await open(accountUrls.passkeyOffer(TO));
    await expect.element(landed()).toHaveTextContent(TO);
    await screen.unmount();
    phone.available = true;
    world();
    await goesOn();
  });
});

describe("an account with no passkey", () => {
  const passwordStops = () => page.getByText(/your password alone stops signing you in/);

  test("is offered one, told what it does to the password; Not now goes on", async () => {
    world();
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(offered()).toBeVisible();
    await expect.element(passwordStops()).toBeVisible();
    await userEvent.click(notNow());
    await expect.element(landed()).toHaveTextContent(TO);
  });

  test("with two-factor on isn't told that: its password alone doesn't sign in now", async () => {
    world({ user: { ...USER, twoFactorEnabled: true } });
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(offered()).toBeVisible();
    expect(passwordStops().elements()).toHaveLength(0);
  });

  // Caretook staff: the server says whether it applies, two-factor or not.
  test.each([
    { passkeyOnly: true, twoFactorEnabled: false, said: true },
    { passkeyOnly: true, twoFactorEnabled: true, said: true },
    { passkeyOnly: null, twoFactorEnabled: false, said: false },
  ])(
    "passkey alone $passkeyOnly, two-factor $twoFactorEnabled: told only a passkey will do: $said",
    async ({ passkeyOnly, twoFactorEnabled, said }) => {
      world({ user: { ...USER, twoFactorEnabled }, passkeyOnly });
      await open(accountUrls.passkeyOffer(TO));
      await expect.element(offered()).toBeVisible();
      expect(page.getByText(/only a passkey signs you in/).elements()).toHaveLength(said ? 1 : 0);
      expect(passwordStops().elements()).toHaveLength(0);
    },
  );

  test("the server never saying what signs them in: the offer still shows, without its line", async () => {
    world({ passkeyOnly: "hangs" });
    timerSoon(NETWORK_ANSWER_MS);
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(offered()).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Not now" })).toBeVisible();
    expect(page.getByText(/only a passkey signs you in/).elements()).toHaveLength(0);
    expect(passwordStops().elements()).toHaveLength(0);
  });

  test("Set up passkey adds one and goes on", async () => {
    const sent = world();
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(sent).toEqual(["generate-register-options", "verify-registration"]);
  });

  // Codex, B-3117: the passkey goes on the session's account, so it must be the one the page showed.
  test("someone else signed in since: no passkey is made, and the page asks again for them", async () => {
    const sent = world();
    await open(accountUrls.passkeyOffer(TO));
    await expect.element(offered()).toBeVisible();
    sessionUser = { id: "u-other", email: "sam@example.test", emailVerified: true };
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.poll(() => getByCss('input[name="userId"]').element().getAttribute("value")).toBe("u-other");
    expect(sent).toEqual([]);
  });

  test("a cancel stays, saying so", async () => {
    world({ goesThrough: false });
    await open(accountUrls.passkeyOffer(TO));
    await userEvent.click(page.getByRole("button", { name: "Set up passkey" }));
    await expect.element(page.getByText(/No passkey was set up/)).toBeVisible();
    await expect.element(offered()).toBeVisible();
  });

  test("goes straight on when this device can't make one", async () => {
    world({ platform: false });
    await goesOn();
  });

  // The demo's returning visitors: asked if they have one, never offered one.
  test("goes straight on with ask=1, which an account with one is still asked under", async () => {
    world();
    const screen = await open("/passkey-offer?ask=1");
    await expect.element(landed()).toHaveTextContent("/app");
    await screen.unmount();
    world({ passkeys: 1 });
    await open("/passkey-offer?ask=1");
    await expect.element(ask()).toBeVisible();
  });
});

test("goes straight on when nobody is signed in, and when the passkeys can't be read", async () => {
  world({ user: null, passkeys: 1 });
  const screen = await open(accountUrls.passkeyOffer(TO));
  await expect.element(landed()).toHaveTextContent(TO);
  await screen.unmount();
  world({ passkeys: null });
  await goesOn();
});

test("an off-site next falls back to /app", async () => {
  world({ platform: false });
  await goesOn("/passkey-offer?next=https%3A%2F%2Fevil.example%2F", "/app");
});
