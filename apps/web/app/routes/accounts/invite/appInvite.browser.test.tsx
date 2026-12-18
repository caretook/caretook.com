import type { DeviceRoute } from "../../../../test/device";
import type { SessionUser } from "~/lib/auth/session";

import { auth } from "@caretook/data/i18n";
import { CONSENT_TEXT, INVITE_TTL_DAYS } from "@caretook/data/schema";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { TEST_USER } from "../../../../test/fixtures";
import { found } from "../../../../test/found";
import { labelled } from "../../../../test/required";
import { OTHER_USER, sessionOf } from "../../app/settings/account/sessionWorld";
import * as invite from "./route";

// /accounts/<slug>/invite/<token> on the test device, oRPC and the auth
// client answered by the test: the sign-up form in the app's name, signing up
// through to the app's home address, an address with an account, Continue,
// another account, a closed invite, the two ways a stale tab or a failed
// sign-in must never act, and an invite to a care group: its name, and for an
// admin the consent to what it shares, asked and sent at both steps. The server's side (the account, its acceptances,
// the invite accepted, refusals under a session) is
// packages/api/src/apps/appInvites.int.test.ts's.

/** A token of its own per page: the page remembers an account it made, by token. */
let opened = 0;
let TOKEN = "";
const path = () => `/accounts/harbor-notes/invite/${TOKEN}`;
const signIn = () => `/sign-in?redirectTo=${encodeURIComponent(path())}`;
const ROUTES: DeviceRoute[] = [
  { path: "/accounts/:slug/invite/:token", module: invite },
  { path: "/sign-in", module: { default: () => <h1>Sign in</h1> } },
];

const APP = {
  id: "00000000-0000-4000-8000-00000000a001",
  slug: "harbor-notes",
  name: "Harbor Notes",
  homeUrl: "https://harbor-notes.example/start",
  hasLogo: true,
  termsUrl: "https://harbor-notes.example/terms",
  privacyUrl: "https://harbor-notes.example/privacy",
  termsVersion: 1,
  enabled: true,
};
const usable = { state: "usable", email: "avery.invited@example.com", senderName: "Sam Okafor", app: APP };
const INVITED = { ...TEST_USER, email: usable.email };
const PASSWORD = "a long fictional passphrase";

type World = { session: unknown; preview: unknown };
type Api = Record<string, (input: unknown, world: World) => unknown>;

/** The page, signed out unless `session`; each handler sees the world it can change. */
const open = async (api: Api = {}, start: Partial<World> = {}) => {
  TOKEN = `tok-HarborInvite_${++opened}`;
  const world: World = { session: null, preview: usable, ...start };
  const calls = apiCalls();
  const handlers: Api = {
    "app.invite.preview": () => world.preview,
    "/api/auth/get-session": () => world.session,
    ...api,
  };
  const device = await renderWithDevice({
    route: ROUTES,
    url: path(),
    role: null,
    api: calls.record(Object.fromEntries(Object.entries(handlers).map(([k, h]) => [k, (i) => h(i, world)]))),
  });
  const went: string[] = [];
  vi.spyOn(invite.appInviteExit, "go").mockImplementation((url) => void went.push(url));
  onTestFinished(() => void vi.restoreAllMocks());
  return { calls, device, world, went };
};

const form = (name: string) => document.querySelector<HTMLFormElement>(`[data-invite-form="${name}"]`);
const field = (label: string) => page.getByLabelText(labelled(label));
const termsBox = () => page.getByRole("checkbox", { name: /Harbor Notes/ });
const create = () => userEvent.click(page.getByRole("button", { name: "Create account" }));
const fillSignUp = async () => {
  await found(() => form("signUp"));
  await userEvent.fill(field("Your name"), "Avery Invited");
  await userEvent.fill(field("Password"), PASSWORD);
  await userEvent.fill(field("Password again"), PASSWORD);
  await userEvent.click(termsBox());
};
const signedInAs = (world: World, user: SessionUser) => (world.session = sessionOf(user));

