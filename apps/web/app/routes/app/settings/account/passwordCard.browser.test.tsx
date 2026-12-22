import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { confirmedSessionId } from "~/lib/auth/pendingSignOut";
import { cachedSessionUser } from "~/lib/auth/session";
import * as settingsLayout from "../layout/route";
import { NO_PASSWORD_YET, PASSWORD_CHANGED, WRONG_CURRENT_PASSWORD } from "./PasswordCard";
import * as signIn from "../sign-in/route";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";

// The Password card: a change through Better Auth's `/change-password` that
// always signs out everywhere else, a short new password held back, a wrong
// current one said so, and after a change the device staying signed in, its
// remembered session the new one. That the other sessions and assistants
// really end is the server's, pinned in its integration tests.

const URL = "/app/settings/sign-in";
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: URL, module: signIn }],
  },
];

const OLD_SESSION = "session-before-fictional";
const NEW_SESSION = "session-after-fictional";

/** Better Auth's error answer. */
const refused = (code: string, status = 400) => Response.json({ code, message: code }, { status });

/** `/change-password` and `/get-session`, recording what's sent and asked. */
const authServer = (
  changePassword: (input: unknown) => unknown = () => ({ token: "new-token-fictional" }),
) => {
  const server = {
    changes: [] as unknown[],
    log: [] as string[],
    sessionId: OLD_SESSION,
    api: {} as Record<string, (input: unknown) => unknown>,
  };
  server.api = {
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "/api/auth/change-password": (input) => {
      server.changes.push(input);
      server.log.push("change");
      const answer = changePassword(input);
      // Better Auth replaces this device's session on success.
      if (!(answer instanceof Response)) server.sessionId = NEW_SESSION;
      return answer;
    },
    "/api/auth/get-session": () => {
      server.log.push(`session:${server.sessionId}`);
      return {
        session: { id: server.sessionId, userId: TEST_USER.id },
        user: { ...TEST_USER, emailVerified: true },
      };
    },
  };
  return server;
};

const open = (server: ReturnType<typeof authServer>) =>
  renderWithDevice({ route: ROUTES, url: URL, api: server.api, connected: true });

const card = () => page.getByRole("region", { name: "Password" });
const currentField = () => card().getByLabelText(/Current password/);
const newField = () => card().getByLabelText(/New password/);
const save = () => userEvent.click(card().getByRole("button", { name: "Save" }));

const fill = async (current: string, next: string) => {
  await userEvent.fill(currentField(), current);
  await userEvent.fill(newField(), next);
};

describe("the Password card", () => {
  test("a change sends both passwords and signs out everywhere else", async () => {
    const server = authServer();
    await open(server);
    await fill("old horse battery", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("status")).toHaveTextContent(PASSWORD_CHANGED);
    expect(server.changes).toEqual([
      {
        currentPassword: "old horse battery",
        newPassword: "correct staple meadow",
        revokeOtherSessions: true,
      },
    ]);
  });

  test("after a change the page stays, nothing is wiped, and a session check remembers the new session", async () => {
    const server = authServer();
    const device = await open(server);
    await fill("old horse battery", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("status")).toBeVisible();
    await expect.poll(() => confirmedSessionId()).toBe(NEW_SESSION);
    expect(server.log.slice(server.log.indexOf("change"))).toEqual(["change", `session:${NEW_SESSION}`]);
    expect(device.location()).toBe(URL);
    expect(cachedSessionUser()?.id).toBe(TEST_USER.id);
    await expect.element(currentField()).toHaveValue("");
    await expect.element(newField()).toHaveValue("");
  });

  test("a new password under 12 characters doesn't submit", async () => {
    const server = authServer();
    await open(server);
    await fill("old horse battery", "short-pass1");
    await save();
    await expect.element(newField()).toHaveAttribute("aria-invalid", "true");
    await expect.element(card().getByText(authMessages.passwordTooShort)).toBeVisible();
    expect(server.changes).toEqual([]);
  });

  test("a wrong current password says so and keeps the page signed in", async () => {
    const server = authServer(() => refused("INVALID_PASSWORD"));
    const device = await open(server);
    await fill("not my password", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("alert")).toHaveTextContent(WRONG_CURRENT_PASSWORD);
    expect(server.changes).toHaveLength(1);
    expect(device.location()).toBe(URL);
    await expect.element(currentField()).toHaveValue("not my password");
  });

  test("an account with no password points to the reset, which is always linked", async () => {
    const server = authServer(() => refused("CREDENTIAL_ACCOUNT_NOT_FOUND"));
    await open(server);
    const reset = card().getByRole("link", { name: "Reset it by email" });
    await expect.element(reset).toHaveAttribute("href", accountUrls.resetPassword());
    await fill("a guess at it", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("alert")).toHaveTextContent(NO_PASSWORD_YET);
    await expect.element(reset).toBeVisible();
  });

  test("rate-limited and offline read as the account forms do", async () => {
    const server = authServer(() => refused("TOO_MANY_REQUESTS", 429));
    const device = await open(server);
    await fill("old horse battery", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("alert")).toHaveTextContent(authMessages.tooManyTries);

    await device.screen.unmount();
    await renderWithDevice({ route: ROUTES, url: URL });
    await fill("old horse battery", "correct staple meadow");
    await save();
    await expect.element(card().getByRole("alert")).toHaveTextContent(authMessages.offline);
  });
});
