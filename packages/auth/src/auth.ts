import type { BreachCheck } from "./breachedPassword";
import type { CreateSignInCode } from "./emails";
import type { AuthLimits } from "./limits";
import type { LiveUser } from "./namedUser";

import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { generateRandomString } from "better-auth/crypto";
import { bearer, emailOTP, jwt, magicLink, twoFactor } from "better-auth/plugins";
import {
  accountSchema,
  getDb,
  JWKS_GRACE_SECONDS,
  jwksSchema,
  newError,
  passkeySchema,
  rateLimitSchema,
  sessionSchema,
  SYSTEM_USER,
  twoFactorSchema,
  USER_ROLE_NAMES,
  userSchema,
  verificationSchema,
} from "@caretook/data";
import { passwordRefused, waysIn } from "@caretook/data/domain";
import { authLogger, withLoggedFailures } from "./authLogger";
import { defaultBreachCheck, refuseBreachedPassword } from "./breachedPassword";
import { getAuthConfig } from "./config";
import {
  CONNECTOR_DISABLED_PATHS,
  connectorAuthSchema,
  connectorOAuthProvider,
  connectorRegistrationBody,
  connectorTokens,
  LOCAL_AUTH_ORIGIN,
} from "./connectors";
import { firstDemoSignIn } from "./demoFirstSignIn";
import { recordSignIn } from "./lastSignIn";
import { passkeyOnlyGate, refuseWithoutPasskey, VERIFY_EMAIL_PATH } from "./passkeyOnly";
import { isDisabledUser, noSession, wrongCode, wrongPassword } from "./disabled";
import { blankOldAddress, refuseTakenAddress } from "./emailChange";
import {
  sendChangeEmailConfirmation,
  sendResetPassword,
  sendSignInEmail,
  sendVerificationEmail,
  sendVerificationOTP,
} from "./emails";
import { allowedOrigins, clientIpHeader, clientIpKey, clientIpOf } from "./host";
import { addressKey, AUTH_LIMITS, CONNECTOR_IP_LIMIT, createAuthLimits, sessionKey } from "./limits";
import { readsLiveSession } from "./liveSession";
import { nativeHandback } from "./nativeHandback";
import { refuseOtherUser } from "./namedUser";
import {
  PASSKEY_SIGN_IN_PATH,
  PASSWORD_SIGN_IN_PATH,
  passkeyNotice,
  passkeySessionFlag,
  passwordGate,
  refuseOthersPasskey,
  refuseRegistrationSession,
} from "./passkeys";
import { disconnectAssistants, endAssistantsAfter } from "./sessionsEnded";
import { signInFacts } from "./signInFacts";
import { owesCaretookTerms } from "./terms";
import { twoFactorGate } from "./twoFactorGate";
import { twoFactorNotice } from "./twoFactorNotice";

/** The answer to a sync token asked for while Caretook's terms are owed: `legal:required`, a 403. */
const termsRequired = () =>
  APIError.from("FORBIDDEN", {
    code: "legal:required",
    message: newError({ code: "legal:required" }).message,
  });

// The email-OTP plugin's endpoints we don't use: a code only signs in.
// Resets go through the emailed link, and verification through its own link.
// Codes are sent only with the sign-in link (B-96), never on their own.
const UNUSED_OTP_PATHS = [
  "/email-otp/send-verification-otp",
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/forget-password/email-otp",
  "/email-otp/reset-password",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
];

/** The body's `email`, when the request has one. */
const bodyEmail = (body: unknown) =>
  body && typeof body === "object" && "email" in body && typeof body.email === "string" ? body.email : null;

/** What `refuseSignIn` needs of Better Auth's password settings. */
type PasswordTools = {
  hash: (password: string) => Promise<unknown>;
  config: { maxPasswordLength: number };
};

/** `body` for an address nobody has: Better Auth's own answer to a stranger. */
const forNobody = (body: unknown) => ({
  ...(body as object),
  email: `${generateRandomString(32)}@nobody.invalid`,
});

