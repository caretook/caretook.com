import type { AppError } from "@caretook/data";
import type { Language } from "@caretook/data/language";
import type { Queued } from "@caretook/notifications";

import { isError, logError } from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { waysIn } from "@caretook/data/domain";
import { languageFromCookies, parseAcceptLanguage, requestedLanguage } from "@caretook/data/language";
import { inBackground, notify, recipientLanguage } from "@caretook/notifications";
import { createHash, randomUUID } from "node:crypto";
import type { AuthLimits } from "./limits";

import { isDisabledEmail, isDisabledUser } from "./disabled";
import { CHANGE_CONFIRMATION, changeTokenOf, isInboxOfAnother } from "./emailChange";
import { addressKey } from "./limits";
import { signInFacts } from "./signInFacts";

// Better Auth's email callbacks, sent through @caretook/notifications' outbox.
//
// Every callback queues its email in the background and returns at once:
// awaiting it would make a request for an existing account slower than one
// for an unknown address, which tells a stranger who has an account. The
// screens say the same thing either way (apps/web's sign-in and reset pages).
// Links are built by the templates from APP_URL, never from Better Auth's
// `url` (its origin comes from config too, but the templates own the paths).
//
// A disabled account gets none of these: each sender
// checks in the background, after the answer, and sends nothing, so the
// response is the one an unknown address gets.
//
// A signed-out request's email (sign-in, reset, verification) is in the
// language the request names, as its page is: the cookie, then the
// browser's languages. One that names none, and every other email, is in the
// account's saved language, else English (notify's default).
//
// On the demo (`APP_ENV=demo`) the verification and sign-in emails are its own
// (`demoFirstLink`, `demoBackLink`): the same links, in the demo's words.
//
// Reset, verification and address-change emails count toward a per-address limit (limits.ts,
// B-1011), also in the background: past it nothing is queued, and the answer
// is the one every request gets.

/** The language a request names: its language cookie, then its browser's first language we speak. */
export const requestLanguage = (headers: Headers | null | undefined): Language | undefined => {
  if (!headers) return undefined;
  return requestedLanguage({
    cookie: languageFromCookies(headers.get("cookie")),
    browserLanguages: parseAcceptLanguage(headers.get("accept-language")),
  });
};

/** The outbox keys on a hash, so a raw token is never part of a key. */
export const keyFor = (name: string, secret: string) =>
  `${name}:${createHash("sha256").update(secret).digest("base64url")}`;

/** Logs a `notify` that returned an error. */
export const logFailure = (name: string) => (queued: Queued | AppError) => {
  if (isError(queued)) logError("auth: couldn't queue an email", queued, { notification: name });
};

/** An app path other than the bare root (Better Auth's default callback). */
const appPath = (value: string | null | undefined) =>
  value && value !== "/" && /^\/(?!\/)/.test(value) ? value : undefined;

/** The `callbackURL` Better Auth put on its own link, if it's an app path. */
const callbackPathOf = (url: string) => {
  try {
    return appPath(new URL(url).searchParams.get("callbackURL"));
  } catch {
    return undefined;
  }
};

type AuthEmailUser = { email: string; name?: string | null };

/**
 * Better Auth's one callback for `/verify-email` links: a new account's, and
 * an address change's second one (`user.email` is then the new address).
 */
export const sendVerificationEmail = (
  {
    user,
    url,
    token,
  }: {
    user: AuthEmailUser & { emailVerified: boolean };
    url: string;
    token: string;
  },
  limits: AuthLimits,
  request?: Request,
) => {
  const next = callbackPathOf(url);
  const change = changeTokenOf(token);
  const language = requestLanguage(request?.headers);
  inBackground(async () => {
    if (!(await limits.hit("verificationEmail", addressKey(user.email)))) return;
    if (change?.requestType === CHANGE_CONFIRMATION) {
      // For an unverified account Better Auth skips the current inbox's
      // approval and comes straight here. `user` is the account it decided
      // on, with only the address swapped for the new one.
      if (!user.emailVerified) return;
      // By id: the new address isn't the account's yet.
      if (await isDisabledUser(change.userId)) return;
      // The new inbox has no account yet: the account's own language, by its current address.
      const saved = await recipientLanguage(change.email);
      // Couldn't read it: logged, and the email goes out in notify's default.
      if (isError(saved))
        logError("auth: couldn't read an email's language", saved, { notification: "confirmNewEmail" });
      logFailure("confirmNewEmail")(
        await notify("confirmNewEmail", {
          to: user.email,
          language: isError(saved) ? undefined : saved,
          data: { name: user.name ?? undefined, token },
          idempotencyKey: keyFor("confirmNewEmail", `${token}:${randomUUID()}`),
        }),
      );
      return;
    }
    if (await isDisabledEmail(user.email)) return;
    if (isDemoEnv(process.env.APP_ENV)) {
      logFailure("demoFirstLink")(
        await notify("demoFirstLink", {
          to: user.email,
          language,
          data: { token, ...(next ? { next } : {}) },
          // Keyed on its own, as verifyEmail is (below).
          idempotencyKey: keyFor("demoFirstLink", `${token}:${randomUUID()}`),
        }),
      );
      return;
    }
    logFailure("verifyEmail")(
      await notify("verifyEmail", {
        to: user.email,
        language,
        data: { name: user.name ?? undefined, token, ...(next ? { next } : {}) },
        // The token is a JWT whose `iat` is in whole seconds, so two sends in
        // one second ("Send a new link" right after signing in) share it: key
        // each send on its own, or the outbox drops the second as a repeat.
        idempotencyKey: keyFor("verifyEmail", `${token}:${randomUUID()}`),
      }),
    );
  });
  return Promise.resolve();
};

