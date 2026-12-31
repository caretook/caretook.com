import type { DeviceRoute } from "../../../../../test/device";

import { accountSettings, auth } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "../layout/route";
import * as signIn from "../sign-in/route";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";

// The Passkeys card: the account's passkeys by name and date added, Add a
// passkey (the browser's WebAuthn call stubbed with an answer the stubbed
// server takes), Remove behind a confirm, and the empty list. The ceremony's
// checks, and the email each change sends, are the server's (packages/auth's
// passkey.int.test.ts).

const URL = "/app/settings/sign-in";
const ROUTES: DeviceRoute[] = [
  { path: "/app/settings", module: settingsLayout, children: [{ path: URL, module: signIn }] },
];
const APPLE_AAGUID = "fbfc3007-154e-4ecc-8c0b-6e020557d7bd";
const ZERO_AAGUID = "00000000-0000-0000-0000-000000000000";

const realCreate = navigator.credentials.create.bind(navigator.credentials);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  Object.defineProperty(navigator.credentials, "create", { value: realCreate, configurable: true });
});

type Row = { id: string; name: string | null; aaguid: string; createdAt: string };

/** Better Auth's passkey endpoints and the session, over a list of passkeys. */
const authServer = (rows: Row[]) => {
  const server = {
    rows: [...rows],
    log: [] as string[],
    api: {} as Record<string, (input: unknown) => unknown>,
  };
  server.api["me.get"] = () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } });
  server.api["me.signInRule"] = () => ({ passkeyOnly: false });
  server.api["/api/auth/get-session"] = () => ({
    session: { id: "session-fictional", userId: TEST_USER.id },
    user: { ...TEST_USER, emailVerified: true },
  });
  server.api["/api/auth/passkey/list-user-passkeys"] = () => server.rows;
  server.api["/api/auth/passkey/generate-register-options"] = () => {
    server.log.push("options");
    return {
      challenge: "Y2hhbGxlbmdl",
      rp: { name: "Caretook", id: "localhost" },
      user: { id: "dXNlcg", name: TEST_USER.email, displayName: TEST_USER.email },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      excludeCredentials: [],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    };
  };
  server.api["/api/auth/passkey/verify-registration"] = () => {
    server.log.push("verify");
    const row = { id: "pk-new", name: null, aaguid: ZERO_AAGUID, createdAt: "2026-06-01T10:00:00.000Z" };
    server.rows.push(row);
    return row;
  };
  server.api["/api/auth/passkey/delete-passkey"] = (input) => {
    const id = (input as { id: string }).id;
    server.log.push(`delete ${id}`);
    server.rows = server.rows.filter((r) => r.id !== id);
    return { status: true };
  };
  return server;
};

const open = (
  server: ReturnType<typeof authServer>,
  { role = null, twoFactorEnabled = false }: { role?: string | null; twoFactorEnabled?: boolean } = {},
) =>
  renderWithDevice({
    route: ROUTES,
    url: URL,
    user: { ...TEST_USER, role, twoFactorEnabled },
    api: server.api,
    connected: true,
  });

/** Text with its unbreakable spaces plain. */
const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, " ");

const card = () => page.getByRole("region", { name: "Passkeys" });
const shownRows = () => document.querySelectorAll("[data-passkey]");

/** The device's answer to adding a passkey: made, or cancelled. */
const device = (made: boolean) => {
  const bytes = (text: string) => new TextEncoder().encode(text).buffer;
  Object.defineProperty(navigator.credentials, "create", {
    configurable: true,
    value: () =>
      made
        ? Promise.resolve({
            id: "bmV3LWNyZWQ",
            rawId: bytes("new-cred"),
            type: "public-key",
            authenticatorAttachment: "platform",
            response: {
              clientDataJSON: bytes("{}"),
              attestationObject: bytes("attestation"),
              getTransports: () => ["internal"],
            },
            getClientExtensionResults: () => ({}),
          })
        : Promise.reject(new DOMException("cancelled", "NotAllowedError")),
  });
};

