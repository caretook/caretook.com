import type { Tx } from "./types";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AppError, ErrorCode } from "../errors";

import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { getDbConfig } from "../config";
import { isError, newError } from "../errors";
import { logError } from "../logging";
import { forget, remember } from "../utils/remember";
import * as schema from "./schema";

// Only tables (and later relations) belong in the drizzle schema object.
// Column helpers and Zod schemas are ignored by drizzle, so passing the
// whole module is fine.
export const getSchema = <K extends keyof typeof schema>(name: K) => schema[name];

const POOL_KEY = "caretook:db-pool";

/** Called with each new pool (the web app's `attachDatabasePool` on Vercel). */
type PoolHook = (pool: pg.Pool) => void;
let poolHook: PoolHook | null = null;

/** Set once at server start, before the first query (B-342). */
export const setPoolHook = (next: PoolHook | null) => {
  poolHook = next;
};

/** Exported for its unit test; the app gets its pool through `getDb`. */
export const createPool = () => {
  const { url, maxPool, connectTimeoutMs } = getDbConfig();
  if (!url) throw newError({ code: "db:missingUrl" });
  const pool = new pg.Pool({
    connectionString: url,
    max: maxPool,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: connectTimeoutMs,
  });
  // An idle client the server drops (Neon closes them) emits `error` on the
  // pool; with no listener Node throws it and the function crashes. pg-pool
  // has already removed that client, so log it (class and code only) and go on.
  pool.on("error", (error) => logError("db: idle client error", error));
  poolHook?.(pool);
  return pool;
};

// { schema } enables the relational query API (db.query.userSchema...).
const createDb = (pool: pg.Pool) => drizzle({ client: pool, schema, logger: getDbConfig().debug });

// The pool is kept across dev-server HMR reloads (one set of connections).
// The drizzle wrapper isn't: it holds the schema, so it's rebuilt when this
// module reloads, and new tables work without restarting the server.
let db: ReturnType<typeof createDb> | null = null;

/** Lazily create the pool on first use, so importing never needs DATABASE_URL. */
export const getDb = () => (db ??= createDb(remember(POOL_KEY, createPool)));

export type Db = ReturnType<typeof createDb>;

/**
 * Run `fn` on one connection of its own, closed afterwards: whatever it sets
 * on the session never reaches the pool. Throws what `fn` throws.
 */
export const withOwnClient = async <T>(fn: (db: OwnClientDb, client: pg.PoolClient) => Promise<T>) => {
  const client = await getDb().$client.connect();
  try {
    return await fn(drizzle({ client, schema, logger: getDbConfig().debug }), client);
  } finally {
    client.release(true);
  }
};

export type OwnClientDb = NodePgDatabase<typeof schema>;

export const txOrDb = (tx?: Tx) => tx ?? getDb();

/**
 * Run a db operation and return failures as an AppError instead of throwing.
 * Takes a thunk (not a promise) so a synchronous throw, such as getDb() with
 * no DATABASE_URL, is caught too. AppErrors pass through with their own code.
 */
export const dbMayFail = async <T>(
  run: () => PromiseLike<T>,
  code: ErrorCode,
  meta?: Record<string, unknown>,
): Promise<T | AppError> => {
  try {
    return await run();
  } catch (cause) {
    return isError(cause) ? cause : newError({ code, cause, meta });
  }
};

/** Check the connection works. */
export const initClient = () => dbMayFail(() => getDb().execute(sql`SELECT 1`), "db:connect");

export const endClient = async () => {
  await getDb().$client.end();
  forget(POOL_KEY);
  db = null;
};

/**
 * Work to start once the outermost `withTransaction` commits (`afterCommit`),
 * per open transaction or savepoint. A savepoint's list moves to its parent's
 * when it releases and is dropped when it rolls back.
 */
const commitHooks = new WeakMap<Tx, (() => void)[]>();

/** Transactions an `inline` call is running in right now: a call nested in one gets its savepoint. */
const inlineRuns = new WeakSet<Tx>();

/**
 * Run `fn` in a transaction. Given `opts.tx`, `fn` runs in a savepoint of that
 * transaction (drizzle's nested `transaction`), so a failure undoes only its
 * own writes and the outer transaction stays usable.
 *
 * Because errors are returned rather than thrown, a plain drizzle transaction
 * would COMMIT when `fn` returns an AppError. This rolls back instead (to the
 * savepoint, when nested) and returns that error; a throw is returned as
 * `db:transaction` (an AppError thrown keeps its own code).
 *
 * `opts.inline`, when it is `opts.tx`, runs `fn` in that transaction itself,
 * with no savepoint: two statements fewer, and nothing to roll back to. The
 * caller vouches that any failure `fn` returns comes before its first write
 * or fails the whole transaction (the sync upload's softDelete tables). It
 * holds for this call only: a call nested in it gets its savepoint, and a
 * failure drops the `afterCommit` work `fn` queued.
 */
export const withTransaction = async <T>(
  fn: (tx: Tx) => Promise<T>,
  opts: { tx?: Tx; inline?: Tx } = {},
): Promise<T | AppError> => {
  const outer = opts.tx;
  if (outer && opts.inline === outer && !inlineRuns.has(outer)) {
    const queued = commitHooks.get(outer);
    const mark = queued?.length ?? 0;
    inlineRuns.add(outer);
    const res = await dbMayFail(() => fn(outer), "db:transaction").finally(() => inlineRuns.delete(outer));
    if (isError(res)) queued?.splice(mark);
    return res;
  }
  let failure: AppError | undefined;
  const hooks: (() => void)[] = [];
  const run = async (tx: Tx) => {
    commitHooks.set(tx, hooks);
    const result = await fn(tx);
    if (isError(result)) {
      failure = result;
      tx.rollback();
    }
    return result;
  };
  const res = await dbMayFail(
    () => (outer ? outer.transaction(run) : getDb().transaction(run)),
    "db:transaction",
  );

  if (failure || isError(res)) return failure ?? res;
  if (outer) {
    // Released: the outermost transaction runs these after it commits. An
    // outer `tx` from outside `withTransaction` has no list: nothing runs.
    commitHooks.get(outer)?.push(...hooks);
    return res;
  }
  for (const hook of hooks) {
    try {
      hook();
    } catch {
      // A hook only starts background work; the cron catches up on anything it missed.
    }
  }
  return res;
};

/**
 * Run `fn` once the transaction `tx` (from `withTransaction`) commits: the
 * outermost one, when `tx` is a savepoint; never on a rollback of either.
 * Outside a transaction it runs now. For starting background work that must
 * see the committed rows (a Google push). A `tx` from
 * anywhere else runs nothing: callers have a sweep behind them.
 */
export const afterCommit = (tx: Tx | undefined, fn: () => void) => {
  if (!tx) return fn();
  commitHooks.get(tx)?.push(fn);
};
