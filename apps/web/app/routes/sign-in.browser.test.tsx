import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { tellSignedOut } from "~/lib/auth/signedOutTabs";
import { SIGN_IN_ANSWER_MS } from "~/lib/auth/signInLimit";
import { applyLanguage } from "~/lib/i18n/language";
import { BACKUP_CODE_ASK, TWO_FACTOR_ASK } from "./account/TwoFactorStep";
import * as appLayout from "./app/layout/route";
import * as offer from "./account/passkey-offer/route";
import * as signIn from "./sign-in";
import { getByCss } from "../../test/locators";
import { HANDBACK_REFUSED } from "~/lib/native/passkeyHandback";

// Where the app opens the passkey handback (lib/native): an Android phone's
// system browser, or an iPhone's sign-in window, which the person closes.
const systemBrowser = vi.hoisted(() => ({
  opened: [] as string[],
  windowed: [] as string[],
  available: true,
}));
vi.mock("@capacitor/browser", () => ({
  Browser: { open: ({ url }: { url: string }) => Promise.resolve(void systemBrowser.opened.push(url)) },
}));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({
    available: () => Promise.resolve({ available: systemBrowser.available }),
    start: ({ url }: { url: string }) => {
      systemBrowser.windowed.push(url);
      return Promise.resolve({ cancelled: true });
    },
  }),
}));
import { rgba } from "@caretook/ui/test";
import { labelled } from "../../test/required";

// B-130: a session check the server rate-limits twice, on a device with
// nobody cached (just signed out, say), goes to sign-in with a message,
// never a silent bounce. The server is a stubbed fetch: get-session always
// answers 429 (no wait before the retry).

const realFetch = window.fetch.bind(window);

