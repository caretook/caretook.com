import { APIError } from "better-auth/api";
import { isPasswordCompromised } from "better-auth/plugins";
import { isCheckBuild } from "@caretook/notifications";

// Refusing a password known from a data breach (Have I Been Pwned). It fails
// open: an outage never stops a password from being set. No password, hash or
// prefix reaches a log or an error, so what a check throws is dropped whole.
// Not Better Auth's `haveIBeenPwned` plugin, which fails closed and never
// sees the sign-ups made with a ticket.

/** Whether a password is known from a breach. May throw, or never answer: ask through `isBreached`. */
export type BreachCheck = (password: string) => Promise<boolean>;

const BREACH_CHECK_TIMEOUT_MS = 3_000;

const never: BreachCheck = () => Promise.resolve(false);

/**
 * The environment's check: Have I Been Pwned in production (only the first
 * five characters of the password's SHA-1 leave the server). Nowhere else,
 * check builds included, is the network called.
 */
export const defaultBreachCheck = (env: NodeJS.ProcessEnv = process.env): BreachCheck =>
  env.NODE_ENV === "production" && !isCheckBuild(env) ? isPasswordCompromised : never;

/** Whether `check` knows the password; false, with one log line, when it throws or takes over 3 s. */
export const isBreached = async (check: BreachCheck, password: string): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = check(password);
    const timedOut = new Promise<"timedOut">((resolve) => {
      timer = setTimeout(() => resolve("timedOut"), BREACH_CHECK_TIMEOUT_MS);
    });
    const result = await Promise.race([answer, timedOut]);
    if (result !== "timedOut") return result;
    console.warn("[caretook] auth: breached-password check timed out, password allowed");
  } catch {
    console.warn("[caretook] auth: breached-password check failed, password allowed");
  } finally {
    clearTimeout(timer);
  }
  return false;
};

const CHECKED_PATHS: ReadonlySet<string> = new Set(["/change-password", "/reset-password"]);

/**
 * A password change or reset to a breached password is a 400. One Better Auth
 * refuses anyway (not text, too short or too long) is left to it unchecked.
 */
export const refuseBreachedPassword = async (
  check: BreachCheck,
  path: string,
  body: unknown,
  limits: { minPasswordLength: number; maxPasswordLength: number },
) => {
  if (!CHECKED_PATHS.has(path) || !body || typeof body !== "object" || !("newPassword" in body)) return;
  const { newPassword } = body;
  if (typeof newPassword !== "string") return;
  if (newPassword.length < limits.minPasswordLength || newPassword.length > limits.maxPasswordLength) return;
  if (!(await isBreached(check, newPassword))) return;
  throw APIError.from("BAD_REQUEST", {
    code: "PASSWORD_COMPROMISED",
    message: "This password is known from a data breach: choose another",
  });
};