/**
 * Two refusals before Better Auth looks at the password or code, from one
 * read of the account (signInFacts.ts). Neither says more than a wrong
 * password does.
 *
 * A disabled account's password and code are answered here, exactly as a
 * wrong password or code would be: an unconfirmed account would otherwise get
 * "not verified" (and a new link), which says the password was right. The
 * password is hashed anyway, as Better Auth does for an unknown address, so
 * the answer takes as long. The session hook below is the backstop for every path.
 *
 * A code is refused by sending it on for an address nobody has: Better Auth
 * checks the request and answers as it does a stranger's, whatever was sent.
 * Under its own address the account's stored code would tell: used up or
 * expired, it has answers of its own.
 *
 * An account with a passkey and no two-factor doesn't sign in with its
 * password (passwordRule.ts). The returned body has a random password in
 * place of the sent one, so Better Auth does its own checks, lookup and
 * comparison and answers as it does any wrong password, in the same time:
 * neither "not verified" nor the two-factor step can say the sent one was
 * right. A password Better Auth refuses unread (not a string, too long) goes
 * through as sent, to fail as it does for every address. Staff whom only a
 * passkey signs in (passkeyOnly.ts) are refused the same way, two-factor on or
 * not, and an emailed code as a wrong one.
 */
const refuseSignIn = async (path: string, body: unknown, password: PasswordTools) => {
  if (path !== "/sign-in/email" && path !== "/sign-in/email-otp") return null;
  const email = bodyEmail(body);
  const facts = email ? await signInFacts({ email }) : null;
  if (!facts) return null;
  const sent = (body as { password?: unknown }).password;
  if (facts.disabled) {
    if (path === "/sign-in/email-otp") return forNobody(body);
    if (typeof sent === "string") await password.hash(sent);
    throw wrongPassword();
  }
  if (path === "/sign-in/email-otp") {
    return waysIn(facts).emailed ? null : forNobody(body);
  }
  if (!passwordRefused(facts)) return null;
  if (typeof sent !== "string" || sent.length > password.config.maxPasswordLength) return null;
  return { ...(body as object), password: generateRandomString(32) };
};

// Better Auth's own endpoints we don't serve. Name and image change only
// through our procedures, which validate them (B-335): Better Auth's
// /update-user takes any name or image, which syncs to co-members and goes
// into the owners' emails.
const UNUSED_USER_PATHS = ["/update-user"];

// The two-factor plugin's email second factor: the authenticator app (or a
// backup code) is the only second factor, so an inbox alone never signs in.
const UNUSED_TWO_FACTOR_PATHS = ["/two-factor/send-otp", "/two-factor/verify-otp"];

// The passkey plugin's rename: Account settings lists a passkey by its
// authenticator's name and the date it was added, and never renames one.
const UNUSED_PASSKEY_PATHS = ["/passkey/update-passkey"];

/**
 * Our per-address limits on the sign-in email and code sign-in (limits.ts).
 * Past the email's, the answer is the usual one and nothing is sent or
 * minted (the request stops here, before the link's token exists); past the
 * code's, it's a wrong code's, even for the right code.
 */
const limitSignIn = async (
  limits: AuthLimits,
  path: string,
  body: unknown,
): Promise<{ status: true } | undefined> => {
  if (path !== "/sign-in/magic-link" && path !== "/sign-in/email-otp") return;
  const email = bodyEmail(body);
  if (!email) return;
  if (path === "/sign-in/magic-link") {
    return (await limits.hit("signInEmail", addressKey(email))) ? undefined : { status: true };
  }
  if (!(await limits.hit("signInCode", addressKey(email)))) throw wrongCode();
};

/**
 * A connector client's registration (`/oauth2/register`, open to anyone) is
 * limited per client IP (`clientIpKey`), as /mcp is: past it a 429 with
 * Retry-After, and in production a request without a client IP is a 400.
 */
const limitRegistration = async (limits: AuthLimits, path: string, headers: Headers | undefined) => {
  if (path !== "/oauth2/register") return;
  const ip = clientIpKey(clientIpOf(headers ?? new Headers()), "auth.oauth2Register");
  if (ip === null) throw APIError.from("BAD_REQUEST", { code: "BAD_REQUEST", message: "Bad Request" });
  if (await limits.hit("connectorRegisterIp", ip)) return;
  throw new APIError(
    "TOO_MANY_REQUESTS",
    { code: "TOO_MANY_REQUESTS", message: "Too many requests: wait a minute" },
    { "retry-after": String(CONNECTOR_IP_LIMIT.windowMs / 1000) },
  );
};

/** The request's session token as sent (signed): the bearer header's, else the session cookie's. */
const sentSessionToken = (headers: Headers | undefined, cookieName: string) => {
  const bearer = headers?.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (bearer) return bearer;
  for (const part of headers?.get("cookie")?.split(";") ?? []) {
    const [name, ...value] = part.trim().split("=");
    if (name === cookieName && value.length) return value.join("=") || null;
  }
  return null;
};

