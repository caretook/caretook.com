import type { ComponentType } from "react";

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../test/api";
import { renderWithDevice } from "../../../test/device";
import { getByCss } from "../../../test/locators";
import { accountUrls } from "~/lib/auth/accountUrls";
import { AskToJoin } from "~/lib/auth/askToJoin";
import { homeContent } from "../marketing/home/content";
import { WaitlistDialog } from "../marketing/home/WaitlistDialog";
import * as signIn from "../sign-in";
import * as code from "./join/code/route";

// The app's sign-in for someone with no account yet: Ask to join, which sends the
// website's own waitlist form from here, and the access code's page with its way
// back. The website has both in its header, and an invited person needs neither.

const JOIN = "public.waitlist.join";
const calls = apiCalls();

/** Sign-in as the app's root shows it, the waitlist's dialog passed in. */
const SignIn = signIn.default as ComponentType<object>;
const inTheApp = {
  ...signIn,
  default: (props: object) => (
    <AskToJoin value={(page) => <WaitlistDialog {...page} />}>
      <SignIn {...props} />
    </AskToJoin>
  ),
};

const open = (url: string) =>
  renderWithDevice({
    route: [
      { path: "/sign-in", module: inTheApp },
      { path: "/join", module: code },
    ],
    url,
    role: null,
    api: calls.record({ [JOIN]: () => ({ ok: true }) }),
  });
const waysIn = () => document.querySelector("[data-ways-in]");
const emailBox = () => page.getByRole("textbox", { name: "Email" }).first();

beforeEach(() => void vi.stubEnv("BUILD_TARGET", "native"));
afterEach(() => void vi.unstubAllEnvs());

test("Ask to join sends the waitlist's form from sign-in and thanks them, and Close leaves them there", async () => {
  const device = await open("/sign-in");
  await expect.element(getByCss("[data-ways-in] > p button")).toBeVisible();
  // The phone's keyboard would cover the two links.
  expect(document.activeElement?.tagName).not.toBe("INPUT");
  // An iPhone gives a pressed button no focus: neither does this press.
  const ask = getByCss("[data-ways-in] > p button");
  ask.element().addEventListener("mousedown", (event) => event.preventDefault(), { once: true });
  await userEvent.click(ask);
  const dialog = page.getByRole("dialog", { name: homeContent.waitlist.heading });
  await expect.element(dialog).toBeVisible();
  await userEvent.fill(dialog.getByRole("textbox", { name: "Email" }), "robin@example.test");
  await userEvent.click(dialog.getByRole("button", { name: homeContent.waitlist.form.submit }));
  await expect.element(dialog.getByText(homeContent.waitlist.form.thanks.heading)).toBeVisible();
  expect(calls.of(JOIN)).toMatchObject([
    { email: "robin@example.test", language: "en", source: { page: "/sign-in" } },
  ]);
  await userEvent.click(dialog.getByRole("button", { name: homeContent.waitlist.close }));
  await expect.element(emailBox()).toBeVisible();
  await expect.element(ask).toHaveFocus();
  expect(device.location()).toBe("/sign-in");
});

test("the access code has its page, with a way back to sign-in", async () => {
  const device = await open("/sign-in");
  await userEvent.click(getByCss("[data-ways-in] a"));
  await expect.poll(device.location).toBe("/join");
  await userEvent.click(page.getByRole("link", { name: "Back to sign in" }));
  await expect.poll(device.location).toBe("/sign-in");
});

test("they are on step one only, and not for an invited person or on the website", async () => {
  const first = await open("/sign-in");
  await userEvent.fill(emailBox(), "robin@example.test");
  await userEvent.click(page.getByRole("button", { name: "Continue" }));
  await expect.element(page.getByRole("link", { name: "Use another email" })).toBeVisible();
  expect(waysIn()).toBeNull();
  await userEvent.click(page.getByRole("link", { name: "Use another email" }));
  await expect.poll(waysIn).not.toBeNull();
  await first.screen.unmount();

  const invited = await open(accountUrls.signIn("password", accountUrls.invite("a-token")));
  await expect.element(emailBox()).toBeVisible();
  expect(waysIn()).toBeNull();
  await invited.screen.unmount();

  vi.stubEnv("BUILD_TARGET", "web");
  await open("/sign-in");
  await expect.element(emailBox()).toBeVisible();
  expect(waysIn()).toBeNull();
});
