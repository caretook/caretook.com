// What the signed-out account pages say. Every message about an email
// address is the same whether or not it has an account (so a stranger can't
// use these pages to find out who uses Caretook). Pure; unit-tested.

import type { Language } from "@caretook/data/language";
import type { TwoFactorEnd } from "./accountUrls";

import { auth } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

export type AuthError = { status?: number; code?: string; message?: string } | null | undefined;

/** A message's key in the `auth` text: what an action returns, so the words on screen follow the language. */
export type AuthMessage = keyof (typeof auth)["text"]["messages"];

/** A message about nothing but the request or the code: it names no one, so its key is all it needs. */
export type PlainAuthMessage = Exclude<
  AuthMessage,
  "signInSent" | "resetSent" | "verifySent" | "emailChanged"
>;

/** Each message in the language in use when it's read: read it where it's shown, not once at load. */
const said = (key: PlainAuthMessage) => textOf(auth)(`messages.${key}`);
const saidTo = (key: Exclude<AuthMessage, PlainAuthMessage>, email: string) =>
  textOf(auth)(`messages.${key}`, { email });

/**
 * A message in `language`, whatever the language in use: for a page whose words follow its address
 * (`/es`), read where it's shown. Its text must be here (`pageText`), else it's English.
 */
export const authMessageIn = (key: PlainAuthMessage, language: Language) =>
  textOf(auth)(`messages.${key}`, { lng: language });

export const authMessages = {
  get wrongPassword() {
    return said("wrongPassword");
  },
  get wrongPasswordHint() {
    return said("wrongPasswordHint");
  },
  get wrongPasswordHintEmailOnly() {
    return said("wrongPasswordHintEmailOnly");
  },
  signInSent: (email: string) => saidTo("signInSent", email),
  get wrongCode() {
    return said("wrongCode");
  },
  get twoFactorWrongCode() {
    return said("twoFactorWrongCode");
  },
  get backupCodeWrong() {
    return said("backupCodeWrong");
  },
  get twoFactorExpired() {
    return said("twoFactorExpired");
  },
  get twoFactorTooManyTries() {
    return said("twoFactorTooManyTries");
  },
  get linkExpired() {
    return said("linkExpired");
  },
  resetSent: (email: string) => saidTo("resetSent", email),
  get resetExpired() {
    return said("resetExpired");
  },
  get passwordChanged() {
    return said("passwordChanged");
  },
  get passwordsDiffer() {
    return said("passwordsDiffer");
  },
  get passwordTooShort() {
    return said("passwordTooShort");
  },
  get passwordBreached() {
    return said("passwordBreached");
  },
  verifySent: (email: string) => saidTo("verifySent", email),
  get verifyExpired() {
    return said("verifyExpired");
  },
  get emailChangeApproved() {
    return said("emailChangeApproved");
  },
  emailChanged: (email: string) => saidTo("emailChanged", email),
  get emailChangeExpired() {
    return said("emailChangeExpired");
  },
  get twoFactorLocked() {
    return said("twoFactorLocked");
  },
  get tooManyTries() {
    return said("tooManyTries");
  },
  get sessionRateLimited() {
    return said("sessionRateLimited");
  },
  get offlineTooLong() {
    return said("offlineTooLong");
  },
  get offline() {
    return said("offline");
  },
  get failed() {
    return said("failed");
  },
  get passkeyCancelled() {
    return said("passkeyCancelled");
  },
  get passkeyUnsupported() {
    return said("passkeyUnsupported");
  },
  get passkeyFailed() {
    return said("passkeyFailed");
  },
};

/**
 * Better Auth's answer to any code at sign-in while the account's second step
 * is locked: 10 wrong codes in a row (across sign-ins) lock it for 15 minutes
 * (its `accountLockout` defaults, which `packages/auth` keeps).
 */
const isTwoFactorLocked = (error: AuthError) => error?.code === "ACCOUNT_TEMPORARILY_LOCKED";