afterEach(async () => {
  window.fetch = realFetch;
  await applyLanguage("en");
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

/** Step one: the address, then Continue to the password. */
const toPassword = async (email = "robin@example.test") => {
  await userEvent.fill(page.getByRole("textbox", { name: "Email" }), email);
  await userEvent.click(page.getByRole("button", { name: "Continue" }));
  await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
};

/** The sign-in trouble page's link: in a new tab, since the page stays where it is. */
const expectHelpLink = async () => {
  const help = getByCss("a[data-sign-in-help]");
  await expect.element(help).toHaveAttribute("href", `${HELP_SITE}${HELP_PAGES.signIn}`);
  await expect.element(help).toHaveAttribute("target", "_blank");
};

/** Another way to sign in: a button with an edge of its own, as wide as the primary above it. */
const expectOutlined = async (name: string, primary: string) => {
  const other = page.getByRole("button", { name });
  await expect.element(other).toBeVisible();
  const style = getComputedStyle(other.element());
  expect(style.borderTopStyle).toBe("solid");
  expect(rgba(style.borderTopColor)[3]).toBeGreaterThan(0);
  const main = page.getByRole("button", { name: primary, exact: true }).element();
  expect(other.element().getBoundingClientRect().width).toBe(main.getBoundingClientRect().width);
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
      path: "/passkey-offer",
      loader: offer.clientLoader as never,
      action: offer.clientAction as never,
      Component: offer.default as never,
    },
    {
      path: "/sign-in",
      loader: signIn.clientLoader as never,
      action: signIn.clientAction as never,
      Component: signIn.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

test("a session check that never answers holds the page a few seconds, no more", async () => {
  window.fetch = (input, init) =>
    new URL(new Request(input, init).url).pathname === "/api/auth/get-session"
      ? new Promise<Response>(() => {})
      : realFetch(input, init);
  await open("/sign-in");
  await expect.element(page.getByRole("textbox", { name: "Email" })).toBeVisible();
});

describe("a rate-limited session check", () => {
  test("with nobody cached, sign-in says to try again in a moment", async () => {
    localStorage.clear();
    const asked = sessionAnswers(tooMany);
    await open("/app");
    await expect.element(page.getByRole("status")).toHaveTextContent(authMessages.sessionRateLimited);
    await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
    // /app asked twice (a retry after the first 429), then sign-in once.
    expect(asked).toHaveLength(3);
  });
});

describe("the ways to sign in", () => {
  // Email first: step one asks the server nothing, so every address gets the same step two.
  test("step one is the email box, a passkey button and the sign-in help; Continue shows the password with the link under it, the same for any address, keeping where to go", async () => {
    const asked: string[] = [];
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(null));
      if (pathname.startsWith("/api/auth/")) asked.push(pathname);
      return realFetch(input, init);
    };
    const to = "/app/groups/g-1/planner";
    await open(`/sign-in?redirectTo=${encodeURIComponent(to)}`);
    await expectOutlined("Sign in with a passkey", "Continue");
    await expect
      .element(page.getByRole("textbox", { name: "Email" }))
      .toHaveAttribute("autocomplete", "username webauthn");
    expect(page.getByRole("status").elements()).toHaveLength(0);
    await expectHelpLink();
    expect(page.getByLabelText(labelled("Password")).elements()).toHaveLength(0);
    for (const email of ["robin@example.test", "nobody-here@example.test"]) {
      const before = asked.filter((p) => p !== "/api/auth/passkey/generate-authenticate-options").length;
      await toPassword(email);
      expect(asked.filter((p) => p !== "/api/auth/passkey/generate-authenticate-options").length).toBe(
        before,
      );
      await expect.element(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      await expectOutlined("Email me a sign-in link", "Sign in");
      await expect
        .element(page.getByRole("link", { name: "Forgot password?" }))
        .toHaveAttribute("href", "/reset-password");
      const kept = [...document.querySelectorAll<HTMLInputElement>('input[name="redirectTo"]')].map(
        (i) => i.value,
      );
      expect(new Set(kept)).toEqual(new Set([to]));
      await userEvent.click(page.getByRole("link", { name: "Use another email" }));
      await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
    }
  });

  test("on a phone the other-email link has its own line under the address, and a long address wraps inside the page, in Spanish too", async () => {
    await page.viewport(390, 844);
    await open("/sign-in");
    for (const email of ["robin@example.test", `${"robin.long.address".repeat(3)}@example.test`]) {
      await toPassword(email);
      for (const language of ["en", "es"] as const) {
        await applyLanguage(language);
        const link = page.getByRole("link", {
          name: language === "en" ? "Use another email" : "Usar otro correo",
        });
        await expect.element(link).toBeVisible();
        const address = link.element().previousElementSibling!;
        expect(address.textContent).toContain(email);
        expect(link.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
          address.getBoundingClientRect().bottom,
        );
        const title = page.getByRole("heading", { level: 1 }).element().getBoundingClientRect().left;
        expect(address.getBoundingClientRect().left).toBe(title);
        expect(link.element().getBoundingClientRect().left).toBe(title);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      }
      await applyLanguage("en");
      await userEvent.click(page.getByRole("link", { name: "Use another email" }));
    }
  });

  test("Email me a sign-in link under the password sends the link and code to that address", async () => {
    const sent: unknown[] = [];
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === "/api/auth/get-session") return Response.json(null);
      if (pathname === "/api/auth/sign-in/magic-link") {
        sent.push(await request.json());
        return Response.json({ status: true });
      }
      return realFetch(input, init);
    };
    await open("/sign-in");
    await toPassword("robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
    expect(sent).toMatchObject([{ email: "robin@example.test" }]);
    await expectOutlined("Send a new link and code", "Sign in");
  });

  // The code's screen is no dead end: the app has no Back button. Neither way out asks the server.
  test("the emailed code's screen leads to another email and to the address's password, keeping where to go, on a phone in both languages", async () => {
    await page.viewport(390, 844);
    const asked: string[] = [];
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(null));
      if (pathname === "/api/auth/sign-in/magic-link" || pathname === "/api/auth/sign-in/email") {
        asked.push(pathname);
        return Promise.resolve(Response.json({ status: true }));
      }
      return realFetch(input, init);
    };
    const to = "/app/groups/g-1/planner";
    const long = `${"robin.long.address".repeat(3)}@example.test`;
    for (const way of ["", "with=email&"]) {
      const screen = await open(`/sign-in?${way}redirectTo=${encodeURIComponent(to)}`);
      const toCode = async () => {
        if (!way) await toPassword(long);
        else await userEvent.fill(page.getByRole("textbox", { name: "Email" }), long);
        await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
        await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
      };
      await toCode();
      for (const [language, other, password] of [
        ["es", "Usar otro correo", "Usar tu contraseña"],
        ["en", "Use another email", "Use your password instead"],
      ] as const) {
        await applyLanguage(language);
        await expect.element(page.getByRole("link", { name: other })).toBeVisible();
        await expect.element(page.getByRole("button", { name: password })).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      }
      await userEvent.click(page.getByRole("link", { name: "Use another email" }));
      await expect.element(page.getByRole("textbox", { name: "Email" })).toBeVisible();
      await toCode();
      const sent = asked.length;
      await userEvent.click(page.getByRole("button", { name: "Use your password instead" }));
      await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
      await expect.element(page.getByText(long, { exact: false })).toBeVisible();
      expect(asked).toHaveLength(sent);
      const kept = [...document.querySelectorAll<HTMLInputElement>('input[name="redirectTo"]')];
      expect(new Set(kept.map((i) => i.value))).toEqual(new Set([to]));
      await screen.unmount();
    }
  });

  // An expired link's return opens on the email way: the password is one press away there too.
  test("the email way's first step leads to the password for the address typed", async () => {
    sessionAnswers(() => Response.json(null));
    await open(accountUrls.magicLinkError());
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Use your password instead" }));
    await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
    await expect.element(page.getByText("robin@example.test", { exact: false })).toBeVisible();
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
    await toPassword();
    await userEvent.fill(page.getByLabelText(labelled("Password")), "not-the-password-1234");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.wrongPassword);
    await expect.element(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
    expect(container.textContent).not.toContain("The app");
    // The buttons it points at are in view, on the smallest phone too.
    await page.viewport(320, 640);
    for (const [language, ...names] of [
      ["en", "Email me a sign-in link", "Sign in with a passkey"],
      ["es", "Envíame un enlace para iniciar sesión", "Iniciar sesión con una llave de acceso"],
    ] as const) {
      await applyLanguage(language);
      await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.wrongPassword);
      await expect.element(page.getByText(authMessages.wrongPasswordHint)).toBeVisible();
      for (const name of names) {
        const button = page.getByRole("button", { name });
        await expect.element(button).toBeVisible();
        const { top, bottom } = button.element().getBoundingClientRect();
        expect(top).toBeGreaterThanOrEqual(0);
        expect(bottom).toBeLessThanOrEqual(window.innerHeight);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    }
  });
});

