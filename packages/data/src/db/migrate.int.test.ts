import type { Tx } from "./types";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { isError, newError } from "../errors";
import { getDb, withOwnClient, withTransaction } from "./client";
import { asMigration, checkMigrated, migrate, readJournal } from "./migrate";

const middleEntry = () => {
  const entries = readJournal();
  const middle = entries[Math.floor(entries.length / 2)];
  if (!middle) throw new Error("The journal is empty");
  return middle;
};

/** Run `fn` in a transaction that always rolls back. */
const rolledBack = async <T>(fn: (tx: Tx) => Promise<T>) => {
  let result: T | undefined;
  await withTransaction(async (tx) => {
    result = await fn(tx);
    return newError({ code: "db:transaction" });
  });
  return result;
};

describe("checkMigrated", () => {
  it("passes on a migrated database", async () => {
    expect(await checkMigrated()).toBeUndefined();
  });

  it("names a migration that was skipped", async () => {
    const { tag, when } = middleEntry();
    const res = await rolledBack(async (tx) => {
      await tx.execute(sql`DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${when}`);
      return checkMigrated(tx);
    });
    if (!isError(res)) throw new Error("Expected the skipped migration to be found");
    expect(res.code).toBe("db:migrate:skipped");
    expect(res.meta).toEqual({ tags: [tag] });
    expect(res.message).toContain(tag);
  });

  it("allows rows the journal doesn't have", async () => {
    const res = await rolledBack(async (tx) => {
      await tx.execute(
        sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('another branch', 1)`,
      );
      return { checked: await checkMigrated(tx) };
    });
    expect(res).toEqual({ checked: undefined });
    expect(res).toHaveProperty("checked");
  });
});

describe("migrate", () => {
  it("fails when drizzle skipped a migration", async () => {
    const { tag, when } = middleEntry();
    const { rows } = await getDb().execute<{ id: number; hash: string }>(
      sql`DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${when} RETURNING id, hash`,
    );
    try {
      const res = await migrate();
      if (!isError(res)) throw new Error("Expected migrate() to fail");
      expect(res.code).toBe("db:migrate:skipped");
      expect(res.message).toContain(tag);
    } finally {
      for (const { id, hash } of rows)
        await getDb().execute(
          sql`INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at) VALUES (${id}, ${hash}, ${when})`,
        );
    }
    expect(await migrate()).toBeUndefined();
  });
});

describe("a migration's lock timeout", () => {
  /** The Postgres code of a failure, which drizzle and `migrate()` wrap. */
  const pgCode = (error: unknown): unknown => {
    for (let e = error; e instanceof Error || isError(e); e = e.cause)
      if (!isError(e) && "code" in e && e.code) return e.code;
    return undefined;
  };

  it("is set for the migration's connection only, with no statement timeout", async () => {
    const settings = sql`SELECT current_setting('lock_timeout') AS lock, current_setting('statement_timeout') AS statement`;
    const during = await asMigration(async (db) => (await db.execute(settings)).rows);
    expect(during).toEqual([{ lock: "5s", statement: "0" }]);
    expect((await getDb().execute(settings)).rows).toEqual([{ lock: "0", statement: "0" }]);
  });

  it("fails instead of waiting behind another connection's lock", async () => {
    await getDb().execute(sql`CREATE TABLE lock_timeout_test (id int)`);
    try {
      const [ddl, whole] = await withOwnClient(async (db) => {
        await db.execute(sql`BEGIN`);
        // migrate() reads the second: it runs its SQL on the same kind of connection.
        await db.execute(sql`LOCK TABLE lock_timeout_test, drizzle.__drizzle_migrations`);
        return Promise.all([
          asMigration((m) => m.execute(sql`ALTER TABLE lock_timeout_test ADD COLUMN name text`)).catch(
            (e: unknown) => e,
          ),
          migrate(),
        ]);
      });
      expect(pgCode(ddl)).toBe("55P03");
      if (!isError(whole)) throw new Error("Expected migrate() to fail");
      expect(whole.code).toBe("db:migrate");
      expect(pgCode(whole)).toBe("55P03");
      expect(await migrate()).toBeUndefined();
    } finally {
      await getDb().execute(sql`DROP TABLE lock_timeout_test`);
    }
  }, 30_000);
});
