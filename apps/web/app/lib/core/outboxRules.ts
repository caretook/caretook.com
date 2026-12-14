import { ORPCError } from "@orpc/client";

// What the device's outboxes share (waiting files, waiting problem reports):
// which failed sends wait for a later try and which are over, and the lock
// that keeps two tabs from sending the same thing at once.

/** HTTP statuses that ask to try again later rather than refuse: a timeout, too many requests. */
const SLOW_DOWN = new Set([408, 429]);

/** Whether `status` refuses for good: a 4xx other than a "slow down". */
export const refuses = (status: number) => status >= 400 && status < 500 && !SLOW_DOWN.has(status);

/** The refusal code of a server answer that won't change by asking again; null for no connection, no session, a "slow down" or a fault. */
export const refusalCode = (error: unknown): string | null => {
  if (!(error instanceof ORPCError) || error.code === "UNAUTHORIZED") return null;
  if (!refuses(error.status)) return null;
  const code = (error.data as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : String(error.code);
};

/** Whether the server answered no session or a "slow down": nothing else sent now gets through either. */
export const asksToWait = (error: unknown) =>
  error instanceof ORPCError && (error.code === "UNAUTHORIZED" || SLOW_DOWN.has(error.status));

/** Run `work` holding `lock`, one at a time across this device's tabs, where the browser can say so. */
export const oneAtATime = async <T>(lock: string, work: () => Promise<T>): Promise<T> =>
  typeof navigator.locks?.request === "function" ? navigator.locks.request(lock, work) : work();
