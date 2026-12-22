import { describe, expect, it } from "vitest";

import { verifierMatches } from "./nativeHandback";
import { sha256 } from "./pkce";

describe("the handback's verifier check", () => {
  it("takes only the verifier of the challenge, in its shape", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    expect(await verifierMatches(verifier, challenge)).toBe(true);
    expect(await verifierMatches(`${verifier}x`, challenge)).toBe(false);
    expect(await verifierMatches(challenge, challenge)).toBe(false);
    expect(await verifierMatches("short", await sha256("short"))).toBe(false);
  });
});
