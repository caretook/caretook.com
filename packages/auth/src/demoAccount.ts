import type { AppError } from "@caretook/data";
import type { Language } from "@caretook/data/language";
import type { AuthLimits } from "./limits";

import {
  isError,
  logError,
  newError,
  normalizeInviteEmail,
  SYSTEM_USER,
  userModel,
  withTransaction,
} from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";
import { getAuth } from "./auth";
import { getAuthConfig } from "./config";
import { accountForInbox, inputRefusal, isInboxTaken, signUpRefusal } from "./tickets";

// The demo's start page (`APP_ENV=demo` only): a visitor gives an email
// address and gets a link. No ticket, no password and no acceptance box: the
// account is made unconfirmed, and the confirmation email's link signs in.

export type StartDemoInput = {
  email: string;
  /** The caller's address (for the sign-up limits only; never stored). */
  clientIp?: string | null;
  /** The start page's language: the email is in it (none: the account's saved language, else English). */
  language?: Language;
};

export type StartDemoOptions = {
  /** The limits to count against; production's by default (tests pass their own, on). */
  limits?: AuthLimits;
  /** The environment; `process.env` by default. */
  env?: { APP_ENV?: string };
  /**
   * Called once when the address is valid and within the sign-up limits, before the account
   * lookup; never outside the demo, for an invalid address or past the limits. The answer
   * doesn't change: the caller can't tell a refusal either.
   */
  onAccepted?: () => void;
};

/** Where the confirmation link signs the visitor in to. */
const DEMO_HOME = "/app";

/**
 * Where a returning visitor's link does: the web app's passkey page
 * (`accountUrls.passkeyOffer`), which asks for the account's passkey if it
 * has one, then goes on to /app. `ask=1`: it never offers to set one up.
 */
const DEMO_BACK = "/passkey-offer?ask=1";

/**
 * The headers the senders read the email's language from (emails.ts's
 * `requestLanguage`): a browser asking for the page's language. Not the
 * language cookie: a request with a cookie must name a trusted origin.
 */
const headersFor = (language: Language | undefined) =>
  new Headers(language ? { "accept-language": language } : {});

/** The account's name: the address's part before the @. */
const nameOf = (address: string) => address.slice(0, address.lastIndexOf("@"));

/**
 * Better Auth's own confirmation link for an unconfirmed account (it
 * confirms the address and signs in), or its sign-in link for a confirmed
 * one; on the demo the senders word both as the demo's (emails.ts). Both senders queue
 * in the background and check a disabled account and the per-address
 * limits there. A failure is logged: the answer stays the same. The email
 * is in `language` when given (`headersFor`); the confirmation's sender reads
 * only a request's headers, so it gets a request standing in for the page's.
 */
const sendLink = async (account: { email: string; emailVerified: boolean }, language?: Language) => {
  try {
    const api = getAuth().api;
    const body = { email: account.email, callbackURL: account.emailVerified ? DEMO_BACK : DEMO_HOME };
    const headers = headersFor(language);
    if (account.emailVerified) {
      await api.signInMagicLink({ body, headers });
    } else {
      const url = new URL("/api/auth/send-verification-email", getAuthConfig().baseURL ?? "http://localhost");
      await api.sendVerificationEmail({
        body,
        headers,
        request: new Request(url, { method: "POST", headers }),
      });
    }
  } catch (error) {
    logError("demo: couldn't send the link", error);
  }
};

/**
 * Start a demo for `email`: the same `{ email }` answer (the typed address)
 * whether or not it has an account, and past the sign-up limits too. With no
 * account for its inbox (`emailKey`), it makes one, unconfirmed, with no
 * password and no acceptance, and emails the confirmation; an unconfirmed
 * account gets the confirmation again; a confirmed one the sign-in email.
 * Each goes to the account's own address, which may be another alias of the
 * inbox than the one typed. Outside the demo: `demo:off`, nothing written.
 * An address that can't be stored gets the form's error
 * (`accessCodeService:invalid`), the same for every address.
 */
export const startDemo = async (
  { email, clientIp, language }: StartDemoInput,
  { limits, env = process.env, onAccepted }: StartDemoOptions = {},
): Promise<{ email: string } | AppError> => {
  if (!isDemoEnv(env.APP_ENV)) return newError({ code: "demo:off" });
  const address = normalizeInviteEmail(email);
  const invalid = inputRefusal(nameOf(address), address);
  if (invalid) return invalid;
  const answer = { email: address };
  if (await signUpRefusal({ kind: "demo" }, address, { clientIp, ...(limits ? { limits } : {}) })) {
    return answer;
  }
  onAccepted?.();

  const existing = await accountForInbox(address);
  if (isError(existing)) return existing;
  if (existing) {
    await sendLink(existing, language);
    return answer;
  }

  const created = await withTransaction(async (tx) => {
    const user = await userModel.create({
      authUser: SYSTEM_USER,
      tx,
      data: { email: address, name: nameOf(address), emailVerified: false },
    });
    if (isError(user)) return user;
    return user ?? newError({ code: "baseModel:create:nothingCreated" });
  });
  if (isError(created)) {
    // Two starts for one inbox at once: the unique email key decides, and
    // the one that made the account sends its confirmation.
    return isInboxTaken(created) ? answer : created;
  }
  await sendLink(created, language);
  return answer;
};
