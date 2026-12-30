import { afterEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// me.signInRule: whether the caller signs in with a passkey alone once they
// have one. The rule itself is packages/auth's passkeyOnly.int.test.ts.

afterEach(() => vi.unstubAllEnvs());

describe("me.signInRule", () => {
  it.each([
    ["admin", "1", true],
    ["support", "1", true],
    ["member", "1", false],
    ["admin", "", false],
    ["support", "0", false],
  ] as const)("for %s with the switch at '%s' is %s", async (role, flag, passkeyOnly) => {
    const { ctx } = await createUser("rule", role);
    vi.stubEnv("ADMIN_PASSKEY_ONLY", flag);
    expect(await clientFor(ctx.authUser).me.signInRule()).toEqual({ passkeyOnly });
  });

  it("is for the signed in only", async () => {
    expect(await codeOf(clientFor(null).me.signInRule())).toBe("UNAUTHORIZED");
  });
});
