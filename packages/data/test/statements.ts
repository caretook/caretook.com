import pg from "pg";
import { vi } from "vitest";

const textOf = (query: unknown) =>
  typeof query === "string" ? query : String((query as { text?: unknown } | null)?.text ?? "");

/**
 * Runs `fn` and counts the statements it sends to Postgres. Every query goes
 * through a `pg.Client` (the pool's `query` borrows one, and a transaction
 * holds one), so a spy on `Client.prototype.query` sees statements inside
 * transactions too, `BEGIN`, `SAVEPOINT` and `COMMIT` included. `sql` lists
 * their texts in order.
 */
export const countStatements = async <T>(fn: () => Promise<T>) => {
  const sql: string[] = [];
  const original = pg.Client.prototype.query;
  const spy = vi.spyOn(pg.Client.prototype, "query").mockImplementation(function (
    this: pg.Client,
    ...args: unknown[]
  ) {
    sql.push(textOf(args[0]));
    return (original as (...a: unknown[]) => unknown).apply(this, args);
  } as typeof original);
  try {
    const result = await fn();
    return { result, statements: sql.length, sql };
  } finally {
    spy.mockRestore();
  }
};
