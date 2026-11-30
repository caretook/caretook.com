import type { Tx } from "./types";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { isError, newError } from "../errors";
import { getDb, withTransaction } from "./client";
import { checkMigrated, migrate, readJournal } from "./migrate";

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
