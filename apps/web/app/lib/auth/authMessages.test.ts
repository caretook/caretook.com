import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../i18n/language";
import {
  authMessages,
  isBadToken,
  isCodeShaped,
  isUnverified,
  needsSecondFactor,
  newPasswordProblem,
  normalizeCode,
  requestFailure,
  twoFactorEnd,
  twoFactorEndMessage,
  unreached,
} from "./authMessages";

describe("requestFailure", () => {
  it("names rate limits and lost connections, and nothing about the account", () => {
    expect(requestFailure(null)).toBeNull();
    expect(requestFailure({ status: 429 })).toBe(authMessages.tooManyTries);
    expect(requestFailure({})).toBe(authMessages.offline);
    expect(requestFailure({ status: 400, code: "USER_NOT_FOUND" })).toBeNull();
  });
});

describe("requestFailure, breached password", () => {
  afterEach(() => applyLanguage("en"));

  it("says the password has appeared in a breach, in English and Spanish", async () => {
    const error = { status: 400, code: "PASSWORD_COMPROMISED" };
    expect(requestFailure(error)).toBe(
      "This password has appeared in a data breach. Choose a different one.",
    );
    await applyLanguage("es");
    expect(requestFailure(error)).toBe("Esta contraseña apareció en una filtración de datos. Elige otra.");
  });
});

describe("requestFailure, two-factor locked", () => {
  it("says to wait 15 minutes, and any other 429 keeps the rate-limit message", () => {
    expect(requestFailure({ status: 429, code: "ACCOUNT_TEMPORARILY_LOCKED" })).toBe(
      authMessages.twoFactorLocked,
    );
    expect(authMessages.twoFactorLocked).toContain("15 minutes");
    expect(requestFailure({ status: 429 })).toBe(authMessages.tooManyTries);
    expect(requestFailure({ status: 429, code: "TOO_MANY_REQUESTS" })).toBe(authMessages.tooManyTries);
  });
});

describe("unreached", () => {
  it("turns a fetch that never reached the server into the offline message", () => {
    const { data, error } = unreached(new TypeError("Failed to fetch"));
    expect(data).toBeNull();
    expect(requestFailure(error)).toBe(authMessages.offline);
  });

  it("still throws anything else", () => {
    expect(() => unreached(new Error("a bug"))).toThrow("a bug");
  });
});

describe("the sent messages", () => {
  it("never say whether the address has an account", () => {
    for (const message of [authMessages.signInSent, authMessages.resetSent]) {
      expect(message("a@example.com")).toMatch(
        /^Check your email\. If a@example\.com has a Caretook account/,
      );
    }
  });
});

describe("error codes", () => {
  it("spots an unverified account and a bad token", () => {
    expect(isUnverified({ status: 403, code: "EMAIL_NOT_VERIFIED" })).toBe(true);
    expect(isUnverified({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(false);
    expect(isBadToken({ code: "INVALID_TOKEN" })).toBe(true);
    expect(isBadToken({ code: "TOKEN_EXPIRED" })).toBe(true);
    expect(isBadToken({ status: 429 })).toBe(false);
  });
});

describe("new passwords", () => {
  it("needs 12 characters and a matching confirmation", () => {
    expect(newPasswordProblem("short", "short")).toBe(authMessages.passwordTooShort);
    expect(newPasswordProblem("long enough pass", "long enough pasS")).toBe(authMessages.passwordsDiffer);
    expect(newPasswordProblem("long enough pass", "long enough pass")).toBeNull();
  });
});

describe("codes", () => {
  it("are six digits, spaces ignored", () => {
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(isCodeShaped("123 456")).toBe(true);
    expect(isCodeShaped("12345")).toBe(false);
    expect(isCodeShaped("12345a")).toBe(false);
  });
});

describe("two-factor sign-in", () => {
  it("spots a sign-in that wants the second step", () => {
    expect(needsSecondFactor({ twoFactorRedirect: true, twoFactorMethods: ["totp"] })).toBe(true);
    expect(needsSecondFactor({ token: "t", user: {} })).toBe(false);
    expect(needsSecondFactor(null)).toBe(false);
  });

  it("tells a step that has ended from a wrong code", () => {
    expect(twoFactorEnd({ status: 401, code: "INVALID_TWO_FACTOR_COOKIE" })).toBe("expired");
    expect(twoFactorEnd({ status: 400, code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" })).toBe("tries");
    expect(twoFactorEnd({ status: 401, code: "INVALID_CODE" })).toBeNull();
    expect(twoFactorEnd(null)).toBeNull();
    expect(twoFactorEndMessage.expired).toBe(authMessages.twoFactorExpired);
    expect(twoFactorEndMessage.tries).toBe(authMessages.twoFactorTooManyTries);
  });
});
