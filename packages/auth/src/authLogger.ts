import type { BetterAuthOptions } from "better-auth";

import { formatErrorLog, logError } from "@caretook/data";

// What Better Auth may print. Its own logger prints whatever it's given: a
// DrizzleQueryError with the query and its params, a message built from a
// URL, an origin or a client's answer. Ours prints codes and ids only, as
// every server log does (docs/domain/api.md, _Logging_).

/**
 * Better Auth 1.7.25's messages that are constants in its source and worth
 * reading in a log. A message is printed only when it is one of these, whole.
 */
const FIXED_MESSAGES = new Set([
  // Sign-in, sign-out and sessions.
  "Failed to create session",
  "Failed to create user",
  "Failed to read session from database",
  "Failed to delete session from database",
  "Invalid password",
  "Password not found",
  "User not found",
  "Reset Password: User not found",
  "Password is too short",
  "Password is too long",
  "INTERNAL_SERVER_ERROR",
  // Requests, limits and background work.
  "Blocked cross-site navigation login attempt (CSRF protection)",
  "Cookie cache payload failed schema validation",
  "Error parsing JSON",
  "Error pruning rate limit rows",
  "Failed to run background task:",
  "Failed to run an after-commit hook for work that could not roll back",
  // The OAuth provider.
  "oauth-provider: could not seed `resources` at startup; retrying on first resource access.",
  "Introspection error:",
  "access token not stored: its refresh token was revoked during issuance",
  "authorization code replay cleanup failed",
  "refresh token rotation replay failed",
  "failed to store refresh token rotation replay",
  "back-channel logout planning failed",
  "back-channel logout: token revocation update failed",
  "Back-channel logout failed after session deletion",
  "Failed to read the current logout session",
  "Failed to read the hinted logout session",
  "Failed to delete the logout session",
  "Failed to resolve the logout client",
]);

/**
 * Better Auth's `logger` option. No `level` (nor `disabled`): what its
 * defaults keep silent (info, debug) stays silent, and the router prints an
 * API error's message only when a level is set.
 */
export const authLogger: NonNullable<BetterAuthOptions["logger"]> = {
  log: (level, message: unknown, ...args: unknown[]) => {
    const known = typeof message === "string" && FIXED_MESSAGES.has(message);
    const event = known ? `auth: ${message}` : `auth: Better Auth ${level}`;
    // Some of its calls pass the error as the message (`logger.error(e)`).
    const error = [message, ...args].find((value) => value instanceof Error);
    if (level === "error") logError(event, error);
    else console.warn(formatErrorLog(event, error));
  },
};

/**
 * Better Auth's HTTP handler, answering a thrown error itself: its router
 * prints one raw (`# SERVER_ERROR:`), and a throw before the router (its
 * rate limit's query) reaches the host's log the same way. Needs
 * `onAPIError.throw`, which hands errors on instead of printing them. The
 * answer is the router's: an empty 500.
 */
export const withLoggedFailures =
  (handler: (request: Request) => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    try {
      return await handler(request);
    } catch (error) {
      logError("auth: request failed", error);
      return new Response(null, { status: 500, statusText: "Internal Server Error" });
    }
  };
