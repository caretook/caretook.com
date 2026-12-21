import type { DeviceRoute } from "../../../../test/device";

import { consents } from "@caretook/data/i18n";
import { ATTESTATION_TEXT, CONSENT_TEXT } from "@caretook/data/schema";
import { useEffect } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { OTHER_USER, sessionOf, switchSession } from "../../app/settings/account/sessionWorld";
import { TEST_USER } from "../../../../test/fixtures";
import { found } from "../../../../test/found";
import { shortHold } from "../../../../test/holdTimers";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { authMessages } from "~/lib/auth/authMessages";
import { HOLD_MS } from "~/lib/core/useHold";
import { applyLanguage } from "~/lib/i18n/language";
import { serverText } from "@caretook/data/i18n/server";
import { inviteView, invitedLine, LINK_APPROVAL_NOTE, roleMeaning } from "./invitePage";
import * as invite from "./route";
import * as signOutRoute from "../../sign-out";
import { labelled } from "../../../../test/required";
import { LEGAL_REQUIRED_MESSAGE } from "@caretook/data/domain";

// `/invite/:token` (invites.mjs's screen steps 5 to 8, 10 and 11, on the test
// device): what each invite state says (and that an unusable one names
// nobody), the sign-up form (an email invite's address locked, a link's open
// and undeclinable), the consent form, the wrong-account view, Decline and
// its Undo.
// The server's side (a token's state after resend, revoke and expiry, the
// account `invite.signUp` makes, consent recorded, the member joined) is
// packages/api/src/invites.int.test.ts's and joinRequests.int.test.ts's; the
// emails and the whole sign-up through to the synced timeline are
// invites.mjs's steps 5 and 10.

const TOKEN = "tok-AbC123_xyz";
const PATH = `/invite/${TOKEN}`;
/** Sign-in, and back to the invite. */
const SIGN_IN = `/sign-in?redirectTo=${encodeURIComponent(PATH)}`;
const stubPage = (title: string) => ({
  default: () => (
    <main>
      <h1>{title}</h1>
    </main>
  ),
});
const ROUTES: DeviceRoute[] = [
  { path: "/invite/:token", module: invite },
  { path: "/verify-email", module: stubPage("Confirm your email") },
  { path: "/sign-in", module: stubPage("Sign in") },
  { path: "/sign-out", module: signOutRoute },
  { path: "/app", id: "home", module: stubPage("Your care groups") },
  { path: "/passkey-offer", module: stubPage("Set up a passkey") },
];

const emailInvite = {
  state: "usable",
  kind: "email",
  role: "caretaker",
  email: "avery.invited@example.com",
  groupName: "Grandma Edie",
  inviterName: "Sam Okafor",
  expiresAt: "2026-11-27T12:00:00Z",
} as const;
const linkInvite = { ...emailInvite, kind: "link", role: "viewer", email: null } as const;

type Api = Record<string, (input: unknown) => unknown>;
const sessionFor = (email: string) => ({
  user: { id: `id of ${email}`, email, name: "Someone" },
  session: {},
});
const signedIn = (email: string): Api => ({ "/api/auth/get-session": () => sessionFor(email) });

const signedOut: Api = { "/api/auth/get-session": () => null };

/** The page; signed out unless `api` answers who is signed in. */
const open = (api: Api) =>
  renderWithDevice({ route: ROUTES, url: PATH, role: null, api: { ...signedOut, ...api } });
const heading = () => page.getByRole("heading", { level: 1 });
const field = (label: string) => page.getByLabelText(labelled(label));
const legalBox = () => page.getByRole("checkbox", { name: /18 or older/ });
const form = (name: string) => document.querySelector<HTMLFormElement>(`[data-invite-form="${name}"]`);

const fillSignUp = async (password = "a long fictional passphrase", confirm = password) => {
  await userEvent.fill(field("Your name"), "Avery Invited");
  await userEvent.fill(field("Password"), password);
  await userEvent.fill(field("Password again"), confirm);
  await userEvent.click(legalBox());
};

// The answered button's hold, shortened: only its own test (held timers) says how long it lasts.
beforeEach(() => shortHold(HOLD_MS));

describe("an invite that can't be used", () => {
  // Every state's own words are invitePage.test.ts's; two states show the page wires them.
  const CLOSED = [{ state: "expired", kind: "link" }, { state: "unavailable" }] as const;
  const closedTitle = (preview: (typeof CLOSED)[number]) => {
    const view = inviteView(preview, null);
    return view.view === "closed" ? view.title : "";
  };

  test("each state says why in its own words, with no form", async () => {
    for (const preview of CLOSED) {
      const device = await open({ "invite.preview": () => preview });
      await expect.element(heading()).toHaveTextContent(closedTitle(preview));
      expect(document.querySelector<HTMLElement>("[data-invite-state]")?.dataset.inviteState).toBe(
        preview.state,
      );
      expect(document.querySelector("[data-invite-form]")).toBeNull();
      expect(document.querySelector("main")?.textContent).not.toMatch(/Grandma|Sam Okafor|example\.com/);
      await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
      await device.screen.unmount();
    }
  });

  test("a token the server calls malformed is not valid", async () => {
    await open({
      "invite.preview": () =>
        Response.json(
          { json: { defined: false, code: "BAD_REQUEST", status: 400, message: "Bad", data: {} }, meta: [] },
          { status: 400 },
        ),
    });
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-invite-state]")?.dataset.inviteState)
      .toBe("notFound");
  });

  test("signed in, the link goes to Caretook instead", async () => {
    await open({
      "invite.preview": () => ({ state: "expired", kind: "email" }),
      ...signedIn("a@example.com"),
    });
    await expect.element(page.getByRole("link", { name: "Go to Caretook" })).toHaveAttribute("href", "/app");
  });

  test("offline, it says it couldn't reach Caretook and offers Try again", async () => {
    await open({});
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect.element(page.getByRole("link", { name: "Try again" })).toHaveAttribute("href", PATH);
  });

  test("who is signed in unknown, a usable invite offers Try again, never the signed-out form", async () => {
    let failing = true;
    await open({
      "invite.preview": () => emailInvite,
      "/api/auth/get-session": () =>
        failing ? Response.json({}, { status: 503 }) : sessionFor(emailInvite.email),
    });
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    failing = false;
    await userEvent.click(page.getByRole("link", { name: "Try again" }));
    await found(() => form("accept"));
  });
});

test("a usable invite, signed out, links to the help page in a new tab; an expired one doesn't", async () => {
  const link = () => document.querySelector("[data-invite-help]");
  for (const preview of [emailInvite, linkInvite]) {
    const device = await open({ "invite.preview": () => preview });
    const help = await found(link);
    expect(help.getAttribute("href")).toBe(`${HELP_SITE}${HELP_PAGES.invited}`);
    expect(help.getAttribute("target")).toBe("_blank");
    await device.screen.unmount();
  }
  await open({ "invite.preview": () => ({ state: "expired", kind: "email" }) });
  await found(() => document.querySelector("[data-invite-state]"));
  expect(link()).toBeNull();
});

