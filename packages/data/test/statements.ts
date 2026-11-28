import pg from "pg";

type Query = (this: pg.Client, ...args: unknown[]) => unknown;

const textOf = (query: unknown): string => {
  if (typeof query === "string") return query;
  const text = (query as { text?: unknown } | null)?.text;
  return typeof text === "string" ? text : "";
};

/**
 * Runs `fn` and counts the statements it sends to Postgres. Every query goes
 * through a `pg.Client` (the pool's `query` borrows one, and a transaction
 * holds one), so wrapping `Client.prototype.query` sees statements inside
 * transactions too, `BEGIN`, `SAVEPOINT` and `COMMIT` included. `sql` lists
 * their texts in order.
 */
export const countStatements = async <T>(fn: () => Promise<T>) => {
  const sql: string[] = [];
  const proto = pg.Client.prototype as unknown as { query: Query };
  const original = proto.query;
  proto.query = function (this: pg.Client, ...args: unknown[]) {
    sql.push(textOf(args[0]));
    return original.apply(this, args);
  };
  try {
    const result = await fn();
    return { result, statements: sql.length, sql };
  } finally {
    proto.query = original;
  }
};