/**
 * A signed-in member asked to change their address: the current inbox gets
 * the approval link, unless another account has the new inbox (an alias
 * Better Auth's exact lookup missed). Everything here, refusals included,
 * runs after the answer, which is the same for every address.
 */
export const sendChangeEmailConfirmation = (
  { user, newEmail, token }: { user: AuthEmailUser & { id: string }; newEmail: string; token: string },
  limits: AuthLimits,
) => {
  inBackground(async () => {
    if (!(await limits.hit("verificationEmail", addressKey(user.email)))) return;
    if (await isDisabledUser(user.id)) return;
    if (await isInboxOfAnother(newEmail, user.id)) return;
    logFailure("approveEmailChange")(
      await notify("approveEmailChange", {
        to: user.email,
        data: { name: user.name ?? undefined, newEmail, token },
        // Keyed on its own, as verifyEmail is: two requests in one second share a token.
        idempotencyKey: keyFor("approveEmailChange", `${token}:${randomUUID()}`),
      }),
    );
  });
  return Promise.resolve();
};

export const sendResetPassword = (
  { user, token }: { user: AuthEmailUser; token: string },
  limits: AuthLimits,
  request?: Request,
) => {
  const language = requestLanguage(request?.headers);
  inBackground(async () => {
    if (!(await limits.hit("resetEmail", addressKey(user.email)))) return;
    if (await isDisabledEmail(user.email)) return;
    logFailure("resetPassword")(
      await notify("resetPassword", {
        to: user.email,
        language,
        data: { name: user.name ?? undefined, token },
        idempotencyKey: keyFor("resetPassword", token),
      }),
    );
  });
  return Promise.resolve();
};

/** Makes a sign-in code for an address and stores it hashed (auth.ts passes it in). */
export type CreateSignInCode = (email: string) => Promise<string>;

/**
 * "Send email" (B-96): one email with the magic link and a
 * 6-digit code. Better Auth's magic-link plugin calls this for any address
 * (it would create the account on first use; ours has `disableSignUp`). Only
 * an existing, enabled account gets a code and an email; the check runs after the
 * response. The code is the email-OTP plugin's own (`createSignInCode`, its
 * server-only `createVerificationOTP`), so `signIn.emailOtp` checks it.
 */
export const sendSignInEmail = (
  { email, url, token }: { email: string; url: string; token: string },
  createSignInCode: CreateSignInCode,
  headers?: Headers,
) => {
  const language = requestLanguage(headers);
  inBackground(async () => {
    const facts = await signInFacts({ email });
    if (!facts || facts.disabled) return;
    if (!waysIn(facts).emailed) {
      // Staff whom only a passkey signs in (passkeyOnly.ts): their inbox says so, with no link and no code.
      logFailure("passkeyOnlySignIn")(
        await notify("passkeyOnlySignIn", {
          to: email,
          language,
          data: {},
          idempotencyKey: keyFor("passkeyOnlySignIn", token),
        }),
      );
      return;
    }
    const next = callbackPathOf(url);
    if (isDemoEnv(process.env.APP_ENV)) {
      // No code: the demo's sign-in page has nowhere to type one.
      logFailure("demoBackLink")(
        await notify("demoBackLink", {
          to: email,
          language,
          data: { token, ...(next ? { next } : {}) },
          idempotencyKey: keyFor("demoBackLink", token),
        }),
      );
      return;
    }
    const code = await createSignInCode(email).catch((error: unknown) => {
      logError("auth: couldn't create a sign-in code", error, { notification: "signInEmail" });
      return undefined;
    });
    if (!code) return;
    logFailure("signInEmail")(
      await notify("signInEmail", {
        to: email,
        language,
        data: { token, code, ...(next ? { next } : {}) },
        idempotencyKey: keyFor("signInEmail", token),
      }),
    );
  });
  return Promise.resolve();
};

/**
 * The email-OTP plugin requires a sender, but nothing sends a code on its
 * own: its send endpoint is off (auth.ts), and sign-in codes go out with the
 * link in `sendSignInEmail`.
 */
export const sendVerificationOTP = () => Promise.resolve();

/**
 * An access code's sign-up (/join/:code) with an address that already has an
 * account: nothing is created, the page says "check your email" as it does
 * for a new address, and the account's owner gets this. Queued in the
 * background like the other auth emails, so the answer takes no longer.
 * Keyed on the address, the code and the day, so repeats send one email.
 */
export const sendAccessCodeExistingAccount = (email: string, code: string) => {
  const day = new Date().toISOString().slice(0, 10);
  inBackground(async () => {
    if (await isDisabledEmail(email)) return;
    logFailure("accessCodeExistingAccount")(
      await notify("accessCodeExistingAccount", {
        to: email,
        data: {},
        idempotencyKey: keyFor("accessCodeExistingAccount", `${email}:${code}:${day}`),
      }),
    );
  });
};