// One solid button on a screen: the form's own.
test("the header's Ask to join is outlined over the form, in either language (B-4806)", async () => {
  sessionAnswers(() => Response.json(null));
  await open("/sign-in");
  const fill = (el: Element) => getComputedStyle(el).backgroundColor;
  for (const [language, go] of [
    ["en", "Continue"],
    ["es", "Continuar"],
  ] as const) {
    await applyLanguage(language);
    const button = page.getByRole("button", { name: go, exact: true });
    await expect.element(button).toBeVisible();
    const join = getByCss('[data-site-header] a[href$="#waitlist"]');
    await expect.element(join).toBeVisible();
    expect(fill(join.element())).not.toBe(fill(button.element()));
  }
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
      await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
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
    await toPassword();
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
  });

  test("sending a sign-in email says so and keeps the form", async () => {
    offline();
    await open("/sign-in?with=email");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Email me a sign-in link" })).toBeEnabled();
  });

  test("a code sign-in says so and keeps the code form", async () => {
    offline({ "/api/auth/sign-in/magic-link": () => Response.json({ status: true }) });
    await open("/sign-in?with=email");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "123456");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await saysOffline();
    await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
  });

  /** A server that takes the connection and never answers, the sign-in's limit come at once. */
  const silent = (answers: Record<string, () => Response> = {}) => {
    offline(answers);
    const answering = window.fetch.bind(window);
    const signals: (AbortSignal | null | undefined)[] = [];
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (!/^\/api\/auth\/(sign-in|two-factor)\//.test(pathname) || answers[pathname])
        return answering(input, init);
      signals.push(init?.signal);
      return new Promise(() => {});
    };
    const wait = window.setTimeout.bind(window);
    const timers = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        wait(run, ms === SIGN_IN_ANSWER_MS ? 50 : ms, ...rest)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    return signals;
  };

  test("a server that never answers a password or an emailed link is said too, the button free again", async () => {
    const signals = silent();
    await open("/sign-in");
    await toPassword();
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await expect.poll(() => signals.length).toBe(2);
    await expect.element(page.getByRole("button", { name: "Email me a sign-in link" })).toBeEnabled();
    await saysOffline();
    // Called off, so a late answer signs nobody in here.
    await expect.poll(() => signals.map((signal) => signal?.aborted)).toEqual([true, true]);
  });

  test("a server that never answers the emailed code is said too", async () => {
    silent({ "/api/auth/sign-in/magic-link": () => Response.json({ status: true }) });
    await open("/sign-in?with=email");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "123456");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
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
    await toPassword("robin@example.com");
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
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
    await expectOutlined("Use a backup code", "Sign in");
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
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "246802");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(codeBox()).toBeVisible();
    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.paths()).toContain("/api/auth/sign-in/email-otp");
  });

  test("an emailed link's ?step=two-factor&redirectTo=… opens on the step, with the sign-in help; a wrong code says so and stays on the step, and the right one lands there", async () => {
    server();
    await open(accountUrls.twoFactor(TO));
    await expect.element(codeBox()).toBeVisible();
    await expectHelpLink();
    // A wrong code says so and stays on the step.
    await userEvent.fill(codeBox(), "000000");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorWrongCode);
    await expect.element(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(landed().elements()).toHaveLength(0);

    await userEvent.fill(codeBox(), RIGHT_CODE);
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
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
    await expect.element(page.getByRole("textbox", { name: "Email" })).toBeVisible();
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
    await expect.element(page.getByRole("textbox", { name: "Email" })).toBeVisible();
  });

  // Better Auth locks the second step after 10 wrong codes in a row, and
  // answers even the right code with this 429 until the lock ends.
  test("a locked second step says to wait 15 minutes, by either way, and stays on the step; a plain rate limit on it keeps its own message", async () => {
    let limit = "ACCOUNT_TEMPORARILY_LOCKED";
    server({ verify: () => refused(limit, 429) });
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

    // A plain rate limit on the second step keeps its own message.
    limit = "TOO_MANY_REQUESTS";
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
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "246802");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await expect.element(landed()).toHaveTextContent(TO);
    expect(auth.paths().some((path) => path.startsWith("/api/auth/two-factor/"))).toBe(false);
  });
});