/**
 * Every Better Auth request that carries a session (cookie or bearer; sign-out
 * included) counts per session (B-1011, limits.ts): past it a 429 with
 * Retry-After. Only requests from outside: our own server's calls
 * (`getAuthUser`'s session read for /rpc) count in /rpc's limits instead.
 * The token isn't checked here, so a forged one counts under its own key
 * (Better Auth's per-IP limits bound those) and then fails as usual.
 */
const limitSession = async (
  limits: AuthLimits,
  request: Request | undefined,
  headers: Headers | undefined,
  cookieName: string,
) => {
  if (!request) return;
  const token = sentSessionToken(headers, cookieName);
  if (!token) return;
  if (await limits.hit("session", sessionKey(token))) return;
  throw new APIError(
    "TOO_MANY_REQUESTS",
    { code: "TOO_MANY_REQUESTS", message: "Too many requests: wait a minute" },
    { "retry-after": String(AUTH_LIMITS.session.windowMs / 1000) },
  );
};

/**
 * A password change always ends every other session, whatever the request
 * sent: whoever else had the account loses it (and its assistants, in
 * sessionsEnded.ts). Better Auth replaces the caller's own session with a
 * new one either way.
 */
const forceRevokeOtherSessions = (path: string, body: unknown) =>
  path === "/change-password" && body && typeof body === "object"
    ? { ...body, revokeOtherSessions: true }
    : null;

/**
 * No trusted devices: whatever the request sent, `trustDevice` is false for
 * the two-factor verify endpoints, which would otherwise let that client's
 * later password sign-ins skip the second factor for 30 days (no plugin
 * option turns it off). Set, not removed: Better Auth merges a hook's body
 * over the sent one, so a removed field would come back.
 */
const refuseTrustedDevice = (path: string, body: unknown) =>
  path.startsWith("/two-factor/verify-") && body && typeof body === "object"
    ? { ...body, trustDevice: false }
    : null;

/**
 * Before every endpoint. Requests carrying a session count toward its limit
 * first (above), then one naming its user is refused under anyone else's
 * (namedUser.ts). PowerSync's token (`/token`, the jwt plugin)
 * always reads the live session, never the cookie cache, whatever the
 * request's query says (B-140): a revoked session can't open a new sync
 * connection. The path is matched exactly (liveSession.ts). A new password
 * known from a breach is refused (breachedPassword.ts). A password
 * change ends the other sessions, and a second factor never trusts the device
 * (above). An address change's link whose new address was taken meanwhile is
 * an expired one (emailChange.ts). Adding a passkey never makes a session
 * (passkeys.ts). An assistant's registration drops the
 * identity scopes it asked for (connectors.ts). Sign-in counts toward our limits
 * and refuses a disabled account, or the password of one with a passkey and
 * no two-factor (above). That comes last: nothing after it reads the password
 * as sent.
 */
const beforeHooks = (limits: AuthLimits, liveUser: LiveUser, breachCheck: BreachCheck) =>
  createAuthMiddleware(async (ctx) => {
    await limitSession(limits, ctx.request, ctx.headers, ctx.context.authCookies.sessionToken.name);
    await refuseOtherUser(ctx, liveUser);
    if (readsLiveSession(ctx.path)) return { context: { query: { ...ctx.query, disableCookieCache: true } } };
    await refuseBreachedPassword(breachCheck, ctx.path, ctx.body, ctx.context.password.config);
    const changePassword = forceRevokeOtherSessions(ctx.path, ctx.body);
    if (changePassword) return { context: { body: changePassword } };
    const verify = refuseTrustedDevice(ctx.path, ctx.body);
    if (verify) return { context: { body: verify } };
    const registration = refuseRegistrationSession(ctx.path, ctx.body);
    if (registration) return { context: { body: registration } };
    const expired = await refuseTakenAddress(ctx);
    if (expired) return { context: { query: expired } };
    await limitRegistration(limits, ctx.path, ctx.headers);
    const connectorRegistration = connectorRegistrationBody(ctx.path, ctx.body);
    if (connectorRegistration) return { context: { body: connectorRegistration } };
    const answer = await limitSignIn(limits, ctx.path, ctx.body);
    if (answer) return ctx.json(answer);
    const refused = await refuseSignIn(ctx.path, ctx.body, ctx.context.password);
    if (refused) return { context: { body: refused } };
  });

