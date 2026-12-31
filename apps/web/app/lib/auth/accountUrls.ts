import { AGREE_PATH, PASSKEY_OFFER_PATH, RESET_PASSWORD_PATH } from "@caretook/data/domain";
import { safeRedirect } from "../core/redirect";
import { searchString } from "../core/urls";

// The account pages outside /app: sign-in (and its two methods), password
// reset, email verification and Caretook's terms. Like `appUrls`, but for the pages outside
// /app. Pure; unit-tested in web:unit.

/** A password, or one email with a sign-in link and a code (B-96). */
export const SIGN_IN_METHODS = ["password", "email"] as const;
export type SignInMethod = (typeof SIGN_IN_METHODS)[number];

/** The separate link and code options before B-96; older emails still link to them. */
const EMAIL_ALIASES = ["link", "code"];

/** `?with=` on /sign-in; anything unknown is the password form. */
export const parseSignInMethod = (value: string | null | undefined): SignInMethod => {
  if (value && EMAIL_ALIASES.includes(value)) return "email";
  return (SIGN_IN_METHODS as readonly (string | null | undefined)[]).includes(value)
    ? (value as SignInMethod)
    : "password";
};

/** Why sign-in starts over from the second step: its 10 minutes, or its tries, ran out. */
export const TWO_FACTOR_ENDS = ["expired", "tries"] as const;
export type TwoFactorEnd = (typeof TWO_FACTOR_ENDS)[number];

/** `?reason=two-factor-<end>` on /sign-in; null for any other reason. */
export const parseTwoFactorEnd = (reason: string | null | undefined): TwoFactorEnd | null =>
  TWO_FACTOR_ENDS.find((end) => reason === `two-factor-${end}`) ?? null;

/** Only a path other than /app's default is carried, to keep links short. */
const nextParam = (to: string | null | undefined) => {
  const next = safeRedirect(to);
  return next === safeRedirect(null) ? undefined : next;
};

/** Is the person signing in on their way back to an invite: do they have a way in already? */
export const isInvited = (redirectTo: string) => redirectTo.startsWith(accountUrls.invite(""));

export const accountUrls = {
  signIn: (method: SignInMethod = "password", redirectTo?: string | null) =>
    `/sign-in${searchString({ with: method === "password" ? undefined : method, redirectTo: nextParam(redirectTo) })}`,
  /** The second step, the authenticator's code (the server sends an emailed link's sign-in here too). */
  twoFactor: (redirectTo?: string | null) =>
    `/sign-in${searchString({ step: "two-factor", redirectTo: nextParam(redirectTo) })}`,
  /**
   * Sign-in's passkey step: the passkey alone, for someone signed in another
   * way whom /admin asks to sign in with theirs (B-3116), then on to `redirectTo`.
   */
  passkeyStep: (redirectTo?: string | null) =>
    `/sign-in${searchString({ step: "passkey", redirectTo: nextParam(redirectTo) })}`,
  /** Back to the password form when the second step has ended. */
  twoFactorEnded: (end: TwoFactorEnd, redirectTo?: string | null) =>
    `/sign-in${searchString({ reason: `two-factor-${end}`, redirectTo: nextParam(redirectTo) })}`,
  /** Where an expired or used magic link lands (Better Auth adds `error=`). */
  magicLinkError: () => "/sign-in?with=email&expired=1",
  resetPassword: () => RESET_PASSWORD_PATH,
  /** An invite link's page (the token is base64url, so it needs no escaping). */
  invite: (token: string) => `/invite/${encodeURIComponent(token)}`,
  /** The same page right after signing up on it; only the URL differs (B-666). */
  inviteSignedUp: (token: string) => `/invite/${encodeURIComponent(token)}?signedUp=1`,
  /** An app's email invite's page, in the app's name (`/accounts/<slug>/invite/<token>`). */
  appInvite: (slug: string, token: string) =>
    `/accounts/${encodeURIComponent(slug)}/invite/${encodeURIComponent(token)}`,
  /** An app's invites page, where its admins invite people (`/accounts/<slug>/invites`). */
  appInvites: (slug: string, page?: number) =>
    `/accounts/${encodeURIComponent(slug)}/invites${searchString({ page: page && page > 1 ? String(page) : undefined })}`,
  /** The page to type a staff access code into. */
  enterCode: () => "/join",
  /** A staff access code's page (`/join/CARE-…`): an account and a new care group. */
  join: (code: string) => `/join/${encodeURIComponent(code)}`,
  /**
   * The passkey page after a sign-in without one (B-3117), then on to `next`:
   * it asks for the account's passkey, or offers to set one up. The demo's
   * email links to it too (`PASSKEY_ASK_URL`).
   * An offer already is left as it is: a link's sign-in on a two-factor
   * account carries it through the code step, and it wraps once.
   */
  passkeyOffer: (next?: string | null) => {
    const to = safeRedirect(next);
    if (to === PASSKEY_OFFER_PATH || to.startsWith(`${PASSKEY_OFFER_PATH}?`)) return to;
    return `${PASSKEY_OFFER_PATH}${searchString({ next: nextParam(to) })}`;
  },
  /** Caretook's terms, asked before anything else of an account that owes them, then on to `redirectTo`. */
  agree: (redirectTo?: string | null) =>
    `${AGREE_PATH}${searchString({ redirectTo: nextParam(redirectTo) })}`,
  verifyEmail: (email?: string | null, next?: string | null) =>
    `/verify-email${searchString({ email: email?.trim() || undefined, next: nextParam(next) })}`,
};
