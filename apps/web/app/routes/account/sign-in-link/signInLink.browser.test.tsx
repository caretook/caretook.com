import { afterEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub } from "react-router";
import { accountUrls } from "~/lib/auth/accountUrls";
import * as signInLink from "./route";

// B-3109: the sign-in email's link opens this page, and only a tap on its
// button goes on to Better Auth's endpoint, which uses the one-time link. A
// link preview fetches the page and never taps, so the link stays unused.

const realFetch = window.fetch.bind(window);
const listeners: (() => void)[] = [];

afterEach(() => {
  window.fetch = realFetch;
  for (const off of listeners.splice(0)) off();
});

/** Every request the page makes to Better Auth, and every form it lets the browser send (kept from leaving). */
const watch = () => {
  const asked: string[] = [];
  window.fetch = (input, init) => {
    const { pathname } = new URL(new Request(input, init).url);
    if (pathname.startsWith("/api/auth/")) asked.push(pathname);
    return realFetch(input, init);
  };
  const sent: { action: string; fields: Record<string, string> }[] = [];
  const onSubmit = (event: SubmitEvent) => {
    const form = event.target as HTMLFormElement;
    if (!event.defaultPrevented)
      sent.push({
        action: new URL(form.action).pathname,
        fields: Object.fromEntries(new FormData(form) as unknown as Iterable<[string, string]>),
      });
    event.preventDefault();
  };
  window.addEventListener("submit", onSubmit);
  listeners.push(() => window.removeEventListener("submit", onSubmit));
  return { asked, sent };
};

const open = (url: string) => {
  const Stub = createRoutesStub([
    {
      path: "/sign-in-link",
      loader: signInLink.clientLoader as never,
      Component: signInLink.default as never,
    },
  ]);
  return render(<Stub initialEntries={[url]} />);
};

const proceed = () => page.getByRole("button", { name: "Continue" });

test("opening the link uses nothing; one tap sends the link on, once", async () => {
  const { asked, sent } = watch();
  await open("/sign-in-link?token=fictional-token&next=%2Fapp%2Fgroups%2Fx");
  await expect.element(proceed()).toBeEnabled();
  expect(asked).toEqual([]);
  expect(sent).toEqual([]);

  await userEvent.dblClick(proceed());
  expect(sent).toEqual([
    {
      action: "/api/auth/magic-link/verify",
      fields: {
        token: "fictional-token",
        callbackURL: "/app/groups/x",
        errorCallbackURL: accountUrls.magicLinkError(),
      },
    },
  ]);
  expect(asked).toEqual([]);
});

test("a target off the site lands in /app", async () => {
  const { sent } = watch();
  await open("/sign-in-link?token=fictional-token&next=%2F%2Fevil.example");
  await userEvent.click(proceed());
  expect(sent[0]?.fields.callbackURL).toBe("/app");
});
