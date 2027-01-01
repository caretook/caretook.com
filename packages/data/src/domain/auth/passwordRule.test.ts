import { describe, expect, it } from "vitest";
import { onlyPasskeySignsIn, passwordAloneSignsIn, passwordRefused, waysIn } from "./passwordRule";

describe("how an account signs in besides its passkey", () => {
  it.each([
    { hasPasskey: false, twoFactorEnabled: false, passkeyOnly: false, password: "alone", emailed: true },
    { hasPasskey: true, twoFactorEnabled: false, passkeyOnly: false, password: "refused", emailed: true },
    { hasPasskey: false, twoFactorEnabled: true, passkeyOnly: false, password: "withCode", emailed: true },
    { hasPasskey: true, twoFactorEnabled: true, passkeyOnly: false, password: "withCode", emailed: true },
    // Staff, with the switch on: as anyone until the first passkey, then nothing else.
    { hasPasskey: false, twoFactorEnabled: false, passkeyOnly: true, password: "alone", emailed: true },
    { hasPasskey: false, twoFactorEnabled: true, passkeyOnly: true, password: "withCode", emailed: true },
    { hasPasskey: true, twoFactorEnabled: false, passkeyOnly: true, password: "refused", emailed: false },
    { hasPasskey: true, twoFactorEnabled: true, passkeyOnly: true, password: "refused", emailed: false },
  ])(
    "passkey $hasPasskey, two-factor $twoFactorEnabled, passkey only $passkeyOnly",
    ({ password, emailed, ...facts }) => {
      expect(waysIn(facts)).toEqual({ password, emailed });
      expect(onlyPasskeySignsIn(facts)).toBe(!emailed);
      expect(passwordAloneSignsIn(facts)).toBe(password === "alone");
      expect(passwordRefused(facts)).toBe(password === "refused");
    },
  );

  it("reads absent facts as off", () => {
    expect(waysIn({})).toEqual({ password: "alone", emailed: true });
    expect(waysIn({ hasPasskey: true, twoFactorEnabled: null, passkeyOnly: null })).toEqual({
      password: "refused",
      emailed: true,
    });
  });
});
