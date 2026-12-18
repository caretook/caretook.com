import { describe, expect, it } from "vitest";
import { hashed, inviteToken } from "./inviteTokens";

describe("invite tokens", () => {
  it("hashes to the SHA-256 base64url that idempotency keys already carry", () => {
    expect(hashed("abc")).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
  });

  it("takes a base64url token and refuses anything else", () => {
    expect(inviteToken.safeParse("A".repeat(43)).success).toBe(true);
    expect(inviteToken.safeParse("abc+/=".repeat(5)).success).toBe(false);
    expect(inviteToken.safeParse("short").success).toBe(false);
  });
});
