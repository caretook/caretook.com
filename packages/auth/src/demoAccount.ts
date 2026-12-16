import type { AppError } from "@caretook/data";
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
import { getAuth } from "./auth";
import { accountForInbox, inputRefusal, isInboxTaken, signUpRefusal } from "./tickets";

// The demo's start page (`APP_ENV=demo` only): a visitor gives an email
// address and gets a link. No ticket, no password and no acceptance box: the
// account is made unconfirmed, and the confirmation email's link signs in.

export type StartDemoInput = {
  email: string;
  /** The caller's address (for the sign-up limits only; never stored). */
  clientIp?: string | null;
  /** The request's headers: the sign-in email is in the language they name. */
  headers?: Headers;
};

export type StartDemoOptions = {
  /** The limits to count against; production's by default (tests pass their own, on). */
  limits?: AuthLimits;
  /** The environment; `process.env` by default. */
  env?: { APP_ENV?: string };
};

/** Where the confirmation link signs the visitor in to. */
const DEMO_HOME = "/app";

const isDemo = (env: { APP_ENV?: string }) => env.APP_ENV?.trim() === "demo";

/** The account's name: the address's part before the @. */
const nameOf = (address: string) => address.slice(0, address.lastIndexOf("@"));

/**
 * Better Auth's own confirmation email for an unconfirmed account (its link
 * confirms the address and signs in), or its sign-in email (the link and a
 * code, as `/sign-in` asks for it) for a confirmed one. Both senders queue
 * in the background and check a disabled account and the per-address
 * limits there. A failure is logged: the answer stays the same.
 */
const sendLink = async (account: { email: string; emailVerified: boolean }, headers: Headers) => {
  try {
    const api = getAuth().api;
    if (account.emailVerified) {
      await api.signInMagicLink({ body: { email: account.email, callbackURL: DEMO_HOME }, headers });
    } else {
      await api.sendVerificationEmail({ body: { email: account.email, callbackURL: DEMO_HOME }, headers });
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
  { email, clientIp, headers = new Headers() }: StartDemoInput,
  { limits, env = process.env }: StartDemoOptions = {},
): Promise<{ email: string } | AppError> => {
  if (!isDemo(env)) return newError({ code: "demo:off" });
  const address = normalizeInviteEmail(email);
  const invalid = inputRefusal(nameOf(address), address);
  if (invalid) return invalid;
  const answer = { email: address };
  if (await signUpRefusal({ kind: "demo" }, address, { clientIp, ...(limits ? { limits } : {}) })) {
    return answer;
  }

  const existing = await accountForInbox(address);
  if (isError(existing)) return existing;
  if (existing) {
    await sendLink(existing, headers);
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
  await sendLink(created, headers);
  return answer;
};