/** The message for a failure that isn't about the account itself, by its key. */
export const requestFailureKey = (error: AuthError): PlainAuthMessage | null => {
  if (!error) return null;
  if (error.code === "PASSWORD_COMPROMISED") return "passwordBreached";
  // A 429 too, but a minute's wait won't lift it.
  if (isTwoFactorLocked(error)) return "twoFactorLocked";
  if (error.status === 429) return "tooManyTries";
  if (!error.status) return "offline";
  return null;
};

/** The same, in words. */
export const requestFailure = (error: AuthError) => {
  const key = requestFailureKey(error);
  return key && said(key);
};

/**
 * Catches a request that never reached the server: offline, Better Auth's
 * fetch rejects with a TypeError instead of answering. It becomes an answer
 * with no status, which `requestFailure` calls offline (B-314). Anything else
 * still throws. Use as `authClient.….catch(unreached)`.
 */
export const unreached = (e: unknown) => {
  if (!(e instanceof TypeError)) throw e;
  const error: { status: number; statusText: string; code?: string; message?: string } = {
    status: 0,
    statusText: "",
  };
  return { data: null, error };
};

/**
 * What a passkey ceremony's failure says. The browser's own (no status, or
 * the plugin client's 400 for a cancel, an abort or no matching passkey)
 * says none was used; the server's (a passkey it no longer has, one that
 * didn't verify, a disabled account) says it didn't work, the same for each.
 * Offline and rate limits keep their own.
 */
export const passkeyFailureKey = (error: AuthError): PlainAuthMessage | null => {
  if (!error) return null;
  if (error.code === "AUTH_CANCELLED" || error.code?.startsWith("ERROR_")) return "passkeyCancelled";
  return requestFailureKey(error) ?? "passkeyFailed";
};

/** The signed-in user's id in a passkey sign-in's answer, or null. */
export const passkeyUserId = (data: unknown) => {
  const user = (data as { user?: { id?: unknown } } | null | undefined)?.user;
  return typeof user?.id === "string" ? user.id : null;
};

/** Better Auth's answer to a password sign-in for an unverified account. */
export const isUnverified = (error: AuthError) => error?.code === "EMAIL_NOT_VERIFIED";

/**
 * A password or email-code sign-in for an account with two-factor on: no
 * session yet, the authenticator's code comes next.
 */
export const needsSecondFactor = (data: unknown) =>
  typeof data === "object" &&
  data !== null &&
  (data as { twoFactorRedirect?: unknown }).twoFactorRedirect === true;

/** Why the second step can't go on: it timed out, or its tries ran out. Else null. */
export const twoFactorEnd = (error: AuthError): TwoFactorEnd | null => {
  if (error?.code === "INVALID_TWO_FACTOR_COOKIE") return "expired";
  if (error?.code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") return "tries";
  return null;
};

/** What sign-in says after the second step ended. */
export const twoFactorEndKey = {
  expired: "twoFactorExpired",
  tries: "twoFactorTooManyTries",
} satisfies Record<TwoFactorEnd, PlainAuthMessage>;
export const twoFactorEndMessage: Readonly<Record<TwoFactorEnd, string>> = {
  get expired() {
    return said(twoFactorEndKey.expired);
  },
  get tries() {
    return said(twoFactorEndKey.tries);
  },
};

/** A reset or verification token that's expired, used or made up. */
export const isBadToken = (error: AuthError) =>
  ["INVALID_TOKEN", "TOKEN_EXPIRED", "USER_NOT_FOUND"].includes(error?.code ?? "");

export const MIN_PASSWORD_LENGTH = 12;

/** Checks a new password before it's sent; null when it's fine. */
export const newPasswordProblem = (password: string, confirm: string) => {
  if (password.length < MIN_PASSWORD_LENGTH) return authMessages.passwordTooShort;
  if (password !== confirm) return authMessages.passwordsDiffer;
  return null;
};

/** Six digits, ignoring spaces a reader might copy from the email. */
export const normalizeCode = (value: string) => value.replace(/\s+/g, "");
export const isCodeShaped = (value: string) => /^\d{6}$/.test(normalizeCode(value));
