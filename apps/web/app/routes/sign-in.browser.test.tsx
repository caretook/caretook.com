import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { BACKUP_CODE_ASK, TWO_FACTOR_ASK } from "./account/TwoFactorStep";
import * as appLayout from "./app/layout/route";
import * as signIn from "./sign-in";
import { getByCss } from "../../test/locators";
import { labelled } from "../../test/required";

// B-130: a session check the server rate-limits twice, on a device with
// nobody cached (just signed out, say), goes to sign-in with a message,
// never a silent bounce. The server is a stubbed fetch: get-session always
// answers 429 (no wait before the retry).

const realFetch = window.fetch.bind(window);

afterEach(() => {
  window.fetch = realFetch;
});

const sessionAnswers = (answer: () => Response) => {
  const asked: string[] = [];
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (pathname !== "/api/auth/get-session") return realFetch(input, init);
    asked.push(pathname);
    return Promise.resolve(answer());
  };
  return asked;
};

const tooMany = () =>
  new Response(JSON.stringify({ message: "Too many requests. Please try again later." }), {
    status: 429,
    headers: { "Content-Type": "application/json", "X-Retry-After": "0" },
  });

/** Where a finished sign-in lands, showing its path. */
function Landed() {
  return <p data-landed="">{useLocation().pathname}</p>;
}

/** The sign-in trouble page's link: in a new tab, since the page stays where it is. */
const expectHelpLink = async () => {
  const help = getByCss("a[data-sign-in-help]");
  await expect.element(help).toHaveAttribute("href", `${HELP_SITE}${HELP_PAGES.signIn}`);
  await expect.element(help).toHaveAttribute("target", "_blank");
};