/**
 * After every endpoint: ending other or all sessions ends the account's
 * assistants too (sessionsEnded.ts), turning two-factor on or off and adding
 * or removing a passkey email the account (twoFactorNotice.ts, passkeys.ts), a password alone keeps no session on
 * an account with a passkey (passkeys.ts), nor a confirmed address where only a passkey signs in
 * (passkeyOnly.ts), and a session made by a way in the
 * two-factor plugin doesn't gate becomes a two-factor challenge
 * (twoFactorGate.ts). Before the plugins' after hooks, so the bearer plugin
 * never sees a gated session's cookie.
 */
const afterHooks = createAuthMiddleware(async (ctx) => {
  await endAssistantsAfter(ctx);
  twoFactorNotice(ctx);
  passkeyNotice(ctx);
  await passwordGate(ctx);
  await passkeyOnlyGate(ctx);
  return twoFactorGate(ctx);
});

/**
 * A new Better Auth instance. The app uses `getAuth()`'s one; tests make
 * more (two instances stand for two serverless instances), and
 * `rateLimitEnabled` turns the limits on outside production: Better Auth's
 * and our per-address ones (limits.ts). `originCheck`
 * turns on the Origin check Better Auth skips under `NODE_ENV=test`.
 * `limits` replaces our limits alone (a test's, on, with lower counts).
 * `breachCheck` replaces the environment's breached-password check.
 */
