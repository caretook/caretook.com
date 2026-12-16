import type { Tx } from "../src/db";

import { sql } from "drizzle-orm";
import { expect, vi } from "vitest";
import { getDb, withTransaction } from "../src/db";
import { isError } from "../src/errors";

/** Sessions in this test database waiting on a lock (a row another transaction holds). */
const lockWaiters = async () => {
  const res = await getDb().execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
  );
  return res.rows[0]?.n ?? 0;
};

/**
 * The interleaving: `first` runs in a transaction held open; `second` starts
 * on another connection then, and once it waits on a lock, the first
 * commits and the second finishes after it. `then`, when given, runs in the
 * first's transaction while the second waits, before that commit.
 */
export const racing = async <A, B>(
  first: (tx: Tx) => Promise<A>,
  second: () => Promise<B>,
  then?: (tx: Tx) => Promise<unknown>,
) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let ran = () => {};
  const firstRan = new Promise<void>((resolve) => (ran = resolve));
  const committed = withTransaction(async (tx) => {
    const res = await first(tx);
    ran();
    if (isError(res)) return res;
    await held;
    await then?.(tx);
    return res;
  });
  try {
    await firstRan;
    const later = second();
    await vi.waitFor(async () => expect(await lockWaiters()).toBeGreaterThan(0), {
      timeout: 10_000,
      interval: 10,
    });
    release();
    return { first: await committed, second: await later };
  } finally {
    release();
  }
};
