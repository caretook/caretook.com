import { joining } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { authMessages } from "~/lib/auth/authMessages";
import * as resetPassword from "./route";
import { labelled } from "../../../../test/required";

// B-314: offline, Better Auth's fetch rejects with a TypeError. Both requests
// say they couldn't reach Caretook in place, never the error page.

const realFetch = window.fetch.bind(window);
const realMatchMedia = window.matchMedia.bind(window);

afterEach(() => {
  window.fetch = realFetch;
  window.matchMedia = realMatchMedia;
  Reflect.deleteProperty(navigator, "userAgent");
  vi.unstubAllEnvs();
});

/** This device is an iPhone. */
const onPhone = () => {
  window.matchMedia = (query) =>
    query.includes("pointer: coarse")
      ? Object.defineProperty(realMatchMedia(query), "matches", { value: true })
      : realMatchMedia(query);
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (iPhone)" });
};

const offline = () => {
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (!pathname.startsWith("/api/auth/")) return realFetch(input, init);
    return Promise.reject(new TypeError("Failed to fetch"));
  };
};

/** The page's address and history state now. */
let at: { url: string; state: unknown };

const open = (entry: string | { pathname: string; state: unknown }) => {
  function Page(props: object) {
    const { pathname, search, state } = useLocation() as { pathname: string; search: string; state: unknown };
    at = { url: pathname + search, state };
    const ResetPassword = resetPassword.default as unknown as (props: object) => React.ReactNode;
    return <ResetPassword {...props} />;
  }
  const Stub = createRoutesStub([
    {
      path: "/reset-password",
      loader: resetPassword.clientLoader as never,
      action: resetPassword.clientAction as never,
      Component: Page as never,
    },
  ]);
  return render(<Stub initialEntries={[entry]} />);
};

const saysOffline = async () => {
  await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
  expect(document.body.textContent).not.toContain("Unexpected Application Error");
};

describe("offline", () => {
  test("asking for a link says so and keeps the form", async () => {
    offline();
    await open("/reset-password");
    await userEvent.fill(page.getByRole("textbox", { name: "Email" }), "robin@example.test");
    await userEvent.click(page.getByRole("button", { name: "Email me a link" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Email me a link" })).toBeEnabled();
  });

  test("saving a new password says so and keeps the form", async () => {
    offline();
    await open("/reset-password?token=fictional-token");
    await userEvent.fill(page.getByLabelText(labelled("New password")), "a fictional new password");
    await userEvent.fill(page.getByLabelText(labelled("Type it again")), "a fictional new password");
    await userEvent.click(page.getByRole("button", { name: "Save new password" }));
    await saysOffline();
    await expect.element(page.getByRole("button", { name: "Save new password" })).toBeEnabled();
  });
});

// For everyone, whether or not the account has a passkey: a new password alone
// doesn't open one that does. Said before it's asked for and before it's used.
test("the first and last steps say a new password alone doesn't sign in to an account with a passkey", async () => {
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (!pathname.startsWith("/api/auth/")) return realFetch(input, init);
    return Promise.resolve(Response.json({ status: true }));
  };
  const line = () => page.getByText(joining.text.reset.passkey);
  const screen = await open("/reset-password");
  await expect.element(line()).toBeVisible();
  await screen.unmount();
  await open("/reset-password?token=fictional-token");
  await userEvent.fill(page.getByLabelText(labelled("New password")), "a fictional new password");
  await userEvent.fill(page.getByLabelText(labelled("Type it again")), "a fictional new password");
  await userEvent.click(page.getByRole("button", { name: "Save new password" }));
  await expect.element(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await expect.element(line()).toBeVisible();
});

describe("once the password is changed", () => {
  const changePassword = async () => {
    window.fetch = (input, init) =>
      new URL(new Request(input, init).url).pathname.startsWith("/api/auth/")
        ? Promise.resolve(Response.json({ status: true }))
        : realFetch(input, init);
    const screen = await open("/reset-password?token=fictional-token");
    await userEvent.fill(page.getByLabelText(labelled("New password")), "a fictional new password");
    await userEvent.fill(page.getByLabelText(labelled("Type it again")), "a fictional new password");
    await userEvent.click(page.getByRole("button", { name: "Save new password" }));
    await expect.element(changed()).toBeVisible();
    return screen;
  };
  const changed = () => page.getByRole("heading", { name: "Password changed" });
  const inTheApp = () => page.getByText(joining.text.reset.inTheApp);

  test("the used token leaves the address, and the page opened afresh still says so", async () => {
    const screen = await changePassword();
    await expect.poll(() => at.url).toBe("/reset-password");
    await expect.element(changed()).toBeVisible();
    await screen.unmount();
    await open({ pathname: "/reset-password", state: at.state });
    await expect.element(changed()).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  });

  test("a phone's browser says to go on in the app; a computer and the app itself don't", async () => {
    const computer = await changePassword();
    expect(inTheApp().elements()).toHaveLength(0);
    await computer.unmount();

    onPhone();
    const phone = await changePassword();
    await expect.element(inTheApp()).toBeVisible();
    await phone.unmount();

    vi.stubEnv("BUILD_TARGET", "native");
    await changePassword();
    expect(inTheApp().elements()).toHaveLength(0);
  });
});