export const createAuth = ({
  rateLimitEnabled,
  originCheck,
  limits: ourLimits,
  breachCheck = defaultBreachCheck(),
}: {
  rateLimitEnabled?: boolean;
  originCheck?: boolean;
  limits?: AuthLimits;
  breachCheck?: BreachCheck;
} = {}) => {
  const { secret, secrets, baseURL, powersyncURL } = getAuthConfig();
  const ipHeader = clientIpHeader();
  if (!secret && !secrets) throw new Error("BETTER_AUTH_SECRET is not set");
  const limits =
    ourLimits ?? createAuthLimits(rateLimitEnabled === undefined ? {} : { enabled: rateLimitEnabled });

  // Set once the instance exists: the email's code comes from its own
  // email-OTP plugin, a named call's session from its own live read, never
  // the cookie cache (typed here, so the instance's type doesn't loop).
  let createSignInCode: CreateSignInCode = () => Promise.reject(new Error("auth isn't ready"));

  let liveUser: LiveUser = () => Promise.reject(new Error("auth isn't ready"));

  const instance = betterAuth({
    appName: "Caretook",
    // With a list (BETTER_AUTH_SECRETS), its first entry is current: it signs
    // session cookies and bearer tokens (checked against it alone, so making
    // a new one current signs everyone out) and encrypts new data, which
    // records its version; every listed version, and the legacy `secret` for
    // data from before the list, still decrypt (the JWKS private key). See
    // ops/runbook.md, _Rotation_.
    ...(secret ? { secret } : {}),
    ...(secrets ? { secrets } : {}),
    baseURL,
    // The native app (its WebView talks to /api/auth) only with NATIVE_APP_ORIGINS=1.
    trustedOrigins: allowedOrigins(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: userSchema,
        session: sessionSchema,
        account: accountSchema,
        verification: verificationSchema,
        jwks: jwksSchema,
        rateLimit: rateLimitSchema,
        twoFactor: twoFactorSchema,
        passkey: passkeySchema,
        ...connectorAuthSchema,
      },
    }),
    // Better Auth's limits (on only with NODE_ENV=production, check builds
    // included; get-session 100 per 10 s per client IP, sign-in 3 per 10 s),
    // counted in Postgres (`rate_limit`) so every serverless instance shares
    // them. Old rows go in the outbox cron's sweep (rateLimitService.purge).
    rateLimit: {
      storage: "database",
      ...(rateLimitEnabled === undefined ? {} : { enabled: rateLimitEnabled }),
    },
    advanced: {
      // Our tables use uuid ids with gen_random_uuid() defaults.
      database: { generateId: "uuid" },
      // The limits key on the host's client-IP header (CLIENT_IP_HEADER), as
      // /rpc's do (host.ts); unset, Better Auth's default, x-forwarded-for.
      ...(ipHeader ? { ipAddress: { ipAddressHeaders: [ipHeader] } } : {}),
      ...(originCheck === undefined ? {} : { disableOriginCheck: !originCheck }),
    },
    disabledPaths: [
      ...UNUSED_OTP_PATHS,
      ...UNUSED_USER_PATHS,
      ...UNUSED_TWO_FACTOR_PATHS,
      ...UNUSED_PASSKEY_PATHS,
      ...CONNECTOR_DISABLED_PATHS,
    ],
    hooks: { before: beforeHooks(limits, (headers) => liveUser(headers), breachCheck), after: afterHooks },
    // A disabled account never gets a session, by any path (password, link,
    // code, verification's auto sign-in, a passkey): the answer is a wrong
    // password's. Nor does another account's passkey where one was named; a
    // passkey sign-in's session says so (both passkeys.ts). Staff whom only a
    // passkey signs in get one no other way (passkeyOnly.ts).
    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const facts = await signInFacts({ id: session.userId });
            if (facts?.disabled) throw wrongPassword();
            refuseOthersPasskey(session, ctx);
            refuseWithoutPasskey(session, ctx, facts, ctx?.path === PASSKEY_SIGN_IN_PATH);
            return passkeySessionFlag(session, ctx);
          },
          // The account's lasting last sign-in (lastSignIn.ts); on the demo, the
          // first session makes the person's copies (demoFirstSignIn.ts).
          after: async (session, ctx) => {
            // A password's counts once its gate lets it through (`passwordGate`), a confirmed address's
            // likewise (`passkeyOnlyGate`).
            if (ctx?.path !== PASSWORD_SIGN_IN_PATH && ctx?.path !== VERIFY_EMAIL_PATH)
              await recordSignIn(session.userId, session.createdAt);
            await firstDemoSignIn(session.userId);
          },
        },
      },
      // An address change's confirmation is the only update it acts on (emailChange.ts).
      user: { update: { after: blankOldAddress } },
    },
    // Account settings' Devices page lists the account's sessions. Better
    // Auth's list-sessions refuses a session older than `freshAge` (a day by
    // default), which would hide the list from anyone signed in for longer.
    // Nothing else we use checks freshness (deleteUser and unlink-account are off).
    //
    // The cookie cache (B-140): a signed copy of the session in a cookie
    // stands in for Better Auth's own session read for up to 3 minutes.
    // getAuthUser still joins the live session row by id in its one query
    // (B-339), so a session revoked elsewhere is refused on the next /rpc
    // call. Staff procedures, /token (above) and the app's own session check
    // also bypass the cache. See docs/domain/auth.md.
    // The passkey plugin's registration needs a fresh session too: every live one is.
    session: {
      freshAge: 0,
      cookieCache: { enabled: true, maxAge: 180 },
      additionalFields: {
        // Set only by the session hook above, never from a request.
        signedInWithPasskey: { type: "boolean", input: false, required: false, defaultValue: false },
      },
    },
    // Accounts come only from invitations, never from
    // public sign-up. An unverified account can't sign in with a password:
    // it gets a fresh verification email and EMAIL_NOT_VERIFIED instead.
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      // A reset ends every session (above) and every assistant's connection (B-329).
      onPasswordReset: ({ user }) => disconnectAssistants(user.id),
      sendResetPassword: (data, request) => sendResetPassword(data, limits, request),
    },
    emailVerification: {
      sendVerificationEmail: (data, request) => sendVerificationEmail(data, limits, request),
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60,
    },
    user: {
      // The current inbox approves, then the new one confirms; nothing changes
      // before that. The token lifetime is emailVerification's (an hour). The
      // alias check is in the sender, after the session check: a before hook
      // would answer people with no session.
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: (data) => sendChangeEmailConfirmation(data, limits),
      },
      additionalFields: {
        // `input: false`: never settable from a sign-up or update request.
        role: { type: [...USER_ROLE_NAMES], input: false, defaultValue: "member" },
        // Our audit columns. Accounts created by the auth flow are made by the system.
        createdBy: { type: "string", input: false, returned: false, defaultValue: SYSTEM_USER.id },
        updatedBy: { type: "string", input: false, returned: false, defaultValue: SYSTEM_USER.id },
      },
    },
    // No usage data leaves our servers (see Compliance in AGENTS.md).
    telemetry: { enabled: false },
    // Log lines carry codes and ids only (authLogger.ts). `throw` hands an
    // unexpected error to `withLoggedFailures` (below), which logs it and
    // answers 500; without it the router prints the error raw.
    logger: authLogger,
    onAPIError: { throw: true },
    plugins: [
      // Two-factor sign-in with an authenticator app (TOTP) and 10 backup
      // codes, encrypted (the default). Setup takes effect only once a code
      // verifies (no `skipVerificationOnEnable`); enabling, new codes and
      // turning it off need the password (no `allowPasswordless`); no trusted
      // devices (the before hook forces `trustDevice` off). The plugin gates password sign-in; twoFactorGate.ts the
      // other ways in. Its own limit on /two-factor/* (3 per 10 s per IP)
      // and its per-challenge attempt count stay. First: plugins' after hooks
      // run in this order, and the bearer plugin's must see the password
      // sign-in's session cookie already gone, or it sends a
      // `set-auth-token` for the session the challenge replaced.
      twoFactor({ issuer: "Caretook" }),
      // `Authorization: Bearer <session token>` for Capacitor, where cookies
      // don't work. Only the signed token (the `set-auth-token` header) is
      // accepted, never the raw one stored in the session table (B-330): a
      // copy of that table is no account takeover without the secret.
      bearer({ requireSignature: true }),
      // The passkey handback for the native app (nativeHandback.ts): the
      // session a passkey signed in on the web origin, handed to the app.
      nativeHandback(),
      // Passkeys (WebAuthn), added in Account settings, for signing in from
      // the email box. The relying party id and origin come from `baseURL`.
      // Discoverable (the email box's autofill finds them) and verified
      // (Face ID, Touch ID or the device's PIN), which makes a passkey
      // sign-in two-factor: its session is never gated (twoFactorGate.ts).
      // Better Auth's own per-IP limit covers its paths; ours, per address,
      // don't (a passkey sign-in sends none). A disabled account is refused
      // by the session hook above.
      passkey({
        rpName: "Caretook",
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
      // "Send email": one email with the link and a code
      // (B-96), existing accounts only.
      magicLink({
        disableSignUp: true,
        expiresIn: 5 * 60,
        storeToken: "hashed",
        sendMagicLink: (data, ctx) =>
          sendSignInEmail(data, (email) => createSignInCode(email), ctx?.headers ?? ctx?.request?.headers),
      }),
      emailOTP({
        disableSignUp: true,
        otpLength: 6,
        expiresIn: 5 * 60,
        allowedAttempts: 3,
        storeOTP: "hashed",
        sendVerificationOTP,
      }),
      // Short-lived JWTs (and a JWKS endpoint) for PowerSync and workers.
      jwt({
        // No `set-auth-jwt` header on every get-session (nothing reads it):
        // /token mints them. Signing one cost each /rpc lookup a key read
        // and a disabled-account check, and failed it for a disabled one (B-140).
        disableSettingJwtHeader: true,
        // `pnpm auth:rotate-jwks` expires the signing key; the next token
        // makes a new one. The old public key stays in the JWKS for an hour,
        // so tokens it signed (15 minutes at most) verify until they expire.
        jwks: { gracePeriod: JWKS_GRACE_SECONDS },
        jwt: {
          // PowerSync only accepts tokens addressed to it (its instance URL on Cloud).
          ...(powersyncURL ? { audience: powersyncURL } : {}),
          expirationTime: "15m",
          // No token for a disabled account (its sessions are gone too; this
          // covers a request already under way): the answer is "no session".
          // None either while Caretook's terms are owed: a 403, not a 401
          // (which the device takes for a lost session), so PowerSync asks
          // again and sync starts by itself once they're agreed to.
          definePayload: async ({ user }) => {
            if (await isDisabledUser(user.id)) throw noSession();
            if (await owesCaretookTerms(user.id)) throw termsRequired();
            return { sub: user.id, role: (user as { role?: string }).role };
          },
        },
      }),
      // Members' own AI assistants: OAuth 2.1 for /mcp.
      connectorOAuthProvider(baseURL ?? LOCAL_AUTH_ORIGIN),
      connectorTokens(baseURL ?? LOCAL_AUTH_ORIGIN),
    ],
  });
  createSignInCode = (email) => instance.api.createVerificationOTP({ body: { email, type: "sign-in" } });
  liveUser = async (headers) => {
    const query = { disableCookieCache: true, disableRefresh: true };
    return (await instance.api.getSession({ headers, query }))?.user ?? null;
  };
  const handler = withLoggedFailures(instance.handler);
  return { ...instance, handler, fetch: handler };
};

export type Auth = ReturnType<typeof createAuth>;

let auth: Auth | undefined;

/** The Better Auth instance, created on first use (it needs env vars and the db). */
export const getAuth = () => (auth ??= createAuth());