const GROUP = "Edie Fictional's care";
const toGroup = (role: string) => ({ ...usable, group: { name: GROUP, role } });
const consentBox = () => page.getByLabelText(labelled(CONSENT_TEXT));
const opensCaretook = () => document.querySelector("[data-opens-caretook]");

/** Signing in after Create account works, as the invite's person. */
const signsIn: Api = {
  "/api/auth/sign-in/email": (_, world) => {
    signedInAs(world, INVITED);
    return { user: { email: usable.email } };
  },
};

describe("signed out", () => {
  test("the form is in the app's name: its logo, terms and privacy, a Caretook account, the address locked", async () => {
    await open();
    await found(() => form("signUp"));
    await expect
      .element(page.getByRole("img", { name: APP.name }))
      .toHaveAttribute("src", "/accounts/harbor-notes/logo");
    await expect.element(page.getByText(auth.text.appBrand.account)).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Terms of use" }))
      .toHaveAttribute("href", APP.termsUrl);
    await expect
      .element(page.getByRole("link", { name: "Privacy policy" }))
      .toHaveAttribute("href", APP.privacyUrl);
    await expect.element(field("Email")).toHaveValue(usable.email);
    await expect.element(field("Email")).toHaveAttribute("readonly");
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signIn());
  });

  test("Create account makes the account, signs in to it as nobody's page, and goes to the app's home address", async () => {
    const named: (string | null)[] = [];
    const { calls, went } = await open({
      "app.invite.signUp": () => ({ email: usable.email, verified: true }),
      "/api/auth/sign-in/email": (_, world) => {
        signedInAs(world, INVITED);
        return { user: { email: usable.email } };
      },
    });
    const answer = window.fetch.bind(window);
    window.fetch = (asked, init) => {
      const request = asked instanceof Request ? asked : new Request(asked, init);
      if (new URL(request.url).pathname === "/api/auth/sign-in/email")
        named.push(request.headers.get("x-caretook-user"));
      return answer(asked, init);
    };
    onTestFinished(() => void (window.fetch = answer));
    await fillSignUp();
    await create();
    await expect.poll(() => went).toEqual([APP.homeUrl]);
    expect(calls.of("app.invite.signUp")).toEqual([
      {
        token: TOKEN,
        name: "Avery Invited",
        email: usable.email,
        password: PASSWORD,
        appTerms: true,
        forNobody: true,
      },
    ]);
    expect(calls.of("/api/auth/sign-in/email")).toEqual([{ email: usable.email, password: PASSWORD }]);
    expect(named).toEqual(["nobody"]);
  });

  test("an address with an account is told to sign in, and back here", async () => {
    const { calls, went } = await open({ "app.invite.signUp": () => refusal("ticket:accountExists") });
    await fillSignUp();
    await create();
    await found(() => document.querySelector("[data-account-exists]"));
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signIn());
    expect(form("signUp")).toBeNull();
    expect(calls.of("/api/auth/sign-in/email")).toEqual([]);
    expect(went).toEqual([]);
  });

  test("a sign-in failing after the account was made offers sign-in, never the form again", async () => {
    const { went } = await open({
      "app.invite.signUp": (_, world) => {
        world.preview = { state: "accepted", email: null, senderName: null, app: null };
        return { email: usable.email, verified: true };
      },
      "/api/auth/sign-in/email": () => Response.json({ message: "Down" }, { status: 503 }),
    });
    await fillSignUp();
    await create();
    await found(() => document.querySelector("[data-account-made]"));
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signIn());
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    expect(went).toEqual([]);
  });
});

describe("someone signed in since the signed-out page", () => {
  test("before Create account: nothing is sent, and the page says who is signed in", async () => {
    const { calls, world, went } = await open();
    await fillSignUp();
    signedInAs(world, OTHER_USER);
    await create();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(form("signUp")).toBeNull();
    expect(calls.of("app.invite.signUp")).toEqual([]);
    expect(went).toEqual([]);
  });

  test("by the time the server asks: refused, the page loads again to say who, and nobody signs in", async () => {
    const { calls, went } = await open({
      "app.invite.signUp": (_, world) => {
        signedInAs(world, OTHER_USER);
        return refusal("permissions:unauthenticated");
      },
    });
    await fillSignUp();
    await create();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    expect(form("signUp")).toBeNull();
    expect(calls.of("app.invite.signUp")).toHaveLength(1);
    expect(calls.of("/api/auth/sign-in/email")).toEqual([]);
    expect(went).toEqual([]);
  });
});

