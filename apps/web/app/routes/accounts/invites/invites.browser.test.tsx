import type { DeviceRoute } from "../../../../test/device";
import type { AppInviteItem } from "./AppInviteRow";

import { ERRORS } from "@caretook/data/errors";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { found } from "../../../../test/found";
import { labelled } from "../../../../test/required";
import * as invites from "./route";

// /accounts/<slug>/invites on the test device, oRPC answered by the test:
// sending (the invite joins the list), every admin's invites with their
// senders, Resend and Cancel on the right invite, refusals by their form or
// row with the typed address kept, not found for anyone who isn't an admin,
// and signed out to the app's sign-in and back. Who may send, the daily limit
// and the switch are packages/api/src/apps/appInvites.int.test.ts's.

const PATH = "/accounts/harbor-notes/invites";

/** What the route's error boundary was given: a 404 says so. */
function RouteError() {
  const error = useRouteError();
  return <p data-route-error={isRouteErrorResponse(error) ? error.status : "other"} />;
}

const ROUTES: DeviceRoute[] = [
  { path: "/accounts/:slug/invites", module: { ...invites, ErrorBoundary: RouteError } },
  { path: "/sign-in", module: { default: () => <h1>Sign in</h1> } },
];

const APP = {
  id: "00000000-0000-4000-8000-00000000a001",
  slug: "harbor-notes",
  name: "Harbor Notes",
  homeUrl: "https://harbor-notes.example/start",
  hasLogo: false,
  termsUrl: "https://harbor-notes.example/terms",
  privacyUrl: "https://harbor-notes.example/privacy",
  termsVersion: 1,
  enabled: true,
};

let made = 0;
const invite = (v: Partial<AppInviteItem> = {}): AppInviteItem => ({
  id: `00000000-0000-4000-8000-0000000c${String(++made).padStart(4, "0")}`,
  email: `person${made}@example.com`,
  state: "usable",
  expiresAt: "2027-06-15T12:00:00.000Z",
  createdAt: "2027-06-08T12:00:00.000Z",
  respondedAt: null,
  senderName: "Sam Okafor",
  ...v,
});

type Api = Record<string, (input: unknown, list: AppInviteItem[]) => unknown>;

/** The page as an admin; the handlers change the list the next load returns. */
const open = async (list: AppInviteItem[] = [], api: Api = {}) => {
  const calls = apiCalls();
  const handlers: Api = {
    "app.bySlug": () => APP,
    "app.invite.list": () => ({ invites: list, hasMore: false }),
    ...api,
  };
  const device = await renderWithDevice({
    route: ROUTES,
    url: PATH,
    role: null,
    api: calls.record(Object.fromEntries(Object.entries(handlers).map(([k, h]) => [k, (i) => h(i, list)]))),
  });
  return { calls, device, list };
};

const sendForm = () => document.querySelector<HTMLFormElement>('[data-invites-form="send"]');
const row = (id: string) => document.querySelector<HTMLElement>(`[data-invite="${id}"]`);
const emailField = () => page.getByLabelText(labelled("Email"));
const send = async (email: string) => {
  await found(sendForm);
  await userEvent.fill(emailField(), email);
  await userEvent.click(page.getByRole("button", { name: "Send invite" }));
};

test("an admin sends, the invite joins the list and the field clears", async () => {
  const { calls } = await open([], {
    "app.invite.send": (input, list) => {
      const { email } = input as { email: string };
      list.unshift(invite({ id: "00000000-0000-4000-8000-0000000c9001", email }));
      return list[0];
    },
  });
  await send("avery.new@example.com");
  await found(() => row("00000000-0000-4000-8000-0000000c9001"));
  expect(calls.of("app.invite.send")).toEqual([{ slug: "harbor-notes", email: "avery.new@example.com" }]);
  await expect.element(emailField()).toHaveValue("");
  // The intro says how long the link works for: the lifetime app invites expire by.
  expect(document.querySelector("main")?.textContent).toContain(`${INVITE_TTL_DAYS} days`);
});

