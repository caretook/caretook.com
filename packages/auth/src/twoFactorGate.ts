import type { createAuthMiddleware } from "better-auth/api";

import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";

/** The context a hook's handler gets (`createAuthMiddleware`). */
export type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/**
 * The two-factor plugin's own names for a sign-in challenge, read here alone:
 * its signed cookie, holding the challenge's verification key, which maps to
 * the user, and the key of that challenge's attempt count. The plugin's
 * verify endpoints (`/two-factor/verify-totp`, `verify-backup-code`) finish
 * any challenge made with them. twoFactor.int.test.ts pins them to the
 * plugin's own password sign-in, so an upgrade that changes them fails there.
 */
export const twoFactorPlugin = {
  cookie: "two_factor",
  /** How long a challenge lasts (the plugin's `twoFactorCookieMaxAge` default). */
  maxAgeSeconds: 10 * 60,
  newChallengeKey: () => `2fa-${generateRandomString(20)}`,
  attemptsKey: (challengeKey: string) => `2fa-attempts-${challengeKey}`,
} as const;

/** The answer to a sign-in that still needs the second factor: the plugin's own. */
export const TWO_FACTOR_ANSWER = { twoFactorRedirect: true, twoFactorMethods: ["totp"] };

/**
 * Ways in that make a session the plugin doesn't gate (it gates only
 * `/sign-in/email`): the email code, the email link and verification's
 * automatic sign-in. Every new path that makes a session belongs here.
 *
 * Bar one, on purpose: a passkey sign-in (`/passkey/verify-authentication`).
 * A passkey is discoverable and user-verified (Face ID, Touch ID or the
 * device's PIN: auth.ts), so it is the second factor itself; its session is
 * never swapped for a challenge (passkey.int.test.ts says so). It is the only
 * session-making path left ungated. (Adding a passkey makes none: passkeys.ts.)
 */
const GATED_PATHS: ReadonlySet<string> = new Set([
  "/sign-in/email-otp",
  "/magic-link/verify",
  "/verify-email",
]);

/** The app's home, where sign-in goes when `redirectTo` is left out. */
const APP_HOME = "/app";

/** An app path to carry on to: our own origin's, never `//host` or a control character. */
const appPath = (to: string) => {
  if (
    !to.startsWith("/") ||
    to.startsWith("//") ||
    [...to].some((c) => c < " " || c === "\x7f" || c === "\\")
  )
    return null;
  return to === APP_HOME ? null : to;
};

/**
 * Where an email link lands while two-factor waits: sign-in's code step,
 * then the link's own target. The same URL as the web app's
 * `accountUrls.twoFactor` (a home or unsafe target is left out).
 */
export const twoFactorStepUrl = (redirectTo: string) => {
  const to = appPath(redirectTo);
  return `/sign-in?${new URLSearchParams({ step: "two-factor", ...(to ? { redirectTo: to } : {}) }).toString()}`;
};

/**
 * Records a sign-in challenge for `userId`, as the plugin does after a
 * password: the challenge (key → user) and its attempt count in
 * `verification`, and the signed cookie that names it.
 */
export const challenge = async (ctx: HookContext, userId: string) => {
  const key = twoFactorPlugin.newChallengeKey();
  const expiresAt = new Date(Date.now() + twoFactorPlugin.maxAgeSeconds * 1000);
  await ctx.context.internalAdapter.createVerificationValue({ value: userId, identifier: key, expiresAt });
  await ctx.context.internalAdapter.createVerificationValue({
    value: "0",
    identifier: twoFactorPlugin.attemptsKey(key),
    expiresAt,
  });
  const cookie = ctx.context.createAuthCookie(twoFactorPlugin.cookie, {
    maxAge: twoFactorPlugin.maxAgeSeconds,
  });
  await ctx.setSignedCookie(cookie.name, key, ctx.context.secret, cookie.attributes);
};

/**
 * Takes back the session this request just made: its row, its cookie and the
 * cookie cache's copy. With no session cookie left, the bearer plugin, whose
 * hook runs after ours, sets no `set-auth-token`.
 */
export const endNewSession = async (ctx: HookContext, token: string) => {
  deleteSessionCookie(ctx, true);
  await ctx.context.internalAdapter.deleteSession(token);
  ctx.context.setNewSession(null);
};

/**
 * After every endpoint (auth.ts's after hook): when a gated path has just
 * made a session for a user with two-factor on, that session goes
 * (`endNewSession`) and a challenge takes its place. The code answers as a password sign-in does;
 * the link and verification redirect to sign-in's code step, which goes on
 * to the link's `callbackURL`. A session the request already had (verifying
 * while signed in) stays.
 */
export const twoFactorGate = async (ctx: HookContext) => {
  if (!GATED_PATHS.has(ctx.path)) return;
  const created = ctx.context.newSession;
  if (!created || created.session.id === ctx.context.session?.session.id) return;
  // Read from the table, not the session's copy of the user.
  const user = (await ctx.context.internalAdapter.findUserById(created.user.id)) as {
    twoFactorEnabled?: boolean | null;
  } | null;
  if (!user?.twoFactorEnabled) return;

  await endNewSession(ctx, created.session.token);
  await challenge(ctx, created.user.id);

  const callbackURL: unknown = (ctx.query as { callbackURL?: unknown } | undefined)?.callbackURL;
  if (ctx.path === "/sign-in/email-otp" || typeof callbackURL !== "string" || !callbackURL) {
    return ctx.json(TWO_FACTOR_ANSWER);
  }
  throw ctx.redirect(twoFactorStepUrl(callbackURL));
};
