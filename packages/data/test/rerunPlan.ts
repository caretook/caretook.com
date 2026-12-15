import type { PgTable } from "drizzle-orm/pg-core";
import type pg from "pg";

import { getTableName } from "drizzle-orm";
import { vi } from "vitest";
import { getDb, withOwnClient } from "../src/db";

/** Off, they leave the planner a nested loop that reruns an `IN (SELECT …)` for every outer row. */
const OFF = ["hashjoin", "mergejoin", "hashagg", "sort", "material"];

/**
 * Runs `fn` with each claim the pool gets (`… FOR UPDATE SKIP LOCKED`, sent
 * outside a transaction) on a connection whose planner settings rerun an `IN`
 * subquery per row. That connection is closed afterwards, so the settings reach
 * nothing else. Throws unless `fn` sent exactly one claim.
 *
 * Such a plan takes a row past the limit only when a row stored later is next in
 * line, so `table` is first stored in id order: make its rows due in nearly that
 * order (by id: 1, 2, 3, 0).
 */
export const withRerunPlan = <T>(table: PgTable, fn: () => Promise<T>): Promise<T> =>
  withOwnClient(async (_db, client) => {
    const stored = getTableName(table);
    await client.query(`CLUSTER ${stored} USING ${stored}_pkey`);
    for (const name of OFF) await client.query(`SET enable_${name} = off`);
    const pool = getDb().$client;
    const real = pool.query.bind(pool) as (...args: unknown[]) => unknown;
    const onClient = client.query.bind(client) as (...args: unknown[]) => unknown;
    let claims = 0;
    const spy = vi.spyOn(pool as { query: (...args: unknown[]) => unknown }, "query");
    spy.mockImplementation((...args) => {
      const query = args[0] as string | pg.QueryConfig;
      if (!/skip locked/i.test(typeof query === "string" ? query : query.text)) return real(...args);
      claims++;
      return onClient(...args);
    });
    try {
      const result = await fn();
      if (claims !== 1) throw new Error(`Expected one claim, saw ${claims}`);
      return result;
    } finally {
      spy.mockRestore();
    }
  });
