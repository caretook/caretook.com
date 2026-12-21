import type { AuthUser } from "@caretook/data";

import { describe, expect, it } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codesOf, rejection } from "../testing";

// Staff need a session signed in with a passkey before any staff procedure
// (B-3116): in force from landing, with no date (a2839). Prior art:
// twoFactorRequired.int.test.ts.

const REFUSED = "FORBIDDEN:passkey:required";

const staffCall = (authUser: AuthUser) => codesOf(clientFor(authUser).admin.settings.list());

describe("a staff call", () => {
  it.each(["admin", "support"] as const)(
    "refuses %s without a passkey sign-in, with or without a passkey",
    async (role) => {
      const { authUser } = (await createUser(`pk-${role}`, role)).ctx;
      expect(await staffCall({ ...authUser, passkeySignIn: false })).toBe(REFUSED);
      expect(await staffCall({ ...authUser, passkeySignIn: false, hasPasskey: true })).toBe(REFUSED);
      expect(await staffCall({ ...authUser, hasPasskey: true, passkeySignIn: true })).toBe("ok");
    },
  );

  it("says how to go on", async () => {
    const { authUser } = (await createUser("pk-words", "admin")).ctx;
    const refusal = await rejection(clientFor({ ...authUser, passkeySignIn: false }).admin.settings.list());
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/passkey/);
  });

  it("leaves a member untouched: the plain refusal, never the code", async () => {
    const member = (await createUser("pk-member")).ctx.authUser;
    expect(await staffCall(member)).toBe("FORBIDDEN:");
    expect(await codesOf(clientFor(member).me.get())).toBe("ok");
  });
});