describe("the Passkeys card", () => {
  test("lists each passkey by its authenticator's name, else Passkey, with the day it was added", async () => {
    await open(
      authServer([
        { id: "pk-1", name: null, aaguid: APPLE_AAGUID, createdAt: "2026-03-14T10:00:00.000Z" },
        { id: "pk-2", name: null, aaguid: ZERO_AAGUID, createdAt: "2026-05-02T10:00:00.000Z" },
      ]),
    );
    await expect.element(card().getByText("Apple Passwords")).toBeVisible();
    await expect.element(card().getByText("Passkey", { exact: true })).toBeVisible();
    expect(shownRows()).toHaveLength(2);
    await expect
      .element(card().getByRole("button", { name: /^Remove Apple Passwords, added / }))
      .toBeVisible();
  });

  test("two that would read the same are told apart in the row, Remove's name and the dialog, in one minute or second too; one alone says its day (B-4753)", async () => {
    fixClock(new Date("2026-05-02T19:00:00.000Z"));
    const at = (time: string) => `2026-05-02T${time}.000Z`;
    await open(
      authServer([
        { id: "pk-1", name: null, aaguid: ZERO_AAGUID, createdAt: at("18:14:05") },
        { id: "pk-2", name: null, aaguid: ZERO_AAGUID, createdAt: at("18:14:45") },
        { id: "pk-3", name: null, aaguid: ZERO_AAGUID, createdAt: at("18:31:00") },
        { id: "pk-4", name: null, aaguid: APPLE_AAGUID, createdAt: at("18:14:05") },
        { id: "pk-5", name: null, aaguid: ZERO_AAGUID, createdAt: at("18:14:45") },
      ]),
    );
    await expect.poll(() => shownRows().length).toBe(5);
    const rows = [...shownRows()].map((row) => ({
      said: plain(row.querySelector("p + p")?.textContent) ?? "",
      remove: row.querySelector("button")!,
    }));
    const lines = rows.map(({ said }) => said);
    expect(lines[3]).toBe("Added today");
    expect(new Set(lines).size).toBe(5);
    for (const { said, remove } of rows.filter((_, at) => at !== 3)) {
      const added = said.replace(/^Added/, "added");
      expect(plain(remove.getAttribute("aria-label"))).toBe(`Remove Passkey, ${added}`);
      await userEvent.click(remove);
      const dialog = () => document.querySelector("dialog[open]");
      await expect.poll(() => plain(dialog()?.textContent)).toContain(`Passkey, ${added}.`);
      await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Cancel" }));
      await expect.poll(dialog).toBeNull();
    }
  });

  test("on the demo, whose sign-in page has no passkey button, the notice doesn't send anyone to it", async () => {
    vi.stubEnv("APP_ENV", "demo");
    device(true);
    await open(authServer([]));
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.element(card().getByText(accountSettings.text.passkeys.addedNoticeDemo)).toBeVisible();
  });

  test("with none, says so", async () => {
    await open(authServer([]));
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
  });

  test("Add a passkey adds one and lists it", async () => {
    device(true);
    const server = authServer([]);
    await open(server);
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.poll(() => shownRows().length).toBe(1);
    expect(server.log).toEqual(["options", "verify"]);
    // Where to use it, by the sign-in page's own button.
    await expect
      .poll(() => plain(card().element().textContent))
      .toContain(`choose “${auth.text.signIn.passkey}” on the sign-in page.`);
  });

  test("a cancelled add says so and adds nothing", async () => {
    device(false);
    const server = authServer([]);
    await open(server);
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.element(card().getByRole("alert")).toHaveTextContent("No passkey was added.");
    expect(server.log).toEqual(["options"]);
  });

  test("a cancelled add still says so once a slow first list comes in (B-4789)", async () => {
    device(false);
    const server = authServer([
      { id: "pk-1", name: null, aaguid: ZERO_AAGUID, createdAt: "2026-03-14T10:00:00.000Z" },
    ]);
    let listed = () => {};
    const slow = new Promise<void>((resolve) => (listed = resolve));
    server.api["/api/auth/passkey/list-user-passkeys"] = () => slow.then(() => server.rows);
    await open(server);
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    const said = card().getByRole("alert");
    await expect.element(said).toBeVisible();
    const words = said.element().textContent;
    listed();
    await expect.poll(() => shownRows().length).toBe(1);
    await expect.element(said).toHaveTextContent(words);
  });

  test("Remove asks first; Cancel keeps it, Remove removes it", async () => {
    const server = authServer([
      { id: "pk-1", name: null, aaguid: ZERO_AAGUID, createdAt: "2026-03-14T10:00:00.000Z" },
    ]);
    await open(server);
    await userEvent.click(card().getByRole("button", { name: /^Remove Passkey, added / }));
    const dialog = page.getByRole("dialog", { name: "Remove this passkey?" });
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(server.log).toEqual([]);
    expect(shownRows()).toHaveLength(1);

    await userEvent.click(card().getByRole("button", { name: /^Remove Passkey, added / }));
    await userEvent.click(dialog.getByRole("button", { name: "Remove", exact: true }));
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    expect(server.log).toEqual(["delete pk-1"]);
  });

  const staffNeeded = () => card().getByText(/you need a passkey to open the admin pages/);

  test("tells staff with none that /admin needs one", async () => {
    await open(authServer([]), { role: "support" });
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    await expect.element(staffNeeded()).toBeVisible();
  });

  test("tells a member with none nothing of /admin", async () => {
    await open(authServer([]));
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    expect(staffNeeded().elements()).toHaveLength(0);
  });
});