const open = async (url: string) => {
  const Stub = createRoutesStub([
    {
      id: "app",
      path: "/app",
      middleware: appLayout.clientMiddleware as never,
      Component: () => <p>The app</p>,
    },
    { path: "/landed/*", Component: Landed },
    {
      path: "/sign-in",
      loader: signIn.clientLoader as never,
      action: signIn.clientAction as never,
      Component: signIn.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

describe("a rate-limited session check", () => {
  test("with nobody cached, sign-in says to try again in a moment", async () => {
    localStorage.clear();
    const asked = sessionAnswers(tooMany);
    await open("/app");
    await expect.element(page.getByRole("status")).toHaveTextContent(authMessages.sessionRateLimited);
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    // /app asked twice (a retry after the first 429), then sign-in once.
    expect(asked).toHaveLength(3);
  });
});

describe("the ways to sign in", () => {
  // One plain sign-in page checks the message-free page, the tabs, the Email form's bare look, the kept
  // destination across ways and the Forgot password link.
  test("a plain sign-in page shows no rate-limit message, has Password and Email tabs, keeps where to go across them, and links to Forgot password? and the sign-in help", async () => {
    sessionAnswers(() => Response.json(null));
    const to = "/app/groups/g-1/planner";
    await open(`/sign-in?redirectTo=${encodeURIComponent(to)}`);
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(page.getByRole("status").elements()).toHaveLength(0);
    await expect
      .element(page.getByRole("link", { name: "Forgot password?" }))
      .toHaveAttribute("href", "/reset-password");
    const nav = page.getByRole("navigation", { name: "Ways to sign in" });
    await expect.element(nav.getByRole("link", { name: "Password" })).toHaveAttribute("aria-current", "page");
    await expect
      .element(nav.getByRole("link", { name: "Email", exact: true }))
      .not.toHaveAttribute("aria-current");
    await userEvent.click(nav.getByRole("link", { name: "Email", exact: true }));
    await expect.element(page.getByRole("button", { name: "Send email" })).toBeVisible();
    await expect
      .element(nav.getByRole("link", { name: "Email", exact: true }))
      .toHaveAttribute("aria-current", "page");
    await expectHelpLink();
    const form = page.getByRole("button", { name: "Send email" }).element().closest("form")!;
    expect(form.querySelector("p")).toBeNull();
    const kept = () => document.querySelector<HTMLInputElement>('input[name="redirectTo"]')?.value;
    expect(kept()).toBe(to);
    await userEvent.click(nav.getByRole("link", { name: "Password" }));
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(kept()).toBe(to);
    await expect.element(nav.getByRole("link", { name: "Password" })).toHaveAttribute("aria-current", "page");
  });

  // The server's 401 for a wrong password (sign-in.mjs's old second test).
  test("a wrong password says so, re-enables the button and stays on sign-in", async () => {
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(null));
      if (pathname === "/api/auth/sign-in/email")
        return Promise.resolve(
          Response.json(
            { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
            { status: 401 },
          ),
        );
      return realFetch(input, init);
    };
    const { container } = await open("/sign-in");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.fill(page.getByLabelText(labelled("Password")), "not-the-password-1234");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.wrongPassword);
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(container.textContent).not.toContain("The app");
  });
});

describe("someone sent by their assistant", () => {
  const line = () => document.querySelector("[data-invite-only] a");

  test("is offered the waitlist on both ways in, and nobody else is", async () => {
    sessionAnswers(() => Response.json(null));
    const connect = encodeURIComponent("/connect?client_id=x");
    for (const url of [`/sign-in?redirectTo=${connect}`, `/sign-in?with=email&redirectTo=${connect}`]) {
      const screen = await open(url);
      await expect.element(getByCss("[data-invite-only] a")).toHaveAttribute("href", "/#waitlist");
      await screen.unmount();
    }
    for (const url of ["/sign-in?redirectTo=%2Fapp", "/sign-in"]) {
      const screen = await open(url);
      await expect.element(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      expect(line()).toBeNull();
      await screen.unmount();
    }
  });
});

// B-314: offline, Better Auth's fetch rejects with a TypeError. Each request
// says it couldn't reach Caretook in place, never the error page.
describe("offline", () => {
  /** Rejects every auth request but those `answers` names. */
  const offline = (answers: Record<string, () => Response> = {}) => {
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (!pathname.startsWith("/api/auth/")) return realFetch(input, init);
      const answer = answers[pathname];
      return answer ? Promise.resolve(answer()) : Promise.reject(new TypeError("Failed to fetch"));
    };
  };

  const saysOffline = async () => {
    await expect.element(page.getByText(authMessages.offline)).toBeVisible();
    expect(document.body.textContent).not.toContain("Unexpected Application Error");
  };

  test("a password sign-in says so and keeps the form", async () => {
    offline();
    await open("/sign-in");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  test("sending a sign-in email says so and keeps the form", async () => {
    offline();
    await open("/sign-in?with=email");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Send email" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Send email" })).toBeEnabled();
  });

  test("a code sign-in says so and keeps the code form", async () => {
    offline({ "/api/auth/sign-in/magic-link": () => Response.json({ status: true }) });
    await open("/sign-in?with=email");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Send email" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "123456");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await saysOffline();
    await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
  });
});

// The second step, for an account with two-factor on: the server answers a
// password or email-code sign-in with `twoFactorRedirect` and no session, and
// finishes it on `/two-factor/verify-totp` or `/verify-backup-code`. Stubbed
// here; the server's own behaviour is Better Auth's and the auth package's.
describe("two-factor sign-in", () => {
  const TO = "/landed/groups/g-1/planner";
  const RIGHT_CODE = "135790";
  const BACKUP = "fictl-backp";
  const challenge = () => Response.json({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
  const signedIn = () =>
    Response.json({ token: "token-fictional", user: { id: "u-1", email: "robin@example.com" } });
  const refused = (code: string, status = 401) => Response.json({ code, message: code }, { status });

  /** The auth server: `twoFactor` decides whether sign-in asks for the second step. */
  const server = ({ twoFactor = true, verify }: { twoFactor?: boolean; verify?: () => Response } = {}) => {
    const sent: { path: string; body: unknown }[] = [];
    const answers: Record<string, (body: { code?: string }) => Response> = {
      "/api/auth/get-session": () => Response.json(null),
      "/api/auth/sign-in/email": () => (twoFactor ? challenge() : signedIn()),
      "/api/auth/sign-in/magic-link": () => Response.json({ status: true }),
      "/api/auth/sign-in/email-otp": () => (twoFactor ? challenge() : signedIn()),
      "/api/auth/two-factor/verify-totp": (body) =>
        verify?.() ?? (body.code === RIGHT_CODE ? signedIn() : refused("INVALID_CODE")),
      "/api/auth/two-factor/verify-backup-code": (body) =>
        verify?.() ?? (body.code === BACKUP ? signedIn() : refused("INVALID_BACKUP_CODE")),
    };
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      const answer = answers[pathname];
      if (!answer) return realFetch(input, init);
      const body = (request.method === "POST" ? await request.json() : {}) as { code?: string };
      // The session checks after each action aren't what the page sent.
      if (pathname !== "/api/auth/get-session") sent.push({ path: pathname, body });
      return answer(body);
    };
    return { paths: () => sent.map((s) => s.path), sent };
  };

  const signInWithPassword = async () => {
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.com");
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
  };
  const codeBox = () => page.getByRole("textbox", { name: "Authenticator code" });
  const landed = () => getByCss("[data-landed]");

  test("a password sign-in that asks for it shows the code step; the right code lands on redirectTo", async () => {
    const auth = server();
    await open(accountUrls.signIn("password", TO));
    await signInWithPassword();
    await expect.element(page.getByText(TWO_FACTOR_ASK)).toBeVisible();
    await expect.element(codeBox()).toHaveFocus();
    expect(document.body.textContent).not.toContain("Ways to sign in");
    await userEvent.fill(codeBox(), "135 790");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.sent.at(-1)).toEqual({
      path: "/api/auth/two-factor/verify-totp",
      body: { code: RIGHT_CODE },
    });
  });

  test("the email code's answer does the same", async () => {
    const auth = server();
    await open(accountUrls.signIn("email", TO));
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.com");
    await userEvent.click(page.getByRole("button", { name: "Send email" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "246802");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(codeBox()).toBeVisible();
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.paths()).toContain("/api/auth/sign-in/email-otp");
  });

  test("an emailed link's ?step=two-factor&redirectTo=… opens on the step, with the sign-in help, and lands there", async () => {
    server();
    await open(accountUrls.twoFactor(TO));
    await expect.element(codeBox()).toBeVisible();
    await expectHelpLink();
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
  });

  test("a wrong code says so and stays on the step", async () => {
    server();
    await open(accountUrls.twoFactor(TO));
    await userEvent.fill(codeBox(), "000000");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorWrongCode);
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(landed().elements()).toHaveLength(0);
  });

  test("Use a backup code sends verifyBackupCode; a wrong one says so, the right one lands", async () => {
    const auth = server();
    await open(accountUrls.twoFactor(TO));
    await userEvent.click(page.getByRole("button", { name: "Use a backup code" }));
    await expect.element(page.getByText(BACKUP_CODE_ASK)).toBeVisible();
    const box = page.getByRole("textbox", { name: "Backup code" });
    await userEvent.fill(box, "wrong-codes");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.backupCodeWrong);
    expect(auth.sent.at(-1)).toEqual({
      path: "/api/auth/two-factor/verify-backup-code",
      body: { code: "wrong-codes" },
    });
    await userEvent.fill(box, ` ${BACKUP} `);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.sent.at(-1)?.body).toEqual({ code: BACKUP });
    expect(auth.paths()).not.toContain("/api/auth/two-factor/verify-totp");
  });

  test("an expired step goes back to sign in, saying so, and keeps redirectTo", async () => {
    server({ verify: () => refused("INVALID_TWO_FACTOR_COOKIE") });
    await open(accountUrls.twoFactor(TO));
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorExpired);
    await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
    const kept = () => document.querySelector<HTMLInputElement>('input[name="redirectTo"]')?.value;
    expect(kept()).toBe(TO);
  });

  test("a step whose tries ran out goes back to sign in, saying so", async () => {
    server({ verify: () => refused("TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", 400) });
    await open(accountUrls.twoFactor(TO));
    await userEvent.click(page.getByRole("button", { name: "Use a backup code" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Backup code" }), BACKUP);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorTooManyTries);
    await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
  });

  // Better Auth locks the second step after 10 wrong codes in a row, and
  // answers even the right code with this 429 until the lock ends.
  test("a locked second step says to wait 15 minutes, by either way, and stays on the step", async () => {
    server({ verify: () => refused("ACCOUNT_TEMPORARILY_LOCKED", 429) });
    await open(accountUrls.twoFactor(TO));
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorLocked);
    await expect.element(codeBox()).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Use a backup code" }));
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await userEvent.fill(page.getByRole("textbox", { name: "Backup code" }), BACKUP);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorLocked);
    expect(landed().elements()).toHaveLength(0);
  });

  test("a plain rate limit on the second step keeps its own message", async () => {
    server({ verify: () => refused("TOO_MANY_REQUESTS", 429) });
    await open(accountUrls.twoFactor(TO));
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.tooManyTries);
  });

  test("without two-factor, a password sign-in lands as before", async () => {
    const auth = server({ twoFactor: false });
    await open(accountUrls.signIn("password", TO));
    await signInWithPassword();
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.paths().some((path) => path.startsWith("/api/auth/two-factor/"))).toBe(false);
  });

  test("without two-factor, a code sign-in lands as before", async () => {
    const auth = server({ twoFactor: false });
    await open(accountUrls.signIn("email", TO));
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.com");
    await userEvent.click(page.getByRole("button", { name: "Send email" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "246802");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.paths().some((path) => path.startsWith("/api/auth/two-factor/"))).toBe(false);
  });
});