test("every admin's invites show, each with its sender; an answered one has no controls", async () => {
  const sams = invite({ senderName: "Sam Okafor" });
  const robins = invite({ senderName: "Robin Vale" });
  const accepted = invite({ state: "accepted", respondedAt: "2027-06-09T09:00:00.000Z" });
  await open([sams, robins, accepted]);
  await found(() => row(accepted.id));
  expect(row(sams.id)?.textContent).toContain("Sam Okafor");
  expect(row(robins.id)?.textContent).toContain("Robin Vale");
  expect(row(sams.id)?.querySelector("[data-invite-actions]")).not.toBeNull();
  expect(row(accepted.id)?.querySelector("[data-invite-actions]")).toBeNull();
});

test("Resend and Cancel call the right invite; a cancelled one shows no controls", async () => {
  const first = invite();
  const second = invite({ state: "expired" });
  const { calls } = await open([first, second], {
    "app.invite.resend": () => ({}),
    "app.invite.cancel": (input, list) => {
      const target = list.find((i) => i.id === (input as { id: string }).id);
      if (target) Object.assign(target, { state: "revoked", respondedAt: "2027-06-09T12:00:00.000Z" });
      return {};
    },
  });
  await found(() => row(second.id));
  await userEvent.click(page.getByRole("button", { name: `Resend the invite to ${second.email}` }));
  await expect.poll(() => calls.of("app.invite.resend")).toEqual([{ slug: "harbor-notes", id: second.id }]);

  await userEvent.click(page.getByRole("button", { name: `Cancel the invite to ${first.email}` }));
  await userEvent.click(page.getByRole("button", { name: "Cancel invite" }));
  await expect.poll(() => row(first.id)?.dataset.inviteState).toBe("revoked");
  expect(calls.of("app.invite.cancel")).toEqual([{ slug: "harbor-notes", id: first.id }]);
  expect(row(first.id)?.querySelector("[data-invite-actions]")).toBeNull();
  expect(row(second.id)?.querySelector("[data-invite-actions]")).not.toBeNull();
});

describe("refusals", () => {
  test.each([
    "appInviteService:alreadyInvited",
    "appInviteService:dailyLimit",
    "settings:signupClosed",
  ] as const)("%s shows by the form and keeps the typed address", async (code) => {
    await open([], { "app.invite.send": () => refusal(code) });
    await send("avery.again@example.com");
    await expect
      .poll(() => sendForm()?.querySelector('[role="alert"]')?.textContent)
      .toBe(ERRORS[code].message);
    await expect.element(emailField()).toHaveValue("avery.again@example.com");
  });

  test("a resend refused shows on its own row", async () => {
    const first = invite();
    const second = invite();
    await open([first, second], { "app.invite.resend": () => refusal("appInviteService:dailyLimit") });
    await found(() => row(second.id));
    await userEvent.click(page.getByRole("button", { name: `Resend the invite to ${second.email}` }));
    await expect
      .poll(() => row(second.id)?.querySelector('[role="alert"]')?.textContent)
      .toBe(ERRORS["appInviteService:dailyLimit"].message);
    expect(row(first.id)?.querySelector('[role="alert"]')?.textContent ?? "").toBe("");
  });
});

test("someone who isn't the app's admin sees not found", async () => {
  await open([], { "app.invite.list": () => refusal("registeredAppService:notFound") });
  const shown = await found(() => document.querySelector<HTMLElement>("[data-route-error]"));
  expect(shown.dataset.routeError).toBe("404");
  expect(sendForm()).toBeNull();
});

test("signed out goes to the app's sign-in, and back here after", async () => {
  const { device } = await open([], { "app.invite.list": () => refusal("permissions:unauthenticated") });
  await expect.poll(() => device.location()).toBe(`/sign-in?redirectTo=${encodeURIComponent(PATH)}`);
});
