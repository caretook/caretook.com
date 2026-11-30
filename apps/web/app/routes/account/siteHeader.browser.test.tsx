import type { DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { labelled } from "../../../test/required";
import * as signIn from "../sign-in";
import * as invite from "./invite/route";
import * as join from "./join/route";
import * as resetPassword from "./reset-password/route";
import * as verifyEmail from "./verify-email/route";

// The marketing header over the five signed-out account pages: in a browser
// only (not the installed app, not the native build), above a card centered
// in what's left of the screen.

const PAGES: [name: string, path: string, module: DeviceRoute["module"], url: string][] = [
  ["sign-in", "/sign-in", signIn, "/sign-in"],
  ["reset password", "/reset-password", resetPassword, "/reset-password"],
  ["verify email", "/verify-email", verifyEmail, "/verify-email?email=rose.example@example.com"],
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
const middle = (r?: DOMRect) => (r ? (r.top + r.bottom) / 2 : NaN);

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

describe.each(PAGES)("%s", (_name, path, module, url) => {
  test("shows the site's header, with one main", async () => {
    await open(path, module, url);
    await expect.element(banner()).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Caretook home" })).toHaveAttribute("href", "/");
    expect(document.querySelectorAll("main")).toHaveLength(1);
    expect(document.querySelectorAll("main header")).toHaveLength(0);
  });

  test("hides it in the installed app, the skip link too, and centers the card as before", async () => {
    await open(path, module, url);
    installed();
    await expect.element(banner()).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Skip to content" })).not.toBeInTheDocument();
    expect(box("main")?.top).toBe(0);
    expect(middle(card())).toBeCloseTo(middle(box("main")), 0);
  });

  test("leaves it out of the native build", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    await open(path, module, url);
    expect(document.querySelector("header")).toBeNull();
    expect(document.querySelector("[data-site-header]")).toBeNull();
    expect(box("main")?.top).toBe(0);
  });
});

describe("the header on an account page", () => {
  test("the card is centered in what's left, and the page doesn't scroll", async () => {
    await openSignIn();
    const header = box("header");
    expect(box("main")?.top).toBe(header?.bottom);
    expect(box("main")?.bottom).toBe(window.innerHeight);
    expect(middle(card())).toBeCloseTo(middle(box("main")), 0);
    expect(scrolls()).toBe(false);
  });

  test("the skip link comes first, moves focus to main, and keeps a form's error", async () => {
    const device = await openSignIn();
    const skip = page.getByRole("link", { name: "Skip to content" });
    expect(document.querySelector("a")).toBe(skip.element());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "rose.example@example.com");
    await userEvent.fill(page.getByLabelText(labelled("Password")), "a long fictional passphrase");
    await userEvent.click(page.getByRole("button", { name: "Sign in" }));
    const alert = page.getByRole("alert");
    await expect.element(alert).toBeVisible();
    (skip.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("main")).toHaveFocus();
    await expect.element(alert).toBeVisible();
    expect(device.location()).toBe("/sign-in");
  });

  test("the phone menu opens, Escape closes it, and a link goes there", async () => {
    const device = await openSignIn();
    const menu = page.getByRole("button", { name: "Menu" });
    const about = banner().getByRole("link", { name: "About" });
    await userEvent.click(menu);
    await expect.element(about).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).toHaveAttribute("aria-expanded", "false");
    await expect.element(menu).toHaveFocus();
    await userEvent.click(menu);
    await userEvent.click(about);
    await expect.poll(() => device.location()).toBe("/about");
  });
});