describe("an email invite, signed out", () => {
  test("Create account makes the account through invite.signUp, signs in, and comes back to the invite", async () => {
    const calls = apiCalls();
    let session: { user: { email: string; name: string }; session: object } | null = null;
    const device = await open(
      calls.record({
        "invite.preview": () => emailInvite,
        "invite.signUp": () => ({ verified: true }),
        "/api/auth/get-session": () => session,
        "/api/auth/sign-in/email": () => {
          session = { user: { email: emailInvite.email, name: "Avery Invited" }, session: {} };
          return { user: { email: emailInvite.email } };
        },
      }),
    );
    await fillSignUp();
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    await expect.poll(() => calls.of("/api/auth/sign-in/email").length).toBe(1);
    expect(calls.of("invite.signUp")).toEqual([
      {
        token: TOKEN,
        name: "Avery Invited",
        email: "avery.invited@example.com",
        password: "a long fictional passphrase",
        legal: true,
        forNobody: true,
      },
    ]);
    expect(calls.of("/api/auth/sign-in/email")).toEqual([
      { email: "avery.invited@example.com", password: "a long fictional passphrase" },
    ]);
    // A changed URL is what tells a password manager the sign-up worked (B-666).
    await expect.poll(device.location).toBe(`${PATH}?signedUp=1`);
    // What the member sees next is still the invite's consent step.
    await expect.poll(() => form("accept")).not.toBeNull();
    expect(form("signUp")).toBeNull();
  });

  // B-3117: a sign-up here is a sign-in without a passkey, so joining goes on
  // through the passkey offer; someone who signed in to get here passed it then
  // (the signed-in tests below land on /app directly).
  test("joining right after Create account goes on through the passkey offer", async () => {
    let session: { user: { email: string; name: string }; session: object } | null = null;
    const device = await open({
      "invite.preview": () => emailInvite,
      "invite.signUp": () => ({ verified: true }),
      "invite.accept": () => ({ groupId: "g", status: "requested" }),
      "/api/auth/get-session": () => session,
      "/api/auth/sign-in/email": () => {
        session = { user: { email: emailInvite.email, name: "Avery Invited" }, session: {} };
        return { user: { email: emailInvite.email } };
      },
    });
    await fillSignUp();
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    await found(() => form("accept"));
    await userEvent.click(page.getByLabelText(labelled(CONSENT_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Join the care group" }));
    await expect.poll(device.location).toBe("/passkey-offer");
  });

  test("names the group, the inviter and the role, with the invite's address locked; refused on the form, keeping what was typed: the box unticked, passwords that differ, the server's no", async () => {
    const calls = apiCalls();
    await open(
      calls.record({
        "invite.preview": () => emailInvite,
        "invite.signUp": () => refusal("careGroupInviteService:unusable"),
      }),
    );
    await expect.element(heading()).toHaveTextContent("Join Grandma Edie's care group");
    await expect.element(page.getByText(invitedLine(emailInvite))).toBeVisible();
    await expect.element(page.getByText(String(roleMeaning("caretaker")))).toBeVisible();
    const email = field("Email");
    await expect.element(email).toHaveValue("avery.invited@example.com");
    await expect.element(email).toHaveAttribute("readonly");
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
    expect(form("decline")).not.toBeNull();
    // A password manager can read the form: username, new password, one form, a real submit (B-666).
    await expect.element(email).toHaveAttribute("autocomplete", "username");
    await expect.element(field("Password")).toHaveAttribute("autocomplete", "new-password");
    await expect.element(field("Password again")).toHaveAttribute("autocomplete", "new-password");
    const signUp = form("signUp");
    for (const name of ["email", "password", "confirm"]) {
      expect(signUp?.querySelector(`input[name="${name}"]`)).not.toBeNull();
    }
    expect(signUp?.querySelector('button[type="submit"]')).toBe(
      page.getByRole("button", { name: "Create account" }).element(),
    );

    await userEvent.fill(field("Your name"), "Avery Invited");
    await userEvent.fill(field("Password"), "a long fictional passphrase");
    await userEvent.fill(field("Password again"), "a different passphrase");
    await expect.element(legalBox()).not.toBeChecked();
    expect(document.querySelector<HTMLInputElement>("[data-legal-box]")?.validity.valueMissing).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    expect(calls.of("invite.signUp")).toEqual([]);
    for (const [name, href] of [
      ["Terms", "/terms"],
      ["Privacy Policy", "/privacy"],
      ["Consumer Health Data Privacy Policy", "/health-data-privacy"],
    ] as const) {
      const link = page.getByRole("link", { name, exact: true });
      await expect.element(link).toHaveAttribute("href", href);
      await expect.element(link).toHaveAttribute("target", "_blank");
    }
    await expect.element(field("Your name")).toHaveValue("Avery Invited");

    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(calls.of("invite.signUp")).toEqual([]);

    await userEvent.fill(field("Password again"), "a long fictional passphrase");
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    await expect.poll(() => calls.of("invite.signUp").length).toBe(1);
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(field("Your name")).toHaveValue("Avery Invited");
  });
});

describe("a link invite, signed out", () => {
  test("takes any address, and has no Decline", async () => {
    await open({ "invite.preview": () => linkInvite });
    await expect.element(heading()).toHaveTextContent("Join Grandma Edie's care group");
    await expect.element(page.getByText("Sam Okafor invited you to join as a viewer.")).toBeVisible();
    await expect.element(field("Email")).toHaveValue("");
    await expect.element(field("Email")).not.toHaveAttribute("readonly");
    await expect.element(field("Email")).toHaveAccessibleDescription();
    expect(form("decline")).toBeNull();
  });

  test("an account that isn't confirmed yet waits at /verify-email, with the invite as where to go on", async () => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        "invite.preview": () => linkInvite,
        "invite.signUp": () => ({ verified: false }),
        "/api/auth/send-verification-email": () => ({ status: true }),
      }),
    );
    await userEvent.fill(field("Email"), "joiner@example.com");
    await fillSignUp();
    await userEvent.click(page.getByRole("button", { name: "Create account" }));
    await expect.poll(device.location).toMatch(/^\/verify-email\?email=joiner%40example\.com/);
    expect(device.location()).toContain(encodeURIComponent(PATH));
    expect(calls.of("/api/auth/send-verification-email")).toEqual([
      { email: "joiner@example.com", callbackURL: PATH },
    ]);
    expect(calls.of("/api/auth/sign-in/email")).toEqual([]);
  });
});

