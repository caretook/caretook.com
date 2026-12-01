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

/** Run `run`, a whole transaction, and once more if a deadlock undid it. The second answer stands. */
export const runTwice = async <T>(run: () => Promise<T>): Promise<T> => {
  const first = await run();
  return isDeadlock(first) ? run() : first;
};

/**
 * `withTransaction`, run twice when the transaction is its own. In a caller's
 * (`ctx.tx`) it runs once: the locks the deadlock is over may be the caller's.
 */
export const withTransactionTwice = <T>(
  ctx: ServiceContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T | AppError> => {
  const run = () => withTransaction(fn, ctx);
  return ctx.tx ? run() : runTwice(run);
};