// A passkey from the email box: the browser's WebAuthn call is stubbed with
// an answer the server stub accepts; the ceremony's checks are the plugin's
// (packages/auth's passkey.int.test.ts).
describe("passkey sign-in", () => {
  const TO = "/landed/groups/g-1/planner";
  const bytes = (text: string) => new TextEncoder().encode(text).buffer;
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
  const realGet = navigator.credentials.get.bind(navigator.credentials);
  const realAutofill = PublicKeyCredential.isConditionalMediationAvailable.bind(PublicKeyCredential);
  const realPlatform =
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.bind(PublicKeyCredential);

  afterEach(() => {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = realPlatform;
    Object.defineProperty(navigator.credentials, "get", { value: realGet, configurable: true });
    PublicKeyCredential.isConditionalMediationAvailable = realAutofill;
    localStorage.clear();
  });

  /**
   * The device: `picked` answers the button's (modal) ceremony; `autofill`, the
   * email box's (conditional) one (at once, or when its promise settles), which
   * otherwise never settles, as when nobody picks a passkey there.
   */
  const device = ({
    picked,
    autofill,
  }: {
    picked?: () => Promise<unknown>;
    autofill?: boolean | (() => Promise<unknown>);
  }) => {
    PublicKeyCredential.isConditionalMediationAvailable = () => Promise.resolve(true);
    // A device that could make a passkey: a passkey sign-in still never passes the offer.
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(true);
    Object.defineProperty(navigator.credentials, "get", {
      configurable: true,
      value: (options: CredentialRequestOptions) =>
        options.mediation === "conditional"
          ? typeof autofill === "function"
            ? autofill()
            : autofill
              ? Promise.resolve(assertion())
              : new Promise(() => undefined)
          : (picked?.() ?? Promise.reject(new DOMException("cancelled", "NotAllowedError"))),
    });
  };

  /**
   * The auth server: `session` answers get-session before a passkey signs in,
   * and a passkey's session after, so the offer would show if it came there.
   */
  const server = (session: unknown = null) => {
    const paths: string[] = [];
    let signedIn = false;
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      paths.push(pathname);
      if (pathname === "/api/auth/get-session")
        return Promise.resolve(
          Response.json(
            signedIn
              ? { session: { id: "s-1", userId: "u-1" }, user: { id: "u-1", email: "robin@example.test" } }
              : session,
          ),
        );
      if (pathname === "/api/auth/passkey/verify-authentication") signedIn = true;
      if (pathname === "/api/auth/passkey/generate-authenticate-options")
        return Promise.resolve(
          Response.json({ challenge: "Y2hhbGxlbmdl", rpId: "localhost", userVerification: "required" }),
        );
      if (pathname === "/api/auth/passkey/verify-authentication")
        return Promise.resolve(Response.json({ session: { id: "s-1" }, user: { id: "u-1" } }));
      return realFetch(input, init);
    };
    return paths;
  };

  test("the button signs in with no address and lands on redirectTo", async () => {
    device({ picked: () => Promise.resolve(assertion()) });
    const paths = server();
    await open(accountUrls.signIn("password", TO));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
    expect(paths).toContain("/api/auth/passkey/verify-authentication");
    expect(paths).not.toContain("/api/auth/sign-in/email");
  });

  test("a server that never answers the passkey picked is said, and the button is free again", async () => {
    device({ picked: () => Promise.resolve(assertion()) });
    server();
    const answer = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (!request.url.endsWith("/passkey/verify-authentication")) return answer(input, init);
      return new Promise((_resolve, reject) =>
        request.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    };
    const wait = window.setTimeout.bind(window);
    const timers = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        wait(run, ms === SIGN_IN_ANSWER_MS ? 50 : ms, ...rest)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    await open(accountUrls.signIn("password", TO));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
    expect(document.querySelector("[data-landed]")).toBeNull();
  });

  test("a passkey picked from the email box's autofill signs in too", async () => {
    device({ autofill: true });
    server();
    await open(accountUrls.signIn("password", TO));
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
  });

  test("a sign-out in another tab ends the autofill's sign-in on its way, and the page stays", async () => {
    device({ autofill: true });
    server();
    const answer = window.fetch.bind(window);
    let verify: Request | undefined;
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (!request.url.endsWith("/passkey/verify-authentication")) return answer(input, init);
      verify = request;
      return new Promise((_resolve, reject) =>
        request.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    };
    await open(accountUrls.signIn("password", TO));
    await expect.poll(() => verify?.signal.aborted).toBe(false);
    tellSignedOut("u-1");
    await expect.poll(() => verify?.signal.aborted).toBe(true);
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
    expect(document.querySelector("[data-landed]")).toBeNull();
  });

  // The autofill's passkey picked and its sign-in on the way, a press of the
  // button signs in once, not twice (B-3137): it never asks for a passkey again.
  test("the button pressed while the autofill's passkey signs in joins that sign-in", async () => {
    let asked = 0;
    device({
      autofill: true,
      picked: () => {
        asked++;
        return Promise.resolve(assertion());
      },
    });
    server();
    const answer = window.fetch.bind(window);
    // The autofill's verify, held until the button has been pressed.
    let verifies = 0;
    let release = () => undefined as void;
    const held = new Promise<void>((r) => (release = r));
    window.fetch = async (input, init) => {
      if (new URL(new Request(input, init).url).pathname === "/api/auth/passkey/verify-authentication") {
        verifies++;
        await held;
      }
      return answer(input, init);
    };
    await open(accountUrls.signIn("password", TO));
    await expect.poll(() => verifies).toBe(1);
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    release();
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
    expect(verifies).toBe(1);
    expect(asked).toBe(0);
  });

  // The page moved on and back while the autofill's verify is on its way (its
  // effect ran again): the button still joins that sign-in (B-3139).
  test("the button joins the autofill's sign-in after the email step was left and come back to", async () => {
    let asked = 0;
    let autofills = 0;
    device({
      // The first autofill picks a passkey; the one started on coming back waits.
      autofill: () => (autofills++ === 0 ? Promise.resolve(assertion()) : new Promise(() => undefined)),
      picked: () => {
        asked++;
        return Promise.resolve(assertion());
      },
    });
    server();
    const answer = window.fetch.bind(window);
    let verifies = 0;
    let release = () => undefined as void;
    const held = new Promise<void>((r) => (release = r));
    window.fetch = async (input, init) => {
      if (new URL(new Request(input, init).url).pathname === "/api/auth/passkey/verify-authentication") {
        verifies++;
        await held;
      }
      return answer(input, init);
    };
    await open(accountUrls.signIn("password", TO));
    await expect.poll(() => verifies).toBe(1);
    await toPassword();
    await userEvent.click(page.getByRole("link", { name: "Use another email" }));
    await expect.poll(() => autofills).toBe(2);
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    release();
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
    expect(verifies).toBe(1);
    expect(asked).toBe(0);
  });

  // The other order: the button pressed first, the autofill's passkey picked
  // while the button's ceremony runs (the button's call cancels the autofill's
  // only if nothing is picked yet). Still one sign-in.
  test("the autofill's passkey picked during the button's ceremony: one sign-in", async () => {
    let pick = () => undefined as void;
    const autofillPicked = new Promise<unknown>((r) => (pick = () => r(assertion())));
    let answerButton = () => undefined as void;
    const buttonPicked = new Promise<unknown>((r) => (answerButton = () => r(assertion())));
    let asked = 0;
    device({
      autofill: () => autofillPicked,
      picked: () => {
        asked++;
        return buttonPicked;
      },
    });
    const paths = server();
    const verifies = () => paths.filter((p) => p === "/api/auth/passkey/verify-authentication");
    await open(accountUrls.signIn("password", TO));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.poll(() => asked).toBe(1);
    pick();
    await expect.poll(verifies).toHaveLength(1);
    answerButton();
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
    expect(verifies()).toHaveLength(1);
  });

  // /admin sends staff signed in another way here (B-3116): signed in already,
  // the page must stay, or /admin and /sign-in would bounce forever.
  test("the passkey step stays for a signed-in visitor, asks for the passkey alone and returns", async () => {
    device({ picked: () => Promise.resolve(assertion()) });
    const paths = server({
      session: { id: "s-0", userId: "u-1" },
      user: { id: "u-1", email: "robin@example.test", emailVerified: true },
    });
    await open(accountUrls.passkeyStep("/landed/admin/users"));
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
    expect(page.getByRole("textbox", { name: "Email" }).elements()).toHaveLength(0);
    // No autofill ceremony here: only the button's.
    expect(paths).not.toContain("/api/auth/passkey/generate-authenticate-options");
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.element(getByCss("[data-landed]")).toHaveTextContent("/landed/admin/users");
  });

  test("the button on the password step signs in and goes on; a cancel stays there, the address kept", async () => {
    let cancel = true;
    device({
      picked: () =>
        cancel
          ? Promise.reject(new DOMException("cancelled", "NotAllowedError"))
          : Promise.resolve(assertion()),
    });
    const paths = server();
    await open(accountUrls.signIn("password", TO));
    await toPassword("robin@example.test");
    const button = page.getByRole("button", { name: "Sign in with a passkey" });
    await userEvent.click(button);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.passkeyCancelled);
    await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
    await expect.element(page.getByText("robin@example.test", { exact: false })).toBeVisible();
    cancel = false;
    await userEvent.click(button);
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
    expect(paths).not.toContain("/api/auth/sign-in/email");
  });

  test("a cancelled passkey stays on the email step, saying so", async () => {
    device({});
    const paths = server();
    await open(accountUrls.signIn("password", TO));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.passkeyCancelled);
    await expect.element(page.getByRole("textbox", { name: "Email" })).toBeVisible();
    expect(paths).not.toContain("/api/auth/passkey/verify-authentication");
  });
});

