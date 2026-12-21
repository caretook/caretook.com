import type { AuthUser } from "@caretook/data";

import { staffPasskeyNeed } from "@caretook/data/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireStaff } from "./admin";

// /admin's door (B-3116): staff with no passkey go to Account settings'
// Passkeys card, staff with one who signed in another way to sign-in's passkey
// step (back to the page asked for), and a passkey session goes in. The
// session and the two-factor setting are stubbed; the API's own refusal is
// passkeyRequired.int.test.ts.

const auth = vi.hoisted(() => ({ user: null as AuthUser | null, twoFactor: false }));

vi.mock("@caretook/auth", () => ({ getAuthUser: () => Promise.resolve(auth.user) }));
vi.mock("@caretook/api", () => ({
  needsTwoFactor: () => Promise.resolve(auth.twoFactor),
  staffPasskeyNeedFor: (who: AuthUser) => staffPasskeyNeed(who),
  requestHeadersOnlyWhereRead: () => undefined,
  router: {},
}));
vi.mock("@caretook/notifications", () => ({ getMailConfig: () => ({}), linkBuilder: () => () => "" }));

const PAGE = "https://caretook.test/admin/users?q=robin";

/** Where `requireStaff` sends the request, or "in". */
const outcome = async () => {
  try {
    await requireStaff(new Request(PAGE));
    return "in";
  } catch (thrown) {
    if (!(thrown instanceof Response)) throw thrown;
    return thrown.headers.get("Location") ?? `status ${thrown.status}`;
  }
};

const staff = (facts: Partial<AuthUser>): AuthUser => ({ id: "s-1", roleNames: ["support"], ...facts });

beforeEach(() => {
  auth.user = null;
  auth.twoFactor = false;
});

describe("requireStaff", () => {
  it("sends staff with no passkey to add one in Account settings", async () => {
    auth.user = staff({});
    expect(await outcome()).toBe("/app/settings/account#passkeys-heading");
  });

  it("sends staff with a passkey, signed in another way, to sign in with it and come back", async () => {
    auth.user = staff({ hasPasskey: true, passkeySignIn: false });
    expect(await outcome()).toBe(
      `/sign-in?step=passkey&redirectTo=${encodeURIComponent("/admin/users?q=robin")}`,
    );
  });

  it("lets a passkey session in", async () => {
    auth.user = staff({ hasPasskey: true, passkeySignIn: true });
    expect(await outcome()).toBe("in");
  });

  it("asks for two-factor first, while it is required and off", async () => {
    auth.user = staff({});
    auth.twoFactor = true;
    expect(await outcome()).toBe("/app/settings/account");
  });

  it("still turns a member away with a 404, whatever their passkeys", async () => {
    auth.user = { id: "m-1", roleNames: ["member"], hasPasskey: false };
    expect(await outcome()).toBe("status 404");
  });
});