describe("signed in", () => {
  test("with the invite's address, Continue accepts it and goes to the app", async () => {
    const { calls, went } = await open(
      { "app.invite.accept": () => ({ appId: APP.id }) },
      { session: sessionOf(INVITED) },
    );
    await found(() => form("continue"));
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await expect.poll(() => went).toEqual([APP.homeUrl]);
    expect(calls.of("app.invite.accept")).toEqual([{ token: TOKEN }]);
  });

  test("as someone else, it says who, with Sign out and no form", async () => {
    await open({}, { session: sessionOf(OTHER_USER) });
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(form("signUp")).toBeNull();
    expect(form("continue")).toBeNull();
  });
});

test("an expired, cancelled or used link says so and names nobody", async () => {
  for (const state of ["expired", "revoked", "accepted"]) {
    const { device } = await open({}, { preview: { state, email: null, senderName: null, app: null } });
    await found(() => document.querySelector(`[data-invite-state="${state}"]`));
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    expect(document.querySelector("[data-app-brand]")).toBeNull();
    expect(document.querySelector("main")?.textContent).not.toMatch(/Harbor|Sam Okafor|example\.com/);
    expect(document.querySelector("main")?.textContent).not.toContain("{{");
    // An expired one says how long invites work for: the lifetime it expired by.
    if (state === "expired")
      expect(document.querySelector("main")?.textContent).toContain(String(INVITE_TTL_DAYS));
    await device.screen.unmount();
  }
});

describe("an invite to a care group", () => {
  test("to an app role: names the group and who sent it, asks no consent, and sends none", async () => {
    const { calls, went } = await open(
      { "app.invite.signUp": () => ({ email: usable.email, verified: true }), ...signsIn },
      { preview: toGroup("reader") },
    );
    await expect.element(page.getByText(GROUP, { exact: false })).toBeVisible();
    await expect.element(page.getByText(usable.senderName, { exact: false })).toBeVisible();
    expect(opensCaretook()).toBeNull();
    expect(document.querySelector('input[name="consent"]')).toBeNull();
    await fillSignUp();
    await create();
    await expect.poll(() => went).toEqual([APP.homeUrl]);
    expect(calls.of("app.invite.signUp")[0]).not.toHaveProperty("consent");
  });

  test("as an admin, signed out: says it opens Caretook, and creates the account only with the consent, sent", async () => {
    const { calls, went } = await open(
      { "app.invite.signUp": () => ({ email: usable.email, verified: true }), ...signsIn },
      { preview: toGroup("admin") },
    );
    await fillSignUp();
    expect(opensCaretook()).not.toBeNull();
    await expect.element(consentBox()).not.toBeChecked();
    await create();
    expect(calls.of("app.invite.signUp")).toEqual([]);
    await userEvent.click(consentBox());
    await create();
    await expect.poll(() => went).toEqual([APP.homeUrl]);
    expect(calls.of("app.invite.signUp")).toMatchObject([{ token: TOKEN, appTerms: true, consent: true }]);
  });

  test("as an admin, signed in: Continue goes on only with the consent, and sends it", async () => {
    const { calls, went } = await open(
      { "app.invite.accept": () => ({ appId: APP.id }) },
      { preview: toGroup("admin"), session: sessionOf(INVITED) },
    );
    await found(() => form("continue"));
    expect(opensCaretook()).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    expect(calls.of("app.invite.accept")).toEqual([]);
    await userEvent.click(consentBox());
    await userEvent.click(page.getByRole("button", { name: "Continue" }));
    await expect.poll(() => went).toEqual([APP.homeUrl]);
    expect(calls.of("app.invite.accept")).toEqual([{ token: TOKEN, consent: true }]);
  });
});