describe("older links", () => {
  test("?with=email still opens the email way: step one sends the link and code at once", async () => {
    const sent: unknown[] = [];
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === "/api/auth/get-session") return Response.json(null);
      if (pathname === "/api/auth/sign-in/magic-link") {
        sent.push(await request.json());
        return Response.json({ status: true });
      }
      return realFetch(input, init);
    };
    await open("/sign-in?with=link");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
    expect(sent).toMatchObject([{ email: "robin@example.test" }]);
  });
});

// After a sign-in without a passkey, on to the offer with where it was going
// (B-3117); a passkey sign-in never is. The offer itself is
// passkey-offer/passkeyOffer.browser.test.tsx: here the device can make a
// passkey and the account has none, so it shows.
describe("the passkey offer after sign-in", () => {
  const TO = "/landed/groups/g-1/planner";
  const realPlatform =
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.bind(PublicKeyCredential);
  afterEach(() => {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = realPlatform;
  });

  const server = () => {
    let signedIn = false;
    const user = { id: "u-offer", email: "robin@example.test", emailVerified: true };
    window.fetch = (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (pathname === "/api/auth/get-session")
        return Promise.resolve(
          Response.json(signedIn ? { session: { id: "s-1", userId: user.id }, user } : null),
        );
      if (pathname === "/api/auth/sign-in/email" || pathname === "/api/auth/sign-in/email-otp") {
        signedIn = true;
        return Promise.resolve(Response.json({ token: "token-fictional", user }));
      }
      if (pathname === "/api/auth/sign-in/magic-link")
        return Promise.resolve(Response.json({ status: true }));
      if (pathname === "/api/auth/passkey/list-user-passkeys") return Promise.resolve(Response.json([]));
      return realFetch(input, init);
    };
  };

  const offered = async () => {
    await expect.element(getByCss("[data-passkey-offer]")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Not now" })).toHaveAttribute("href", TO);
  };

  test("a password sign-in goes to the offer, which goes on to redirectTo", async () => {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(true);
    server();
    await open(accountUrls.signIn("password", TO));
    await toPassword();
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await offered();
    await userEvent.click(page.getByRole("link", { name: "Not now" }));
    await expect.element(getByCss("[data-landed]")).toHaveTextContent(TO);
  });

  test("so does a code sign-in", async () => {
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = () => Promise.resolve(true);
    server();
    await open(accountUrls.signIn("email", TO));
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await userEvent.fill(page.getByRole("textbox", { name: "Code" }), "246802");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await offered();
  });

  test("the emailed link lands on the offer too, carrying redirectTo", async () => {
    const sent: { callbackURL?: string }[] = [];
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === "/api/auth/get-session") return Response.json(null);
      if (pathname === "/api/auth/sign-in/magic-link") {
        sent.push((await request.json()) as { callbackURL?: string });
        return Response.json({ status: true });
      }
      return realFetch(input, init);
    };
    await open(accountUrls.signIn("email", TO));
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a sign-in link" }));
    await expect.element(page.getByRole("textbox", { name: "Code" })).toBeVisible();
    expect(sent[0]?.callbackURL).toBe(accountUrls.passkeyOffer(TO));
  });
});

