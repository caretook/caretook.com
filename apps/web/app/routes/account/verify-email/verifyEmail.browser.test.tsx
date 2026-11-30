import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, Outlet, useLocation } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { cachedSessionUser, cacheSessionUser } from "~/lib/auth/session";
import * as signIn from "../../sign-in";
import * as verifyEmail from "./route";
import { TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";

// B-314: offline, Better Auth's fetch rejects with a TypeError. Checking the
// link and sending a new one say they couldn't reach Caretook in place,
// never the error page, and an unchecked link isn't called expired.

const realFetch = window.fetch.bind(window);

afterEach(() => {
  window.fetch = realFetch;
  localStorage.clear();
});

const offline = () => {
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (!pathname.startsWith("/api/auth/")) return realFetch(input, init);
    return Promise.reject(new TypeError("Failed to fetch"));
  };
};

/** The screen, with the address it was reached at. */
function At() {
  const { pathname, search } = useLocation();
  return (
    <div data-at={pathname + search}>
      <Outlet />
    </div>
  );
}

const open = (url: string) => {
  const Stub = createRoutesStub([
    {
      Component: At,
      children: [
        {
          path: "/verify-email",
          loader: verifyEmail.clientLoader as never,
          action: verifyEmail.clientAction as never,
          Component: verifyEmail.default as never,
        },
        // The real sign-in page, for its own loader's checks.
        { path: "/sign-in", loader: signIn.clientLoader as never, Component: signIn.default as never },
        { path: "/app", Component: () => <p>The app</p> },
      ],
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

const saysOffline = async () => {
  await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
  expect(document.body.textContent).not.toContain("Unexpected Application Error");
};

describe("offline", () => {
  test("opening the emailed link says so, not that it expired", async () => {
    offline();
    await open("/verify-email?token=fictional-token");
    await saysOffline();
    expect(document.body.textContent).not.toContain(authMessages.verifyExpired);
    await expect.element(page.getByRole("button", { name: "Send a new link" })).toBeEnabled();
  });

  test("sending a new link says so and keeps the form", async () => {
    offline();
    await open("/verify-email?email=pat%40example.test");
    await userEvent.click(page.getByRole("button", { name: "Send a new link" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Send a new link" })).toBeEnabled();
  });
});

/** Answers `/verify-email` and `/get-session`, recording the tokens sent. */
const server = (verify: () => Response, sessionUser: { id: string } | null = null) => {
  const tokens: (string | null)[] = [];
  window.fetch = (input, init) => {
    const { pathname, searchParams } = new URL(new Request(input, init).url);
    if (pathname === "/api/auth/verify-email") {
      tokens.push(searchParams.get("token"));
      return Promise.resolve(verify());
    }
    if (pathname === "/api/auth/get-session") {
      return Promise.resolve(
        Response.json(sessionUser && { session: { id: "session-fictional" }, user: sessionUser }),
      );
    }
    return realFetch(input, init);
  };
  return tokens;
};

const expired = () => Response.json({ code: "TOKEN_EXPIRED", message: "expired" }, { status: 401 });
const status = () => page.getByRole("status");
const sendAgain = () => page.getByRole("button", { name: "Send a new link" });
const settingsLink = () => page.getByRole("link", { name: "Account settings" });

describe("an email change's links", () => {
  const NEW_EMAIL = "alex.new@example.com";
  const OTHER = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a99", name: "Sam", email: "sam@example.com" };
  const confirmed = () =>
    Response.json({ status: true, user: { ...TEST_USER, email: NEW_EMAIL, emailVerified: true } });
  const approve = "/verify-email?token=fictional-token&change=approve";
  const confirm = "/verify-email?token=fictional-token&change=confirm";

  test("an approval says to open the link at the new address, and changes nothing here", async () => {
    cacheSessionUser({ ...TEST_USER });
    const tokens = server(() => Response.json({ status: true }));
    await open(approve);
    await expect.element(status()).toHaveTextContent(authMessages.emailChangeApproved);
    expect(tokens).toEqual(["fictional-token"]);
    expect(cachedSessionUser()?.email).toBe(TEST_USER.email);
    expect(sendAgain().query()).toBeNull();
  });

  test("a confirm says the email changed and updates the cached user", async () => {
    cacheSessionUser({ ...TEST_USER });
    server(confirmed, TEST_USER);
    await open(confirm);
    await expect.element(status()).toHaveTextContent(authMessages.emailChanged(NEW_EMAIL));
    expect(cachedSessionUser()).toEqual({ ...TEST_USER, email: NEW_EMAIL });
    await expect
      .element(page.getByRole("link", { name: "Continue to Caretook" }))
      .toHaveAttribute("href", appUrls.home());
  });

  test("a confirm leaves another account's cached user alone and offers sign-in", async () => {
    cacheSessionUser(OTHER);
    server(confirmed);
    await open(confirm);
    await expect.element(status()).toHaveTextContent(authMessages.emailChanged(NEW_EMAIL));
    expect(cachedSessionUser()).toEqual(OTHER);
    await expect
      .element(page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }))
      .toHaveAttribute("href", accountUrls.signIn());
    expect(page.getByRole("link", { name: "Continue to Caretook" }).query()).toBeNull();
  });

  test("a confirm whose answer names no account claims no change", async () => {
    server(() => Response.json({ status: true, user: null }));
    await open(confirm);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.emailChangeExpired);
  });

  test.each([approve, confirm])("expired, %s links back to account settings", async (url) => {
    server(expired);
    await open(url);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.emailChangeExpired);
    await expect.element(settingsLink()).toHaveAttribute("href", appUrls.settings("account"));
    expect(sendAgain().query()).toBeNull();
  });

  test("offline, it isn't called expired and offers no new link", async () => {
    offline();
    await open(confirm);
    await saysOffline();
    await expect.element(settingsLink()).toBeVisible();
    expect(sendAgain().query()).toBeNull();
  });
});

describe("a plain verification", () => {
  const url = "/verify-email?token=fictional-token&next=%2Finvite%2Ffictional";
  const continues = () =>
    expect
      .element(page.getByRole("link", { name: "Continue to Caretook" }))
      .toHaveAttribute("href", "/invite/fictional");

  test("confirms the address and goes on to its target", async () => {
    server(() => Response.json({ status: true, user: null }));
    await open(url);
    await expect.element(page.getByRole("heading", { level: 1, name: "Email confirmed" })).toBeVisible();
    await continues();
  });

  describe("with two-factor on", () => {
    const needsCode = () => Response.json({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
    const codeStep = async (next?: string) => {
      await expect.element(getByCss("[data-two-factor-step]")).toBeVisible();
      await expect.element(getByCss("[data-at]")).toHaveAttribute("data-at", accountUrls.twoFactor(next));
      expect(page.getByRole("link", { name: "Continue to Caretook" }).query()).toBeNull();
    };

    test("goes on to the code step, keeping its target", async () => {
      const tokens = server(needsCode);
      await open(url);
      await codeStep("/invite/fictional");
      expect(tokens).toEqual(["fictional-token"]);
    });

    test.each(["", "&next=%2F%2Fevil.example"])("with next %j, the code step has no target", async (next) => {
      server(needsCode);
      await open(`/verify-email?token=fictional-token${next}`);
      await codeStep();
      expect(accountUrls.twoFactor()).not.toContain("redirectTo");
    });

    test("a device with a stale cached user reaches the code step", async () => {
      cacheSessionUser({ ...TEST_USER });
      server(needsCode);
      await open(url);
      await codeStep("/invite/fictional");
    });

    // The server keeps the session the request came with, so it asks for no code.
    test("already signed in, still reads as verified", async () => {
      cacheSessionUser({ ...TEST_USER });
      server(() => Response.json({ status: true, user: null }), TEST_USER);
      await open(url);
      await expect.element(page.getByRole("heading", { level: 1, name: "Email confirmed" })).toBeVisible();
      await continues();
    });
  });

  test("expired, offers a new link", async () => {
    server(expired);
    await open("/verify-email?token=fictional-token");
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.verifyExpired);
    await expect.element(sendAgain()).toBeEnabled();
    expect(settingsLink().query()).toBeNull();
  });

  test("an unknown change is a plain verification", async () => {
    server(expired);
    await open("/verify-email?token=fictional-token&change=other");
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.verifyExpired);
  });
});
