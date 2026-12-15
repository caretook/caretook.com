import { endClient } from "../src/db/client";
import { isError } from "../src/errors";
import { formatFailure } from "../src/logging";
import { loadEnv } from "../src/utils/loadEnv";

// A failure's output can land in a public Action log, and a database error's
// message, detail, query and parameters hold values (emails, reasons, password
// hashes), so only `formatFailure`'s form is printed, never an error itself.

const fail = (name: string, error: unknown): never => {
  console.error(formatFailure(name, error));
  process.exit(1);
};

/** Print what nothing else caught in `fail`'s form, instead of Node's (message, fields and stack). */
export const guardUncaught = (name: string) => {
  process.on("uncaughtException", (error: unknown) => fail(name, error));
  process.on("unhandledRejection", (error) => fail(name, error));
};

/**
 * Shared runner for datastore CLI scripts: loads env files, runs the task,
 * prints the outcome, closes the pool, and sets the exit code. A task that
 * resolves to an AppError, or throws, is reported as a failure; it exits at
 * once, since closing the pool could throw or wait on the failed work.
 */
export const run = async (name: string, task: () => Promise<unknown>) => {
  guardUncaught(name);

  let failure: { error: unknown } | undefined;
  try {
    loadEnv();
    const res = await task();
    if (isError(res)) failure = { error: res };
    else await endClient();
  } catch (error) {
    failure = { error };
  }
  if (failure) fail(name, failure.error);

  console.log(`✅ ${name}`);
};
