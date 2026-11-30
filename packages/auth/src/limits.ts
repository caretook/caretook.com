import type { RateLimiter } from "@caretook/data";

import { createRateLimiter, postgresStore } from "@caretook/data";
import { createHash } from "node:crypto";

// Our own limits on sign-in and sign-up (account-security slice 2), on top
// of Better Auth's per-IP ones, in our limiter (the Postgres store, so every
// instance shares one count). Per address, so a guesser spread over many
// machines still gets few tries, and an inbox can't be flooded:
//   - sign-in emails (the link and code, B-328): 5 an hour per address;
//   - code sign-in: 10 tries an hour per address. Every try counts before
//     the code is checked, so guesses sent at once can't race past it (a
//     right code is one try);
//   - sign-up with any ticket (an email invite, a link, an access code):
//     per client IP, and per email domain but the big public providers'
//     (PUBLIC_MAIL_DOMAINS), so a catch-all domain can't mint accounts;
//     a link's also per link (B-333);
//   - connector client registration (`/oauth2/register`, B-337): per client
//     IP, as /mcp is (`CONNECTOR_IP_LIMIT`);
//   - password-reset and verification emails (an address change's count
//     as verification; B-1011): 5 an hour per
//     address each, counted after the answer, as the email is queued;
//   - every Better Auth request carrying a session (cookie or bearer):
//     300 a minute per session (the token, hashed), past it a 429.
// Past a limit the answer is the one an unknown address, a wrong code or a
// used-up ticket gets. On only in production (check builds included) unless a
// test turns them on.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Requests one client IP may make a minute to /mcp (before its token is
 * checked) and to `/oauth2/register` (B-337): a cap on the database work
 * anyone can cause without a connection of their own. Assistants call from
 * their vendor's servers, so many members' connections share an address:
 * it's ten connections' worth of the per-connection limit (MCP_RATE_LIMIT).
 */
export const CONNECTOR_IP_LIMIT = { limit: 600, windowMs: MINUTE } as const;

export const AUTH_LIMITS = {
  signInEmail: { limit: 5, windowMs: HOUR },
  signInCode: { limit: 10, windowMs: HOUR },
  // A household signing up from one network, with room for typos.
  signUpIp: { limit: 10, windowMs: HOUR },
  // A link shared with a family or a care team, at most this many an hour.
  linkSignUpLink: { limit: 30, windowMs: HOUR },
  connectorRegisterIp: CONNECTOR_IP_LIMIT,
  resetEmail: { limit: 5, windowMs: HOUR },
  verificationEmail: { limit: 5, windowMs: HOUR },
  session: { limit: 300, windowMs: MINUTE },
  // A clinic or a company signing its people up at once (public providers aside).
  signUpDomain: { limit: 20, windowMs: HOUR },
} as const;

/**
 * Big public mail providers: their addresses are many people's, so sign-up
 * isn't limited per domain for them (per IP still is).
 */
export const PUBLIC_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "fastmail.com",
]);

export type AuthLimitName = keyof typeof AUTH_LIMITS;

/** An address's key: normalized as accounts are (case, spaces), then hashed, so no address is stored. */
export const addressKey = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("base64url");

/**
 * A session's key: the token's hash. A cookie and a bearer header carry the
 * token signed (`<token>.<signature>`, maybe URL-encoded); the signature is
 * dropped, so both forms of one session share a key.
 */
export const sessionKey = (signedToken: string) => {
  let value = signedToken;
  try {
    value = decodeURIComponent(signedToken);
  } catch {
    // Not URL-encoded: keyed as it is.
  }
  const token = value.split(".")[0] ?? value;
  return createHash("sha256").update(token).digest("base64url");
};

export type AuthLimits = {
  /** Count a hit on `name` for `key`; false when it's over the limit. Always true when the limits are off. */
  hit: (name: AuthLimitName, key: string) => Promise<boolean>;
};

/**
 * The limits, on (`enabled`) or off; on, they count in Postgres, scope
 * `auth.<name>`. `limits` lowers some for a test.
 */
export const createAuthLimits = ({
  enabled = process.env.NODE_ENV === "production",
  limits = {},
}: { enabled?: boolean; limits?: Partial<Record<AuthLimitName, number>> } = {}): AuthLimits => {
  if (!enabled) return { hit: () => Promise.resolve(true) };
  const limiters = Object.fromEntries(
    Object.entries(AUTH_LIMITS).map(([name, { limit, windowMs }]) => [
      name,
      createRateLimiter({
        limit: limits[name as AuthLimitName] ?? limit,
        windowMs,
        store: postgresStore(`auth.${name}`),
      }),
    ]),
  ) as Record<AuthLimitName, RateLimiter>;
  return { hit: (name, key) => limiters[name].hit(key) };
};