// In the app, whose origin can't use passkeys: the button opens the handback
// page on the web origin outside the WebView, with a fresh challenge, and
// the WebView asks for no passkey itself (lib/native/passkeySignIn).
describe("passkey sign-in in the app", () => {
  const API = "https://caretook.example";
  const realGet = navigator.credentials.get.bind(navigator.credentials);

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator.credentials, "get", { value: realGet, configurable: true });
    Object.assign(systemBrowser, { opened: [], windowed: [], available: true });
    sessionStorage.clear();
  });

  const inTheApp = (platform: "ios" | "android" = "ios") => {
    vi.stubEnv("BUILD_TARGET", "native");
    vi.stubEnv("VITE_API_ORIGIN", API);
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
    const ceremonies: unknown[] = [];
    Object.defineProperty(navigator.credentials, "get", {
      configurable: true,
      value: (options: unknown) => {
        ceremonies.push(options);
        return new Promise(() => undefined);
      },
    });
    return ceremonies;
  };

  test("the button opens the handback page in the system browser, with a challenge and no ceremony here", async () => {
    const ceremonies = inTheApp("android");
    sessionAnswers(() => Response.json(null));
    await open(accountUrls.signIn("password", "/landed/groups/g-1"));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.poll(() => systemBrowser.opened.length).toBe(1);
    const opened = new URL(systemBrowser.opened[0]!);
    expect(`${opened.origin}${opened.pathname}`).toBe(`${API}/native/passkey`);
    expect(opened.searchParams.get("challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // The verifier stays here, for the return; only its hash left.
    const started = JSON.parse(sessionStorage.getItem("caretook:passkey-handback") ?? "{}") as {
      verifier?: string;
    };
    expect(started.verifier).toBeTruthy();
    expect(systemBrowser.opened[0]).not.toContain(started.verifier!);
    expect(ceremonies).toEqual([]);
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
  });

  test("on an iPhone the page opens in Apple's window; closed, the button is back with no error", async () => {
    const ceremonies = inTheApp();
    sessionAnswers(() => Response.json(null));
    await open(accountUrls.signIn("password", "/landed/groups/g-1"));
    await userEvent.click(page.getByRole("button", { name: "Sign in with a passkey" }));
    await expect.poll(() => systemBrowser.windowed.length).toBe(1);
    await expect.element(page.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(systemBrowser.opened).toEqual([]);
    expect(ceremonies).toEqual([]);
  });

  test("an iPhone without that window gets no passkey button, and the passkey-only step says so", async () => {
    inTheApp();
    systemBrowser.available = false;
    sessionAnswers(() => Response.json(null));
    const screen = await open("/sign-in");
    await expect.element(page.getByRole("button", { name: "Continue" })).toBeVisible();
    expect(page.getByRole("button", { name: "Sign in with a passkey" }).elements()).toHaveLength(0);
    // Nor does a refused password name one.
    const session = window.fetch.bind(window);
    window.fetch = (input, init) =>
      new URL(new Request(input, init).url).pathname === "/api/auth/sign-in/email"
        ? Promise.resolve(Response.json({ code: "INVALID_EMAIL_OR_PASSWORD" }, { status: 401 }))
        : session(input, init);
    await toPassword();
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a fictional password");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.wrongPassword);
    await expect.element(page.getByText(authMessages.wrongPasswordHintEmailOnly)).toBeVisible();
    expect(page.getByText(authMessages.wrongPasswordHint).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Sign in with a passkey" }).elements()).toHaveLength(0);
    await screen.unmount();
    await open("/sign-in?step=passkey");
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.passkeyUnsupported);
    expect(page.getByRole("button", { name: "Sign in with a passkey" }).elements()).toHaveLength(0);
  });

  test("a refused handback sends the app back to sign-in, which says so", async () => {
    inTheApp();
    sessionAnswers(() => Response.json(null));
    const Stub = createRoutesStub([
      {
        path: "/sign-in",
        loader: signIn.clientLoader as never,
        action: signIn.clientAction as never,
        Component: signIn.default as never,
      },
    ]);
    await render(<Stub initialEntries={[{ pathname: "/sign-in", state: HANDBACK_REFUSED }]} />);
    await expect.element(page.getByRole("alert")).toBeVisible();
  });
});