describe("the consent form", () => {
  test("an email invite: the inviter's confirmation and the consent, then Join", async () => {
    await open({ "invite.preview": () => emailInvite, ...signedIn("Avery.Invited@example.com") });
    await expect.element(heading()).toHaveTextContent("Join Grandma Edie's care group");
    const consent = form("accept")!;
    expect(consent.querySelector("ul")).toBeNull();
    expect(consent.textContent).toContain(ATTESTATION_TEXT);
    await expect.element(page.getByLabelText(labelled(CONSENT_TEXT))).not.toBeChecked();
    await expect.element(page.getByRole("button", { name: "Join the care group" })).toBeVisible();
    expect(form("signUp")).toBeNull();
    expect(form("decline")).not.toBeNull();
  });

  test("a link, for any account: it says a request waits for approval, and asking goes home with the consent", async () => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        "invite.preview": () => linkInvite,
        "invite.accept": () => ({ groupId: "g", status: "requested" }),
        ...signedIn("existing@example.com"),
      }),
    );
    await expect.element(page.getByRole("button", { name: "Ask to join" })).toBeVisible();
    const accept = await found(() => form("accept"));
    expect(accept.textContent).toContain(LINK_APPROVAL_NOTE);
    expect(accept.textContent).not.toContain(ATTESTATION_TEXT);
    expect(form("decline")).toBeNull();
    await userEvent.click(page.getByLabelText(labelled(CONSENT_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Ask to join" }));
    await expect.poll(device.location).toBe("/app");
    expect(calls.of("invite.accept")).toEqual([{ token: TOKEN, consent: true }]);
  });

  test("an account with a current acceptance isn't shown the legal box", async () => {
    await open({
      "invite.preview": () => emailInvite,
      "invite.legalNeeded": () => ({ needed: false }),
      ...signedIn(emailInvite.email),
    });
    await found(() => form("accept"));
    expect(document.querySelector("[data-legal-box]")).toBeNull();
  });

  test.each([
    ["an email invite", emailInvite, "Join the care group"],
    ["a link", linkInvite, "Ask to join"],
  ] as const)("%s: an account without one must tick the box, and it's sent", async (_, preview, button) => {
    const calls = apiCalls();
    const device = await open(
      calls.record({
        "invite.preview": () => preview,
        "invite.legalNeeded": () => ({ needed: true }),
        "invite.accept": () => ({ groupId: "g", status: "requested" }),
        ...signedIn(emailInvite.email),
      }),
    );
    await expect.element(legalBox()).not.toBeChecked();
    await userEvent.click(page.getByLabelText(labelled(CONSENT_TEXT)));
    await userEvent.click(page.getByRole("button", { name: button }));
    expect(calls.of("invite.accept")).toEqual([]);
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: button }));
    await expect.poll(device.location).toBe("/app");
    expect(calls.of("invite.accept")).toEqual([{ token: TOKEN, consent: true, legal: true }]);
  });

  test("a server that still asks brings the box up, keeping the consent tick", async () => {
    const calls = apiCalls();
    let refused = false;
    const device = await open(
      calls.record({
        "invite.preview": () => linkInvite,
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.accept": () => {
          if (refused) return { groupId: "g", status: "requested" };
          refused = true;
          return refusal("careGroupInviteService:legalRequired");
        },
        ...signedIn("anyone@example.com"),
      }),
    );
    await userEvent.click(page.getByLabelText(labelled(CONSENT_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Ask to join" }));
    await expect.element(legalBox()).toBeVisible();
    await expect.element(page.getByText(LEGAL_REQUIRED_MESSAGE)).toBeVisible();
    await expect.element(page.getByLabelText(labelled(CONSENT_TEXT))).toBeChecked();
    await userEvent.click(legalBox());
    await userEvent.click(page.getByRole("button", { name: "Ask to join" }));
    await expect.poll(device.location).toBe("/app");
    expect(calls.of("invite.accept").at(-1)).toEqual({ token: TOKEN, consent: true, legal: true });
  });

  test("a refusal is shown on the form; a session that ended meanwhile goes to sign-in and back to the invite", async () => {
    let ended = false;
    const device = await open({
      "invite.preview": () => emailInvite,
      "invite.accept": () =>
        ended
          ? Response.json(
              {
                json: { defined: false, code: "UNAUTHORIZED", status: 401, message: "No", data: {} },
                meta: [],
              },
              { status: 401 },
            )
          : refusal("careGroupInviteService:unusable"),
      ...signedIn(emailInvite.email),
    });
    await userEvent.click(page.getByLabelText(labelled(CONSENT_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Join the care group" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    ended = true;
    await userEvent.click(page.getByRole("button", { name: "Join the care group" }));
    await expect.poll(device.location).toBe(SIGN_IN);
  });
});

describe("a declined invite's Undo", () => {
  const DECLINED = () => ({ state: "declined" });
  const ours = { ...emailInvite, email: TEST_USER.email };
  const button = (name: string) => page.getByRole("button", { name });
  const undo = () => userEvent.click(button("Undo"));
  const signedInAs = ({ email }: { email: string }) => page.getByText(`You're signed in as ${email}.`);
  const closedPage = () => document.querySelector('[data-invite-state="declined"]');

  /** The declined invite, as the server has it: Decline and Undo change it. */
  const opened = async ({
    user = null,
    declined = true,
    api = {},
  }: { user?: typeof TEST_USER | null; declined?: boolean; api?: Api } = {}) => {
    const calls = apiCalls();
    const world = { declined, session: user && sessionOf(user) };
    const device = await open(
      calls.record({
        "invite.preview": () => (world.declined ? DECLINED() : ours),
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.decline": () => ((world.declined = true), { ok: true }),
        "invite.undoDecline": () => ((world.declined = false), { ok: true }),
        "/api/auth/get-session": () => world.session,
        ...api,
      }),
    );
    return { calls, device, world };
  };
  /** The same, declined here. */
  const justDeclined = async (options: Parameters<typeof opened>[0] = {}) => {
    const world = await opened({ ...options, declined: false });
    await userEvent.click(button("Decline invitation"));
    await expect.element(page.getByRole("status")).toBeVisible();
    return world;
  };

  test("right after Decline, signed out: it says so with Undo and Sign in, names nobody, and the sign-up form is back", async () => {
    const { calls } = await justDeclined();
    expect(calls.of("invite.decline")).toEqual([{ token: TOKEN, forNobody: true }]);
    expect(form("undoDecline")).not.toBeNull();
    expect(form("signUp")).toBeNull();
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
    await undo();
    await expect.element(button("Create account")).toBeVisible();
    expect(form("decline")).not.toBeNull();
    expect(calls.of("invite.undoDecline")).toEqual([{ token: TOKEN, forNobody: true }]);
  });

  test("opened later, signed in: it names whom the page was shown to, and the consent form is back", async () => {
    const { calls } = await opened({ user: TEST_USER });
    await expect.element(page.getByRole("link", { name: "Go to Caretook" })).toHaveAttribute("href", "/app");
    await undo();
    await found(() => form("accept"));
    expect(calls.of("invite.undoDecline")).toEqual([{ token: TOKEN, forUser: TEST_USER.id }]);
  });

  test("refused, the reason shows and the page stays, right after Decline and opened later", async () => {
    const api = { "invite.undoDecline": () => refusal("careGroupInviteService:unusable") };
    const later = await opened({ api });
    await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
    await undo();
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(closedPage()).not.toBeNull();
    await expect.element(button("Undo")).toBeEnabled();
    await later.device.screen.unmount();

    await justDeclined({ api });
    await undo();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(page.getByRole("status")).toBeVisible();
    expect(closedPage()).toBeNull();
    await expect.element(button("Undo")).toBeEnabled();
  });

  test.each([
    ["right after Decline", justDeclined],
    ["opened later", opened],
  ])("someone else signed in since, %s: nothing is undone, and the page says who", async (_, start) => {
    const { calls, world } = await start({ user: TEST_USER });
    await expect.element(page.getByRole("link", { name: "Go to Caretook" })).toHaveAttribute("href", "/app");
    await expect.element(signedInAs(TEST_USER)).toBeVisible();
    await expect.element(button("Undo")).toBeEnabled();
    world.session = sessionOf(OTHER_USER);
    await undo();
    await expect.element(signedInAs(OTHER_USER)).toBeVisible();
    expect(closedPage()).not.toBeNull();
    expect(calls.of("invite.undoDecline")).toEqual([]);
  });

  test("a double press on Decline declines once and undoes nothing: the button stays for the rest of it", async () => {
    // The hold's timer waits for `release`, so a slow machine can't outlast it.
    const held: (() => void)[] = [];
    const setTimer = window.setTimeout.bind(window);
    const timers = vi.spyOn(window, "setTimeout");
    onTestFinished(() => timers.mockRestore());
    timers.mockImplementation(((run: () => void, ms?: number, ...args: unknown[]) =>
      ms === HOLD_MS ? held.push(run) + 99_999_000 : setTimer(run, ms, ...args)) as typeof setTimeout);
    const { calls, device, world } = await opened({ declined: false });
    await userEvent.dblClick(button("Decline invitation"));
    await expect.poll(() => world.declined).toBe(true);
    await device.settle();
    await expect.element(button("Decline invitation")).toBeDisabled();
    expect(form("undoDecline")).toBeNull();
    held.splice(0).forEach((run) => run());
    await expect.element(button("Undo")).toBeEnabled();
    expect(calls.of("invite.decline")).toHaveLength(1);
    expect(calls.of("invite.undoDecline")).toEqual([]);
  });
});

describe("an email invite, signed in as someone else", () => {
  test("says it's for another address, offers no Join, leads to the app, and signs out back to the invite", async () => {
    await open({ "invite.preview": () => emailInvite, ...signedIn("existing@example.com") });
    await expect.element(page.getByText("existing@example.com")).toBeVisible();
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    await expect.element(page.getByRole("link", { name: "Go to Caretook" })).toHaveAttribute("href", "/app");
    const signOut = page.getByRole("button", { name: "Sign out" }).element().closest("form")!;
    expect(signOut.getAttribute("action")).toBe("/sign-out");
    expect(signOut.querySelector<HTMLInputElement>('input[name="redirectTo"]')?.value).toBe(PATH);
    expect(signOut.querySelector<HTMLInputElement>('input[name="userId"]')?.value).toBe(
      "id of existing@example.com",
    );
  });

  describe("on a stale tab, someone else signed in since", () => {
    const FIRST = "first@example.com";
    /** The stale page with the real /sign-out: `second`'s session and copy are the device's now. */
    const pressed = async (second: string) => {
      const calls = apiCalls();
      let email = FIRST;
      const device = await open(
        calls.record({
          "invite.preview": () => emailInvite,
          "/api/auth/get-session": () => signedIn(email)["/api/auth/get-session"]!(null),
          "/api/auth/sign-out": () => ({ success: true }),
        }),
      );
      const owner = localStorage.getItem("caretook:sync-owner");
      onTestFinished(() => {
        if (owner === null) localStorage.removeItem("caretook:sync-owner");
        else localStorage.setItem("caretook:sync-owner", owner);
      });
      const button = page.getByRole("button", { name: "Sign out" });
      await expect.element(button).toBeVisible();
      email = second;
      localStorage.setItem("caretook:sync-owner", `id of ${second}`);
      await userEvent.click(button);
      return { calls, device };
    };
    const untouched = async ({ calls, device }: Awaited<ReturnType<typeof pressed>>, second: string) => {
      await expect.poll(device.location).toBe(PATH);
      expect(calls.of("/api/auth/sign-out")).toEqual([]);
      expect(localStorage.getItem("caretook:sync-owner")).toBe(`id of ${second}`);
    };

    test("the page stays on the invite, says who is signed in now, and their session stays", async () => {
      const world = await pressed("second@example.com");
      await expect.element(page.getByText("second@example.com")).toBeVisible();
      await expect.element(page.getByText(FIRST)).not.toBeInTheDocument();
      await untouched(world, "second@example.com");
    });

    test("the invite theirs, joining says whose account it would be", async () => {
      const world = await pressed(emailInvite.email);
      await expect.element(page.getByText(`You're signed in as ${emailInvite.email}.`)).toBeVisible();
      expect(form("accept")).not.toBeNull();
      await untouched(world, emailInvite.email);
    });
  });
});

describe("Join and Decline on a stale tab, the session not the shown person's any more", () => {
  const consentBox = () => page.getByLabelText(labelled(CONSENT_TEXT));
  const legalTick = () => document.querySelector<HTMLInputElement>("[data-legal-box]");
  const ours = { ...emailInvite, email: TEST_USER.email };
  const JOIN = "Join the care group";
  const ASK = "Ask to join";
  const DECLINE = "Decline invitation";
  const press = (name: string) => userEvent.click(page.getByRole("button", { name }));

  /** The invite as the test user sees it; `session` is the cookie's from then on. */
  const opened = async (preview: typeof emailInvite | typeof linkInvite | typeof ours, api: Api = {}) => {
    const calls = apiCalls();
    const world = { session: sessionOf(TEST_USER) as ReturnType<typeof sessionOf> | null };
    const device = await open(
      calls.record({
        "invite.preview": () => preview,
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.accept": () => ({ groupId: "g", status: "requested" }),
        "invite.decline": () => ({ ok: true }),
        "/api/auth/get-session": () => world.session,
        ...api,
      }),
    );
    await found(() => form("accept"));
    return { calls, device, world };
  };
  const untouched = ({ calls, device }: Awaited<ReturnType<typeof opened>>) => {
    expect(calls.of("invite.accept")).toEqual([]);
    expect(calls.of("invite.decline")).toEqual([]);
    expect(device.location()).toBe(PATH);
  };

  test("Join on an email invite names the shown person: refused, the page says whose account it is", async () => {
    const world = await opened(ours);
    await userEvent.click(consentBox());
    const { refused } = switchSession();
    await press(JOIN);
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    expect(refused).toContain("invite.accept");
    untouched(world);
  });

  test("a link's consent is never the next person's: their form is their own, with nothing ticked", async () => {
    const world = await opened(linkInvite, { "invite.legalNeeded": () => ({ needed: true }) });
    await userEvent.click(consentBox());
    await userEvent.click(legalBox());
    const { refused } = switchSession();
    await press(ASK);
    await expect.element(page.getByText(`You're signed in as ${OTHER_USER.email}.`)).toBeVisible();
    await expect.element(consentBox()).not.toBeChecked();
    expect(legalTick()?.checked).toBe(false);
    expect(refused).toContain("invite.accept");
    untouched(world);

    // Theirs to give: now it names them.
    await userEvent.click(consentBox());
    await userEvent.click(legalBox());
    await press(ASK);
    await expect.poll(world.device.location).toBe("/app");
    expect(world.calls.of("invite.accept")).toEqual([{ token: TOKEN, consent: true, legal: true }]);
  });

  test("Join refused with no word of who is signed in says so, keeps the form and joins nobody", async () => {
    const world = await opened(linkInvite);
    await userEvent.click(consentBox());
    switchSession({ answered: 0 });
    await press(ASK);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect.element(consentBox()).toBeChecked();
    untouched(world);
  });

  test("Decline keeps the invite, and the page says whose account it is", async () => {
    const world = await opened(ours);
    const { refused } = switchSession();
    await press(DECLINE);
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    // Not sent at all: the page asks whose session it is first.
    expect(refused).not.toContain("invite.decline");
    untouched(world);
  });

  test("Decline with no word of who is signed in says so, and keeps the invite", async () => {
    const world = await opened(ours);
    switchSession({ answered: 0 });
    await press(DECLINE);
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    expect(form("decline")).not.toBeNull();
    untouched(world);
  });

  test("signed out since, Decline shows the signed-out page, where it still works", async () => {
    const world = await opened(ours);
    world.world.session = null;
    await press(DECLINE);
    await found(() => form("signUp"));
    untouched(world);
    await press(DECLINE);
    await expect.element(page.getByRole("status")).toBeVisible();
    expect(world.calls.of("invite.decline")).toEqual([{ token: TOKEN, forNobody: true }]);
  });

  test("someone signed in since the signed-out page: Decline keeps the invite and says who", async () => {
    const calls = apiCalls();
    let session: ReturnType<typeof sessionOf> | null = null;
    await open(
      calls.record({
        "invite.preview": () => emailInvite,
        "invite.decline": () => ({ ok: true }),
        "/api/auth/get-session": () => session,
      }),
    );
    await found(() => form("signUp"));
    session = sessionOf(OTHER_USER);
    await press(DECLINE);
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    expect(calls.of("invite.decline")).toEqual([]);
  });

  test("a switch between the page's check and the server's: a refused Decline says who is signed in", async () => {
    const world = await opened(ours, {
      "invite.decline": () => {
        world.world.session = sessionOf(OTHER_USER);
        return refusal("permissions:unauthenticated");
      },
    });
    await press(DECLINE);
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    expect(world.calls.of("invite.decline")).toEqual([{ token: TOKEN, forUser: TEST_USER.id }]);
    expect(document.querySelector("[data-invite-form]")).toBeNull();
    await expect.element(page.getByRole("status")).not.toBeInTheDocument();
  });

  describe("a sign-in between the signed-out page's check and the server's", () => {
    /** Decline pressed; by the time the call reaches the server, someone is signed in, and it answers as it would. */
    const declined = async (onCall: (world: { session: unknown }) => void) => {
      const calls = apiCalls();
      const world = { session: null as unknown };
      const done = { declined: false };
      const device = await open(
        calls.record({
          "invite.preview": () => emailInvite,
          "invite.decline": (input) => {
            onCall(world);
            if ((input as { forNobody?: true }).forNobody) return refusal("permissions:unauthenticated");
            done.declined = true;
            return { ok: true };
          },
          "/api/auth/get-session": () => world.session,
        }),
      );
      await found(() => form("signUp"));
      const asked = calls.of("/api/auth/get-session").length;
      await press(DECLINE);
      return { calls, device, done, asked };
    };
    const kept = async ({ calls, device, done }: Awaited<ReturnType<typeof declined>>) => {
      expect(calls.of("invite.decline")).toEqual([{ token: TOKEN, forNobody: true }]);
      expect(done.declined).toBe(false);
      expect(device.location()).toBe(PATH);
      await expect.element(page.getByRole("status")).not.toBeInTheDocument();
    };

    test("the refused Decline keeps the invite and says who is signed in", async () => {
      const world = await declined((now) => (now.session = sessionOf(OTHER_USER)));
      await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
      expect(document.querySelector("[data-invite-form]")).toBeNull();
      await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
      await kept(world);
    });

    test("with no word of who is signed in, it says so and keeps the invite", async () => {
      const world = await declined(() => void switchSession({ answered: 0 }));
      await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
      expect(form("decline")).not.toBeNull();
      await kept(world);
    });

    test("signed out again by the next question: the page loads again, with no error", async () => {
      const world = await declined(() => undefined);
      // Before the call, after it, and the page's own.
      await expect
        .poll(() => world.calls.of("/api/auth/get-session").length)
        .toBeGreaterThanOrEqual(world.asked + 3);
      await expect.element(page.getByRole("button", { name: DECLINE })).toBeEnabled();
      expect(form("signUp")).not.toBeNull();
      await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
      await kept(world);
    });
  });
});

describe("Create account on a stale tab, someone signed in since the page was shown signed out", () => {
  const create = () => userEvent.click(page.getByRole("button", { name: "Create account" }));

  /** The signed-out page, filled in; `world.session` is the cookie's from then on. */
  const filled = async (preview: typeof emailInvite | typeof linkInvite) => {
    const calls = apiCalls();
    const world = { session: null as unknown };
    const device = await open(
      calls.record({
        "invite.preview": () => preview,
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.signUp": () => ({ verified: true }),
        "/api/auth/sign-in/email": () => {
          world.session = sessionOf({ ...TEST_USER, email: emailInvite.email });
          return { user: { email: emailInvite.email } };
        },
        "/api/auth/get-session": () => world.session,
      }),
    );
    await found(() => form("signUp"));
    if (preview.kind === "link") await userEvent.fill(field("Email"), "joiner@example.com");
    await fillSignUp();
    return { calls, device, world };
  };
  const nothingMade = ({ calls, device }: Awaited<ReturnType<typeof filled>>) => {
    expect(calls.of("invite.signUp")).toEqual([]);
    expect(calls.of("/api/auth/sign-in/email")).toEqual([]);
    expect(calls.of("/api/auth/send-verification-email")).toEqual([]);
    expect(device.location()).toBe(PATH);
  };

  const input = (name: string) => form("signUp")?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const passwords = () => ["password", "confirm"].map((name) => input(name)?.value);
  const TYPED = "a long fictional passphrase";
  /** Kept behind someone's view: what was typed, with no password. */
  const keptWithoutPassword = () => {
    expect(form("signUp")?.hidden).toBe(true);
    expect(passwords()).toEqual(["", ""]);
    expect(input("name")?.value).toBe("Avery Invited");
  };

  test("an email invite: no account, the page says who is signed in, and what was typed is there once they're out, the password asked for again", async () => {
    const world = await filled(emailInvite);
    world.world.session = sessionOf(OTHER_USER);
    await create();
    await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Create account" })).not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Decline invitation" })).not.toBeInTheDocument();
    nothingMade(world);
    keptWithoutPassword();

    // Signed out from the other tab too: the page finds nobody signed in, over the next person's device.
    const owner = localStorage.getItem("caretook:sync-owner");
    onTestFinished(() => {
      if (owner === null) localStorage.removeItem("caretook:sync-owner");
      else localStorage.setItem("caretook:sync-owner", owner);
    });
    localStorage.setItem("caretook:sync-owner", TEST_USER.id);
    world.world.session = null;
    await userEvent.click(page.getByRole("button", { name: "Sign out" }));
    await expect.element(field("Your name")).toHaveValue("Avery Invited");
    expect(passwords()).toEqual(["", ""]);
    await expect.element(legalBox()).toBeChecked();
    await create();
    expect(input("password")?.validity.valueMissing).toBe(true);
    expect(document.activeElement).toBe(input("password"));
    nothingMade(world);
    await userEvent.fill(field("Password"), TYPED);
    await userEvent.fill(field("Password again"), TYPED);

    // A sign-up that goes through takes the form away for good.
    await create();
    await expect.poll(world.device.location).toBe(`${PATH}?signedUp=1`);
    await found(() => form("accept"));
    expect(form("signUp")).toBeNull();
  });

  test("a link: no account, and joining says whose it would be", async () => {
    const world = await filled(linkInvite);
    world.world.session = sessionOf(OTHER_USER);
    await create();
    await expect.element(page.getByText(`You're signed in as ${OTHER_USER.email}.`)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Ask to join" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Create account" })).not.toBeInTheDocument();
    keptWithoutPassword();
    expect(input("email")?.value).toBe("joiner@example.com");
    nothingMade(world);
  });

  test("no word of who is signed in: no account, and the form says so as it stands", async () => {
    const world = await filled(emailInvite);
    switchSession({ answered: 0 });
    await create();
    await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
    await expect.element(field("Your name")).toHaveValue("Avery Invited");
    expect(passwords()).toEqual([TYPED, TYPED]);
    nothingMade(world);
  });
});

