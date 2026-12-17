import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { signInUrl } from "~/lib/core/redirect";
import { apiCalls } from "../../test/api";
import { renderWithDevice } from "../../test/device";
import { labelled } from "../../test/required";
import { homeContent } from "./marketing/home/content";
import { MARKETING_LINKS } from "./marketing/site/pages";
import * as signIn from "./sign-in";

// The demo build's /sign-in (B-2563): the start page's email form, saying why it's there, never the
// password form. The form's own rules are DemoStart.browser.test.tsx's, every other build's page
// sign-in.browser.test.tsx's.

const WORDS = homeContent.demoStart;
const ADDRESS = "visitor.example@example.com";

const open = (url: string, api: Record<string, (input: unknown) => unknown> = {}) =>
  renderWithDevice({
    route: { path: "/sign-in", module: signIn },
    url,
    role: null,
    api: { "/api/auth/get-session": () => null, ...api },
  });

const email = () => page.getByLabelText(labelled("Email"));
const startForm = async () => {
  await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent(WORDS.title);
  await expect.element(email()).toBeVisible();
  expect(document.querySelector("input[type=password]")).toBeNull();
};
/** Where the app sends someone signed out at `path`. */
const sentFrom = (path: string, why?: Parameters<typeof signInUrl>[1]) =>
  signInUrl(new Request(`https://demo.caretook.test${path}`), why);

beforeEach(() => vi.stubEnv("DEMO_BUILD", "true"));
afterEach(() => vi.unstubAllEnvs());

describe("the demo's sign-in page", () => {
  test("after a reset or an ended session, says so over the start form, which emails a link", async () => {
    const calls = apiCalls();
    await open(
      sentFrom("/app/groups/g-1/timeline"),
      calls.record({ "demo.start": () => ({ email: ADDRESS }) }),
    );
    await startForm();
    await expect.element(page.getByRole("status")).toHaveTextContent(WORDS.ended);
    expect(page.getByRole("status").element().matches(".alert-warning")).toBe(true);
    await userEvent.fill(email(), ADDRESS);
    await userEvent.click(page.getByRole("button", { name: WORDS.submit }));
    await expect.element(page.getByRole("status")).toHaveTextContent(WORDS.sent(ADDRESS));
    expect(calls.of("demo.start")).toEqual([{ email: ADDRESS, language: "en", joinWaitlist: false }]);
  });

  test("after signing out, the form says nothing more, under the plain header", async () => {
    await open("/sign-in");
    await startForm();
    expect(page.getByRole("status").elements()).toHaveLength(0);
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect([...document.querySelectorAll("header a")].map((a) => a.getAttribute("href"))).toEqual([
      "/",
      MARKETING_LINKS.mainSite,
    ]);
  });

  test.each([
    ["a sign-in link", accountUrls.magicLinkError()],
    ["a start link, back at /app with its error", sentFrom("/app?error=TOKEN_EXPIRED")],
  ])("an expired link (%s) says so", async (_, url) => {
    await open(url);
    await startForm();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.linkExpired);
    expect(page.getByRole("status").elements()).toHaveLength(0);
  });

  test("a rate-limited session check keeps its own message", async () => {
    await open(sentFrom("/app", { reason: "rate-limited" }));
    await startForm();
    await expect.element(page.getByRole("status")).toHaveTextContent(authMessages.sessionRateLimited);
  });

  test("the two-factor step still opens, and once ended starts over at the form", async () => {
    await open(accountUrls.twoFactor("/app"), {
      "/api/auth/two-factor/verify-totp": () =>
        Response.json({ code: "INVALID_TWO_FACTOR_COOKIE", message: "expired" }, { status: 401 }),
    });
    await userEvent.fill(page.getByRole("textbox", { name: "Authenticator code" }), "135790");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    await startForm();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.twoFactorExpired);
  });
});
