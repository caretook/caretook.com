import { describe, expect, it } from "vitest";

import { base64url, isPkce, sha256 } from "./pkce";

describe("PKCE", () => {
  it("hashes as S256 (RFC 7636's example)", async () => {
    expect(await sha256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("writes base64url without padding", () => {
    expect(base64url(new Uint8Array([0xfb, 0xff, 0xfe, 0x01]))).toBe("-__-AQ");
  });

  it("takes only a challenge's or verifier's shape", () => {
    for (const good of ["a".repeat(43), "Z9-_".repeat(32)]) expect(isPkce(good), good).toBe(true);
    for (const bad of ["", "a".repeat(42), "a".repeat(129), `${"a".repeat(43)}=`, `${"a".repeat(43)}\n`])
      expect(isPkce(bad), bad).toBe(false);
  });
});
