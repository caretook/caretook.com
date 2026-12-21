import { describe, expect, it } from "vitest";

import { sha256, verifierMatches } from "./nativeHandback";

describe("the handback's verifier check", () => {
  it("hashes as PKCE's S256 (RFC 7636's example)", async () => {
    expect(await sha256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("takes only the verifier of the challenge, in its shape", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    expect(await verifierMatches(verifier, challenge)).toBe(true);
    expect(await verifierMatches(`${verifier}x`, challenge)).toBe(false);
    expect(await verifierMatches(challenge, challenge)).toBe(false);
    expect(await verifierMatches("short", await sha256("short"))).toBe(false);
  });
});