describe("Create account, someone signed in between the page's check and the server's", () => {
  const TYPED = "a long fictional passphrase";
  const create = () => userEvent.click(page.getByRole("button", { name: "Create account" }));
  const input = (name: string) => form("signUp")?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const typedAnywhere = () =>
    [...document.querySelectorAll("input")].some((control) => control.value === TYPED);
  const unauthorized = () =>
    Response.json({ code: "UNAUTHORIZED", message: "Unauthorized" }, { status: 401 });
  let opened = 0;

  type World = { session: unknown; signedIn: boolean; made: boolean; replaced: boolean };
  /**
   * The signed-out page, filled in and sent. `at` runs as the sign-up or the
   * sign-in reaches the server, which answers as it would: one that names
   * nobody is refused when `world.signedIn`. An invite of its own each time.
   */
  const sent = async (
    preview: typeof emailInvite | typeof linkInvite,
    at: { signUp?: (world: World) => void; signIn?: (world: World) => unknown },
  ) => {
    const path = `/invite/tok-between_${++opened}`;
    const calls = apiCalls();
    const world: World = { session: null, signedIn: false, made: false, replaced: false };
    const alerts: string[] = [];
    let naming: string | null = null;
    const device = await renderWithDevice({
      route: ROUTES,
      url: path,
      role: null,
      api: calls.record({
        "invite.preview": () => preview,
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.signUp": (asked) => {
          at.signUp?.(world);
          if (world.signedIn && (asked as { forNobody?: true }).forNobody)
            return refusal("permissions:unauthenticated");
          world.made = true;
          return { verified: preview.kind === "email" };
        },
        "/api/auth/sign-in/email": () => {
          const answer = at.signIn?.(world);
          if (answer) return answer;
          if (world.signedIn && naming === "nobody") return unauthorized();
          world.replaced = true;
          world.session = sessionOf({ ...TEST_USER, email: emailInvite.email });
          return { user: { email: emailInvite.email } };
        },
        "/api/auth/send-verification-email": () => ({ status: true }),
        "/api/auth/sign-out": () => {
          world.session = null;
          return { success: true };
        },
        "/api/auth/get-session": () =>
          world.session instanceof Response ? world.session.clone() : world.session,
      }),
    });
    const answer = window.fetch.bind(window);
    window.fetch = (asked, init) => {
      const request = asked instanceof Request ? asked : new Request(asked, init);
      if (new URL(request.url).pathname === "/api/auth/sign-in/email")
        naming = request.headers.get("x-caretook-user");
      return answer(asked, init);
    };
    await found(() => form("signUp"));
    if (preview.kind === "link") await userEvent.fill(field("Email"), "joiner@example.com");
    await fillSignUp();
    const watch = new MutationObserver(() => {
      for (const alert of document.querySelectorAll('[role="alert"]')) alerts.push(alert.textContent);
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    onTestFinished(() => watch.disconnect());
    await create();
    return { calls, device, world, alerts, path };
  };
  const other = (world: World) => {
    world.signedIn = true;
    world.session = sessionOf(OTHER_USER);
  };
  const noCreate = () =>
    expect.element(page.getByRole("button", { name: "Create account" })).not.toBeInTheDocument();
  /** The form has the same link, so what only this view has first. */
  const readyLink = async (path: string) => {
    await found(() => document.querySelector("[data-account-made]"));
    await expect
      .element(page.getByRole("link", { name: "Sign in" }))
      .toHaveAttribute("href", `/sign-in?redirectTo=${encodeURIComponent(path)}`);
  };

  describe("at the sign-up", () => {
    test.each([
      ["an email invite", emailInvite, OTHER_USER.email],
      ["a link", linkInvite, `You're signed in as ${OTHER_USER.email}.`],
    ] as const)("%s: no account, and the form waits behind their view", async (_, preview, said) => {
      const { calls, device, world, alerts, path } = await sent(preview, { signUp: other });
      await expect.element(page.getByText(said)).toBeVisible();
      await noCreate();
      expect(world).toMatchObject({ made: false, replaced: false });
      expect(calls.of("/api/auth/sign-in/email")).toEqual([]);
      expect(calls.of("/api/auth/send-verification-email")).toEqual([]);
      expect(device.location()).toBe(path);
      expect(form("signUp")?.hidden).toBe(true);
      expect(input("name")?.value).toBe("Avery Invited");
      expect(typedAnywhere()).toBe(false);
      expect(alerts).toEqual([]);
    });

    test("signed out again by the next question: the form is as it was, with no error", async () => {
      const { calls, world, alerts } = await sent(emailInvite, { signUp: (now) => (now.signedIn = true) });
      await expect.poll(() => calls.of("invite.preview").length).toBeGreaterThanOrEqual(2);
      await expect.element(page.getByRole("button", { name: "Create account" })).toBeEnabled();
      await expect.element(field("Your name")).toHaveValue("Avery Invited");
      expect(world.made).toBe(false);
      expect(alerts).toEqual([]);
    });

    test("with no word of who is signed in, the page says so, with no password waiting", async () => {
      const { world } = await sent(emailInvite, {
        signUp: (now) => {
          now.signedIn = true;
          now.session = Response.json({}, { status: 503 });
        },
      });
      await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
      expect(world.made).toBe(false);
      expect(form("signUp")?.hidden).toBe(true);
      expect(typedAnywhere()).toBe(false);
    });
  });

  describe("at the sign-in, the account made", () => {
    test("their session stays, the page says who, and once they're out the account is there to sign in to", async () => {
      const { world, alerts, device, path } = await sent(emailInvite, { signIn: (now) => void other(now) });
      await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
      expect(world).toMatchObject({ made: true, replaced: false });
      expect(form("signUp")).toBeNull();
      expect(typedAnywhere()).toBe(false);
      expect(alerts).toEqual([]);
      expect(device.location()).toBe(path);

      const owner = localStorage.getItem("caretook:sync-owner");
      onTestFinished(() => {
        if (owner === null) localStorage.removeItem("caretook:sync-owner");
        else localStorage.setItem("caretook:sync-owner", owner);
      });
      localStorage.setItem("caretook:sync-owner", TEST_USER.id);
      world.session = null;
      await userEvent.click(page.getByRole("button", { name: "Sign out" }));
      await readyLink(path);
      await noCreate();
      expect(form("signUp")).toBeNull();
      expect(alerts).toEqual([]);
    });

    test("signed out again by the next question: sign in, never Create again, and no error", async () => {
      const { world, alerts, path } = await sent(emailInvite, {
        signIn: (now) => void (now.signedIn = true),
      });
      await readyLink(path);
      await noCreate();
      expect(world).toMatchObject({ made: true, replaced: false });
      expect(typedAnywhere()).toBe(false);
      expect(alerts).toEqual([]);
    });

    test("with no word of who is signed in, the page says so, with no form", async () => {
      await sent(emailInvite, {
        signIn: (now) => {
          now.signedIn = true;
          now.session = Response.json({}, { status: 503 });
        },
      });
      await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
      expect(form("signUp")).toBeNull();
      expect(typedAnywhere()).toBe(false);
    });

    test.each([
      [
        "no answer",
        () => {
          throw new TypeError("Failed to fetch");
        },
        authMessages.offline,
      ],
      ["a server error", () => Response.json({}, { status: 503 }), authMessages.failed],
    ] as const)("%s to it says so, and offers to sign in, never Create again", async (_, signIn, said) => {
      const { path } = await sent(emailInvite, { signIn });
      await expect.element(page.getByRole("alert")).toHaveTextContent(said);
      await readyLink(path);
      await noCreate();
      expect(typedAnywhere()).toBe(false);
    });
  });
});

describe("a reload with the sign-up form mounted, on screen or kept behind someone's view", () => {
  const TYPED = "a long fictional passphrase";
  const serverError = () =>
    Response.json(
      {
        json: { defined: false, code: "INTERNAL_SERVER_ERROR", status: 500, message: "Down", data: {} },
        meta: [],
      },
      { status: 500 },
    );
  const offline = () => {
    throw new TypeError("Failed to fetch");
  };
  const unanswered = () => Response.json({}, { status: 503 });
  const other = () => sessionOf(OTHER_USER);
  const nobody = () => null;

  /** Loads the page's data again, as anything in the app may. */
  let reload: () => Promise<void>;
  /** Goes to another page, as a followed link does. */
  let go: (to: string) => unknown;
  function ReloadProbe() {
    const { revalidate } = useRevalidator();
    const navigate = useNavigate();
    useEffect(() => {
      reload = revalidate;
      go = navigate;
    }, [revalidate, navigate]);
    return null;
  }
  const withReload: DeviceRoute = {
    path: "/invite/:token",
    module: {
      ...invite,
      default: (props: Parameters<typeof invite.default>[0]) => (
        <>
          <invite.default {...props} />
          <ReloadProbe />
        </>
      ),
      ErrorBoundary: () => <p data-error-page="">Something went wrong</p>,
    },
  };
  const OTHER_TOKEN = "tok-second_one";

  /** The signed-out page, filled in; `world` is what the server answers from then on. */
  const filled = async (preview: typeof emailInvite | typeof linkInvite = emailInvite) => {
    const calls = apiCalls();
    const world = {
      preview: (() => preview) as (input: unknown) => unknown,
      session: nobody as () => unknown,
    };
    const usable = () => (world.preview = () => preview);
    const device = await renderWithDevice({
      route: [withReload, ...ROUTES.slice(1)],
      url: PATH,
      role: null,
      api: calls.record({
        "invite.preview": (input) => world.preview(input),
        "invite.legalNeeded": () => ({ needed: false }),
        "invite.signUp": () => ({ verified: true }),
        "invite.decline": () => ({ ok: true }),
        "/api/auth/sign-in/email": () => {
          world.session = () => sessionOf({ ...TEST_USER, email: emailInvite.email });
          return { user: { email: emailInvite.email } };
        },
        "/api/auth/get-session": () => world.session(),
      }),
    });
    await found(() => form("signUp"));
    if (preview.kind === "link") await userEvent.fill(field("Email"), "joiner@example.com");
    await fillSignUp();
    const asked = () => calls.of("invite.preview").length;
    return { calls, device, world, usable, asked };
  };
  type Opened = Awaited<ReturnType<typeof filled>>;
  /** The link's view names them in a sentence; the email invite's, for another address, on its own. */
  const named = ({ email }: { email: string }, preview: typeof emailInvite | typeof linkInvite) =>
    page.getByText(preview.kind === "link" ? `You're signed in as ${email}.` : email);
  const create = () => userEvent.click(page.getByRole("button", { name: "Create account" }));
  /** Create account refused: someone is signed in, and the form waits behind their view. */
  const refused = async (preview: typeof emailInvite | typeof linkInvite = emailInvite) => {
    const opened = await filled(preview);
    opened.world.session = other;
    await create();
    await expect.element(named(OTHER_USER, preview)).toBeVisible();
    return opened;
  };
  const reachFor = async (opened: Opened, act: () => void) => {
    const before = opened.asked();
    await expect
      .poll(() => {
        act();
        return opened.asked();
      })
      .toBeGreaterThan(before);
  };
  /** The person comes back to this tab from another, until the page asks. */
  const comeBack = (opened: Opened) =>
    reachFor(opened, () => document.dispatchEvent(new Event("visibilitychange")));
  const tryAgain = () => userEvent.click(page.getByRole("link", { name: "Try again" }));

  const input = (name: string) => form("signUp")?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const passwords = () => ["password", "confirm"].map((name) => input(name)?.value);
  const unreached = () => expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
  const noErrorPage = () => expect(document.querySelector("[data-error-page]")).toBeNull();
  /** On screen and never hidden: everything as it was typed. */
  const asTyped = async () => {
    noErrorPage();
    await expect.element(field("Your name")).toHaveValue("Avery Invited");
    expect(passwords()).toEqual([TYPED, TYPED]);
    await expect.element(legalBox()).toBeChecked();
    expect(form("signUp")?.hidden).toBe(false);
  };
  /** Mounted, hidden, with no password. */
  const keptHidden = () => {
    noErrorPage();
    expect(form("signUp")?.hidden).toBe(true);
    expect(input("name")?.value).toBe("Avery Invited");
    expect(passwords()).toEqual(["", ""]);
  };
  /** Back on screen: everything but the passwords. */
  const askedAgain = async () => {
    await expect.element(field("Your name")).toHaveValue("Avery Invited");
    await expect.element(legalBox()).toBeChecked();
    expect(passwords()).toEqual(["", ""]);
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  };
  const nothingMade = ({ calls, device }: Opened) => {
    for (const path of ["invite.signUp", "/api/auth/sign-in/email", "/api/auth/sign-out"])
      expect(calls.of(path)).toEqual([]);
    expect(device.location()).toBe(PATH);
  };

  test("a server error on the first load is the error page's, and no word of who it is has no form", async () => {
    for (const session of [nobody, other]) {
      const device = await renderWithDevice({
        route: [withReload],
        url: PATH,
        role: null,
        api: { "invite.preview": serverError, "/api/auth/get-session": session },
      });
      await expect.poll(() => document.querySelector("[data-error-page]")).not.toBeNull();
      expect(document.querySelector("[data-invite-form]")).toBeNull();
      await device.screen.unmount();
    }
  });

  describe("a server error", () => {
    test.each([
      ["the next return to the tab", comeBack],
      ["Try again", tryAgain],
    ] as const)("with the form on screen keeps it and says so; %s asks again", async (_, again) => {
      const opened = await filled();
      opened.world.preview = serverError;
      await reload();
      await unreached();
      await asTyped();

      opened.usable();
      await again(opened);
      await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
      await asTyped();
      nothingMade(opened);
    });

    test("after a Decline refused as the session changed, the form on screen is kept", async () => {
      const opened = await filled();
      let asked = 0;
      // Decline's own question finds someone; the page's finds nobody again.
      opened.world.session = () => (asked++ === 0 ? other() : null);
      opened.world.preview = serverError;
      await userEvent.click(page.getByRole("button", { name: "Decline invitation" }));
      await unreached();
      await asTyped();
      expect(opened.calls.of("invite.decline")).toEqual([]);
      nothingMade(opened);
    });

    test("as a refused Create account finds out who is signed in: it says who, and the form waits behind", async () => {
      const opened = await filled();
      opened.world.session = other;
      opened.world.preview = serverError;
      await create();
      await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
      await unreached();
      keptHidden();

      opened.usable();
      opened.world.session = nobody;
      await comeBack(opened);
      await askedAgain();
      nothingMade(opened);
    });

    test("with the form kept: their view and the form stay, and the form is back once nobody is signed in", async () => {
      const opened = await refused(linkInvite);
      opened.world.preview = serverError;
      await reload();
      await unreached();
      await expect.element(page.getByText(`You're signed in as ${OTHER_USER.email}.`)).toBeVisible();
      keptHidden();
      expect(input("email")?.value).toBe("joiner@example.com");

      opened.usable();
      opened.world.session = nobody;
      await tryAgain();
      await askedAgain();
      nothingMade(opened);
    });

    test("with no word of who is signed in either: nobody's view and no form on screen", async () => {
      for (const start of [refused, filled]) {
        const opened = await start();
        opened.world.preview = serverError;
        opened.world.session = unanswered;
        await reload();
        await unreached();
        await expect.element(page.getByText(OTHER_USER.email)).not.toBeInTheDocument();
        keptHidden();
        expect(form("decline")).toBeNull();

        opened.usable();
        opened.world.session = nobody;
        await comeBack(opened);
        await askedAgain();
        nothingMade(opened);
        await opened.device.screen.unmount();
      }
    });

    test("someone else signed in by then: their view, never the first person's", async () => {
      const opened = await refused(linkInvite);
      opened.world.preview = serverError;
      opened.world.session = () => sessionOf(TEST_USER);
      await reload();
      await expect.element(named(TEST_USER, linkInvite)).toBeVisible();
      await expect.element(named(OTHER_USER, linkInvite)).not.toBeInTheDocument();
      keptHidden();
      nothingMade(opened);
    });
  });

  describe("no answer", () => {
    const NO_ANSWERS = [
      ["the invite", { preview: offline }],
      ["who is signed in", { session: unanswered }],
      ["either", { preview: offline, session: offline }],
    ] as const;

    test.each(NO_ANSWERS.slice(2))(
      "about %s, the form kept: the offline message, the form behind it",
      async (_, down) => {
        const opened = await refused();
        Object.assign(opened.world, down);
        await reload();
        await unreached();
        keptHidden();
        await expect.element(page.getByText(OTHER_USER.email)).not.toBeInTheDocument();

        opened.usable();
        opened.world.session = nobody;
        await tryAgain();
        await askedAgain();
        nothingMade(opened);
      },
    );

    test.each(NO_ANSWERS.slice(0, 2))(
      "about %s, the form on screen: hidden behind it until there is one",
      async (_, down) => {
        const opened = await filled();
        Object.assign(opened.world, down);
        await reload();
        await unreached();
        keptHidden();
        // A server error is no answer either.
        opened.world.preview = serverError;
        await comeBack(opened);
        await unreached();
        keptHidden();

        opened.usable();
        opened.world.session = nobody;
        await comeBack(opened);
        await askedAgain();
        nothingMade(opened);
      },
    );

    test("then someone signed in: their view, and the form still behind it", async () => {
      const opened = await filled();
      opened.world.preview = offline;
      await reload();
      await unreached();
      opened.usable();
      opened.world.session = other;
      await tryAgain();
      await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
      keptHidden();
      nothingMade(opened);
    });
  });

  describe("an invite that closed", () => {
    const closed = inviteView({ state: "unavailable" }, null);
    const closedTitle = closed.view === "closed" ? closed.title : "";
    const shut = () => ({ state: "unavailable" });

    test("the form kept: its own words and button, the form behind until it's usable with nobody signed in", async () => {
      const opened = await refused();
      opened.world.preview = shut;
      await reload();
      await expect.element(heading()).toHaveTextContent(closedTitle);
      await expect
        .element(page.getByRole("link", { name: "Go to Caretook" }))
        .toHaveAttribute("href", "/app");
      keptHidden();

      // Nobody signed in, still closed; then usable, but no word of who; then usable with someone.
      opened.world.session = nobody;
      await comeBack(opened);
      await expect.element(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", SIGN_IN);
      keptHidden();
      opened.usable();
      opened.world.session = unanswered;
      await comeBack(opened);
      await unreached();
      keptHidden();
      opened.world.session = other;
      await comeBack(opened);
      await expect.element(page.getByText(OTHER_USER.email)).toBeVisible();
      keptHidden();

      opened.world.session = nobody;
      await reload();
      await askedAgain();
      nothingMade(opened);
    });

    test("the form on screen: behind its words, and back once it's usable", async () => {
      const opened = await filled(linkInvite);
      opened.world.preview = shut;
      await reload();
      await expect.element(heading()).toHaveTextContent(closedTitle);
      keptHidden();
      // A server error leaves it closed, and says so.
      opened.world.preview = serverError;
      await comeBack(opened);
      await unreached();
      await expect.element(heading()).toHaveTextContent(closedTitle);
      keptHidden();

      opened.usable();
      await comeBack(opened);
      await askedAgain();
      expect(input("email")?.value).toBe("joiner@example.com");
      nothingMade(opened);
    });
  });

  test("a form kept for one invite is never another's, nor there on the way back", async () => {
    const opened = await refused();
    const { world } = opened;
    world.preview = (asked) => ((asked as { token: string }).token === TOKEN ? emailInvite : linkInvite);
    await go(`/invite/${OTHER_TOKEN}`);
    await expect.element(page.getByRole("button", { name: "Ask to join" })).toBeVisible();
    expect(form("signUp")).toBeNull();
    world.session = nobody;
    await reload();
    await expect.element(field("Your name")).toHaveValue("");
    await go(PATH);
    await expect.element(field("Email")).toHaveValue(emailInvite.email);
    await expect.element(field("Your name")).toHaveValue("");
  });

  test("a server error on another invite's first load is the error page's", async () => {
    const { world } = await filled();
    world.preview = serverError;
    await go(`/invite/${OTHER_TOKEN}`);
    await expect.poll(() => document.querySelector("[data-error-page]")).not.toBeNull();
  });

  test("a sign-up that goes through takes the form away, a form the server had failed included", async () => {
    const opened = await filled();
    opened.world.preview = serverError;
    await reload();
    await unreached();
    opened.usable();
    await create();
    await expect.poll(opened.device.location).toBe(`${PATH}?signedUp=1`);
    await found(() => form("accept"));
    expect(form("signUp")).toBeNull();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  });
});

describe("in Spanish", () => {
  test("the consent shows the Spanish of `consents`, and accepting sends what it sends in English", async () => {
    await applyLanguage("es");
    onTestFinished(async () => {
      await applyLanguage("en");
    });
    const calls = apiCalls();
    const device = await open(
      calls.record({
        "invite.preview": () => emailInvite,
        "invite.legalNeeded": () => ({ needed: true }),
        "invite.accept": () => ({ groupId: "g", status: "requested" }),
        ...signedIn(emailInvite.email),
      }),
    );
    const es = serverText("es").getFixedT("es", "consents");
    const accept = await found(() => form("accept"));
    expect(es("join")).not.toBe(consents.text.join);
    expect(accept.textContent).toContain(es("attestation"));
    await userEvent.click(page.getByLabelText(labelled(es("join"))));
    await userEvent.click(page.getByRole("checkbox", { name: /18 años o más/ }));
    await userEvent.click(page.getByRole("button", { name: "Unirme al grupo de cuidado" }));
    await expect.poll(device.location).toBe("/app");
    expect(calls.of("invite.accept")).toEqual([{ token: TOKEN, consent: true, legal: true }]);
  });
});
