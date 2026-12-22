import type { DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { labelled } from "../../../test/required";
import * as signIn from "../sign-in";
import * as invite from "./invite/route";
import * as join from "./join/route";
import * as resetPassword from "./reset-password/route";
import * as signInLink from "./sign-in-link/route";
import * as verifyEmail from "./verify-email/route";

// The marketing header over the six signed-out account pages: in a browser
// only (not the installed app, not the native build), above a card that hangs
// a fixed distance from the top of what's left of the screen.

const PAGES: [name: string, path: string, module: DeviceRoute["module"], url: string][] = [
  ["sign-in", "/sign-in", signIn, "/sign-in"],
  ["reset password", "/reset-password", resetPassword, "/reset-password"],
  ["verify email", "/verify-email", verifyEmail, "/verify-email?email=rose.example@example.com"],
  ["sign-in link", "/sign-in-link", signInLink, "/sign-in-link?token=fictional-token"],
  ["invite", "/invite/:token", invite, "/invite/tok-fictional"],
  ["join", "/join/:code", join, "/join/CARE-DEMO-0001"],
];

const open = async (path: string, module: DeviceRoute["module"], url: string) => {
  const device = await renderWithDevice({
    route: [
      { path, module },
      { path: "/about", module: { default: () => <p>About stand-in</p> } },
    ],
    url,
    role: null,
    api: {
      "/api/auth/get-session": () => null,
      "invite.preview": () => ({ state: "notFound" }),
      "accessCode.preview": () => ({ state: "usable", code: "CARE-DEMO-0001" }),
    },
  });
  await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
  return device;
};
const openSignIn = () => open("/sign-in", signIn, "/sign-in");

const banner = () => page.getByRole("banner");
const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
const card = () => document.querySelector("main .card")?.getBoundingClientRect();
const scrolls = () => document.documentElement.scrollHeight > window.innerHeight;
/** How far the card hangs below the header, or below the screen's top with none. */
const HANGS = 32;

/** The stylesheet's rules for the installed app, applied now (Chromium can't emulate the display mode). */
const undo: (() => void)[] = [];
function installed() {
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule && /display-mode:\s*standalone/.test(rule.conditionText)) {
        const was = rule.media.mediaText;
        rule.media.mediaText = "all";
        undo.push(() => (rule.media.mediaText = was));
      }
      if ("cssRules" in rule) visit(rule.cssRules as CSSRuleList);
    }
  };
  for (const sheet of document.styleSheets) visit(sheet.cssRules);
  expect(undo.length).toBeGreaterThan(0);
}

afterEach(() => {
  while (undo.length) undo.pop()?.();
  vi.unstubAllEnvs();
});

describe.each(PAGES)("%s", (name, path, module, url) => {
  test("shows the site's header, with one main; the installed app hides it, the skip link too, and the card hangs as far from the top as from the header", async () => {
    await open(path, module, url);
    await expect.element(banner()).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Caretook home" })).toHaveAttribute("href", "/");
    expect(document.querySelectorAll("main")).toHaveLength(1);
    expect(document.querySelectorAll("main header")).toHaveLength(0);
    expect(card()?.top).toBe((box("header")?.bottom ?? NaN) + HANGS);
    if (name === "sign-in") {
      // The page fills the screen and doesn't scroll.
      expect(box("main")?.bottom).toBe(window.innerHeight);
      expect(scrolls()).toBe(false);
    }

    // Only plain sign-in offers the waitlist: the other pages are for people already joining.
    const waitlist = page.getByRole("link", { name: "Ask to join" });
    if (name === "sign-in") await expect.element(waitlist.first()).toBeVisible();
    else expect(document.querySelector("header")?.textContent).not.toContain("Ask to join");

    installed();
    await expect.element(banner()).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Skip to content" })).not.toBeInTheDocument();
    expect(box("main")?.top).toBe(0);
    expect(card()?.top).toBe(HANGS);
  });
});

// Every page's header is AuthCard's one SiteHeader: two pages show the native build drops it.
describe.each(PAGES.filter(([name]) => name === "sign-in" || name === "join"))(
  "%s",
  (_name, path, module, url) => {
    test("leaves it out of the native build", async () => {
      vi.stubEnv("BUILD_TARGET", "native");
      await open(path, module, url);
      expect(document.querySelector("header")).toBeNull();
      expect(document.querySelector("[data-site-header]")).toBeNull();
      expect(box("main")?.top).toBe(0);
    });
  },
);

test("sign-in's title stays put from the email step to the password step", async () => {
  await openSignIn();
  const title = () => box("main h1")?.top;
  const before = title();
  await userEvent.fill(page.getByLabelText(labelled("Email")), "rose.example@example.com");
  await userEvent.click(page.getByRole("button", { name: "Continue" }));
  await expect.element(page.getByLabelText(labelled("Password"))).toBeVisible();
  expect(title()).toBe(before);
});

describe("the waitlist button on sign-in", () => {
  const gone = () => expect(document.querySelector("header")?.textContent).not.toContain("Ask to join");
  test("is left out when an invitation sent the person there", async () => {
    await open("/sign-in", signIn, "/sign-in?redirectTo=%2Finvite%2Ftok-fictional");
    gone();
  });
  test("is left out of the two-step code page", async () => {
    await open("/sign-in", signIn, "/sign-in?step=two-factor");
    gone();
  });
});

// The header's phone menu is the marketing layout's (layout.browser.test.tsx).
describe("the header on an account page", () => {
  test("the skip link comes first, moves focus to main, and keeps a form's error", async () => {
    const device = await openSignIn();
    const skip = page.getByRole("link", { name: "Skip to content" });
    expect(document.querySelector("a")).toBe(skip.element());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "rose.example@example.com");
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a long fictional passphrase");
    await userEvent.click(page.getByRole("button", { name: "Sign in", exact: true }));
    const alert = page.getByRole("alert");
    await expect.element(alert).toBeVisible();
    (skip.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("main")).toHaveFocus();
    await expect.element(alert).toBeVisible();
    expect(device.location()).toBe("/sign-in");
  });
});
