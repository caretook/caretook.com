import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "../layout/route";
import * as signIn from "../sign-in/route";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";

// The Passkeys card: the account's passkeys by name and date added, Add a
// passkey (the browser's WebAuthn call stubbed with an answer the stubbed
// server takes), Remove behind a confirm, and the empty list. The ceremony's
// checks, and the email each change sends, are the server's (packages/auth's
// passkey.int.test.ts).

const URL = "/app/settings/sign-in";
const ROUTES: DeviceRoute[] = [
  { path: "/app/settings", module: settingsLayout, children: [{ path: URL, module: signIn }] },
];
const MARK = `caretook:passkeyHere:${TEST_USER.id}`;
const APPLE_AAGUID = "fbfc3007-154e-4ecc-8c0b-6e020557d7bd";
const ZERO_AAGUID = "00000000-0000-0000-0000-000000000000";

const realCreate = navigator.credentials.create.bind(navigator.credentials);
afterEach(() => {
  Object.defineProperty(navigator.credentials, "create", { value: realCreate, configurable: true });
  localStorage.removeItem(MARK);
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

const open = (server: ReturnType<typeof authServer>, role: string | null = null) =>
  renderWithDevice({
    route: ROUTES,
    url: URL,
    user: { ...TEST_USER, role },
    api: server.api,
    connected: true,
  });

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

  test("with none, says so and clears this device's mark", async () => {
    localStorage.setItem(MARK, "1");
    await open(authServer([]));
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  test("Add a passkey adds one, lists it and marks this device", async () => {
    device(true);
    const server = authServer([]);
    await open(server);
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.poll(() => shownRows().length).toBe(1);
    expect(server.log).toEqual(["options", "verify"]);
    expect(localStorage.getItem(MARK)).toBe("1");
  });

  test("a cancelled add says so and adds nothing", async () => {
    device(false);
    const server = authServer([]);
    await open(server);
    await userEvent.click(card().getByRole("button", { name: "Add a passkey" }));
    await expect.element(card().getByRole("alert")).toHaveTextContent("No passkey was added.");
    expect(server.log).toEqual(["options"]);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  test("Remove asks first; Cancel keeps it, Remove removes it", async () => {
    localStorage.setItem(MARK, "1");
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
    // The last one gone, this device holds none.
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  const staffNeeded = () => card().getByText(/you need a passkey to open the admin pages/);

  test("tells staff with none that /admin needs one", async () => {
    await open(authServer([]), "support");
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    await expect.element(staffNeeded()).toBeVisible();
  });

  test("tells a member with none nothing of /admin", async () => {
    await open(authServer([]));
    await expect.element(card().getByText("No passkeys yet.")).toBeVisible();
    expect(staffNeeded().elements()).toHaveLength(0);
  });
});