// What the card says of signing in is what the server does (the same rule):
// each line in its own state, and none while the list isn't known.
describe("what signs the account in", () => {
  const { stopsPassword } = auth.text.passkeyOffer;
  const { signsIn, signsInWithCode, removeLast } = accountSettings.text.passkeys;
  const { withPasskey, withCode } = accountSettings.text.password;
  const LINES = [stopsPassword, signsIn, signsInWithCode];
  const row = (id: string): Row => ({
    id,
    name: null,
    aaguid: ZERO_AAGUID,
    createdAt: "2026-03-14T10:00:00.000Z",
  });
  const said = () => LINES.filter((line) => card().getByText(line).elements().length > 0);
  const passwordSays = () =>
    [withPasskey, withCode].filter((line) =>
      page.getByRole("region", { name: "Password" }).element().textContent.includes(line),
    );

  test.each([
    { rows: 0, twoFactorEnabled: false, lines: [stopsPassword], password: [] },
    { rows: 0, twoFactorEnabled: true, lines: [], password: [] },
    { rows: 1, twoFactorEnabled: false, lines: [signsIn], password: [withPasskey] },
    { rows: 1, twoFactorEnabled: true, lines: [signsInWithCode], password: [withPasskey, withCode] },
  ])("$rows passkeys, two-factor $twoFactorEnabled", async ({ rows, twoFactorEnabled, lines, password }) => {
    await open(authServer(Array.from({ length: rows }, (_, i) => row(`pk-${i}`))), { twoFactorEnabled });
    if (rows) await expect.poll(() => shownRows().length).toBe(rows);
    else await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    await expect.poll(said).toEqual(lines);
    await expect.poll(passwordSays).toEqual(password);
  });

  // Caretook staff, while the server says a passkey alone signs them in (`me.signInRule`).
  describe("where only a passkey does", () => {
    const { onlyPasskey: before } = auth.text.passkeyOffer;
    const { onlyPasskey, removeLastOnly } = accountSettings.text.passkeys;
    const { on, off, onPasskey, offPasskey, onOnlyPasskey, offOnlyPasskey, turnOffPasskey } =
      accountSettings.text.twoFactor;
    const codes = [on, off, onPasskey, offPasskey, onOnlyPasskey, offOnlyPasskey];
    const section = (name: string) => page.getByRole("region", { name });
    const says = (name: string, lines: string[]) => {
      const text = section(name).element().textContent;
      return lines.filter((line) => text.includes(line));
    };
    const staffServer = (rows: number) => {
      const server = authServer(Array.from({ length: rows }, (_, i) => row(`pk-${i}`)));
      server.api["me.signInRule"] = () => ({ passkeyOnly: true });
      return server;
    };

    test.each([
      {
        rows: 1,
        twoFactorEnabled: false,
        card: [onlyPasskey],
        password: [onlyPasskey],
        code: offOnlyPasskey,
      },
      { rows: 1, twoFactorEnabled: true, card: [onlyPasskey], password: [onlyPasskey], code: onOnlyPasskey },
      // With none yet: what the first changes, whatever two-factor is.
      { rows: 0, twoFactorEnabled: false, card: [before], password: [], code: off },
      { rows: 0, twoFactorEnabled: true, card: [before], password: [], code: on },
    ])("$rows passkeys, two-factor $twoFactorEnabled", async (is) => {
      await open(staffServer(is.rows), { role: "admin", twoFactorEnabled: is.twoFactorEnabled });
      await expect.poll(() => says("Passkeys", [onlyPasskey, before, ...LINES])).toEqual(is.card);
      expect(says("Password", [onlyPasskey, withPasskey, withCode])).toEqual(is.password);
      expect(says("Two-factor sign-in", codes)).toEqual([is.code]);
    });

    test("removing the last says every other way signs in again, two-factor on or not", async () => {
      await open(staffServer(1), { role: "admin", twoFactorEnabled: true });
      await expect.poll(() => says("Passkeys", [onlyPasskey])).toEqual([onlyPasskey]);
      await userEvent.click(card().getByRole("button", { name: /^Remove Passkey, added / }));
      const dialog = page.getByRole("dialog", { name: "Remove this passkey?" });
      await expect.element(dialog).toMatchTextContent(removeLastOnly);
      expect(dialog.element().textContent).not.toContain(removeLast);
    });

    test("turning two-factor off says nothing of the password, which signs nobody in", async () => {
      await open(staffServer(1), { role: "admin", twoFactorEnabled: true });
      await expect.element(section("Two-factor sign-in").getByText(onOnlyPasskey)).toBeVisible();
      await userEvent.click(section("Two-factor sign-in").getByRole("button", { name: "Turn off" }));
      await expect.element(section("Two-factor sign-in").getByLabelText(/Your password/)).toBeVisible();
      expect(says("Two-factor sign-in", [turnOffPasskey])).toEqual([]);
    });

    test("while the server hasn't said, no card says what signs them in", async () => {
      const server = authServer([row("pk-1")]);
      let answer = () => undefined as void;
      server.api["me.signInRule"] = () =>
        new Promise((resolve) => (answer = () => resolve({ passkeyOnly: true })));
      await open(server, { role: "admin" });
      await expect.poll(() => shownRows().length).toBe(1);
      expect(says("Passkeys", [onlyPasskey, before, ...LINES])).toEqual([]);
      expect(says("Password", [onlyPasskey, withPasskey, withCode])).toEqual([]);
      expect(says("Two-factor sign-in", codes)).toEqual([]);
      answer();
      await expect.poll(() => says("Passkeys", [onlyPasskey])).toEqual([onlyPasskey]);
      expect(says("Two-factor sign-in", codes)).toEqual([offOnlyPasskey]);
    });

    test("nor once it couldn't", async () => {
      const server = authServer([row("pk-1")]);
      server.api["me.signInRule"] = () => Response.json({ message: "down" }, { status: 503 });
      await open(server, { role: "admin" });
      await expect.poll(() => shownRows().length).toBe(1);
      expect(says("Passkeys", [onlyPasskey, before, ...LINES])).toEqual([]);
      expect(says("Password", [onlyPasskey, withPasskey, withCode])).toEqual([]);
      expect(says("Two-factor sign-in", codes)).toEqual([]);
    });
  });

  test("adding the first one changes what the Password card says, with no reload", async () => {
    device(true);
    await open(authServer([]));
    await expect.element(card().getByText(stopsPassword)).toBeVisible();
    expect(passwordSays()).toEqual([]);
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.poll(passwordSays).toEqual([withPasskey]);
    expect(said()).toEqual([signsIn]);
  });

  test("a first read that answers after a passkey was added doesn't put the old list back", async () => {
    device(true);
    const server = authServer([]);
    const list = server.api["/api/auth/passkey/list-user-passkeys"]!;
    const old = Response.json([]);
    let late = () => undefined as void;
    server.api["/api/auth/passkey/list-user-passkeys"] = () => {
      server.api["/api/auth/passkey/list-user-passkeys"] = list;
      return new Promise((resolve) => (late = () => resolve(old)));
    };
    await open(server);
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.poll(() => shownRows().length).toBe(1);
    await expect.poll(passwordSays).toEqual([withPasskey]);
    late();
    // The old answer read, and two frames for it to be drawn, were it taken.
    await expect.poll(() => old.bodyUsed).toBe(true);
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    expect(shownRows()).toHaveLength(1);
    expect(passwordSays()).toEqual([withPasskey]);
  });

  test("a failed read after a removal leaves no row to act on", async () => {
    const server = authServer([row("pk-1"), row("pk-2")]);
    await open(server);
    await expect.poll(() => shownRows().length).toBe(2);
    server.api["/api/auth/passkey/list-user-passkeys"] = () =>
      Response.json({ message: "down" }, { status: 503 });
    await userEvent.click(
      card()
        .getByRole("button", { name: /^Remove Passkey, added / })
        .first(),
    );
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Remove" }));
    await expect.element(card().getByRole("alert")).toBeVisible();
    expect(shownRows()).toHaveLength(0);
    expect([...said(), ...passwordSays()]).toEqual([]);
  });

  test("says nothing while the list loads, nor once it fails", async () => {
    const server = authServer([row("pk-1")]);
    let fail = () => undefined as void;
    server.api["/api/auth/passkey/list-user-passkeys"] = () =>
      new Promise((resolve) => (fail = () => resolve(Response.json({ message: "down" }, { status: 503 }))));
    await open(server);
    await expect.element(card().getByText("Loading your passkeys…")).toBeVisible();
    expect([...said(), ...passwordSays()]).toEqual([]);
    fail();
    await expect.element(card().getByRole("alert")).toBeVisible();
    expect([...said(), ...passwordSays()]).toEqual([]);
  });

  test.each([
    { rows: 1, twoFactorEnabled: false, last: true },
    { rows: 2, twoFactorEnabled: false, last: false },
    { rows: 1, twoFactorEnabled: true, last: false },
  ])(
    "removing one of $rows, two-factor $twoFactorEnabled, says the password is back: $last",
    async ({ rows, twoFactorEnabled, last }) => {
      await open(authServer(Array.from({ length: rows }, (_, i) => row(`pk-${i}`))), { twoFactorEnabled });
      await expect.poll(() => shownRows().length).toBe(rows);
      await userEvent.click(
        card()
          .getByRole("button", { name: /^Remove Passkey, added / })
          .first(),
      );
      const dialog = page.getByRole("dialog", { name: "Remove this passkey?" });
      await expect.element(dialog).toBeVisible();
      expect(dialog.element().textContent.includes(removeLast)).toBe(last);
    },
  );
});
