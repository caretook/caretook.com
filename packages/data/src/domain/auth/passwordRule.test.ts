import { describe, expect, it } from "vitest";
import { passwordAloneSignsIn, passwordRefused } from "./passwordRule";

describe("what the password does at sign-in", () => {
  it.each([
    { hasPasskey: false, twoFactorEnabled: false, alone: true, refused: false },
    { hasPasskey: true, twoFactorEnabled: false, alone: false, refused: true },
    { hasPasskey: false, twoFactorEnabled: true, alone: false, refused: false },
    { hasPasskey: true, twoFactorEnabled: true, alone: false, refused: false },
  ])("passkey $hasPasskey, two-factor $twoFactorEnabled", ({ alone, refused, ...facts }) => {
    expect(passwordAloneSignsIn(facts)).toBe(alone);
    expect(passwordRefused(facts)).toBe(refused);
  });

  it("reads absent facts as off", () => {
    expect(passwordAloneSignsIn({})).toBe(true);
    expect(passwordRefused({})).toBe(false);
    expect(passwordRefused({ hasPasskey: true, twoFactorEnabled: null })).toBe(true);
  });
});
