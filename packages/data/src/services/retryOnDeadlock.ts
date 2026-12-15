import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { withTransaction } from "../db";

/** Whether `res` is a deadlock: Postgres's own code, which the layers above wrap in codes of theirs. */
export const isDeadlock = (res: unknown) => {
  for (let cause = res; cause instanceof Error; cause = cause.cause)
    if ((cause as { code?: unknown }).code === "40P01") return true;
  return false;
};

/**
 * How many times `retryOnDeadlock` runs at most. Two isn't enough: the rollback wakes
 * the transaction the deadlock let live, but a row lock the rollback frees goes
 * to whoever asks next, not to that waiter, so a run started at once can take
 * the row back first and deadlock with it again (the busier the machine, the
 * later the waiter takes it).
 */
export const DEADLOCK_RUNS = 3;

/** Run `run`, a whole transaction, again while a deadlock undid it, at most `DEADLOCK_RUNS` times. The last answer stands. */
export const retryOnDeadlock = async <T>(run: () => Promise<T>): Promise<T> => {
  let res = await run();
  for (let runs = 1; runs < DEADLOCK_RUNS && isDeadlock(res); runs++) res = await run();
  return res;
};

/**
 * `withTransaction`, run again after a deadlock (`retryOnDeadlock`) when the transaction is its own. In a caller's
 * (`ctx.tx`) it runs once: the locks the deadlock is over may be the caller's.
 */
export const withDeadlockRetry = <T>(
  ctx: ServiceContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T | AppError> => {
  const run = () => withTransaction(fn, ctx);
  return ctx.tx ? run() : retryOnDeadlock(run);
};
