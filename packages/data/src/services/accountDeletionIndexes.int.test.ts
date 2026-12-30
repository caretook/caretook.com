import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { getTableName, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "../db";
import { appInviteSchema, careGroupInviteSchema } from "../db/schema";
import { EMAIL_KEY_SQL } from "../db/schema/auth/emailKey";

// Deleting an account finds the invites sent to its inbox by
// `EMAIL_KEY_SQL(email) = key`. Each invite table has an index on that very
// expression; if the two drift apart, every deletion scans the whole table.

/**
 * The plan of the lookup with sequential scans priced out, on an empty copy of the table whose one index is
 * made as `index` is. On the table itself, nearly empty here, Postgres may read any other index whole instead.
 */
const planOf = async (table: PgTable, email: PgColumn, index: string) =>
  getDb().transaction(async (tx) => {
    const name = getTableName(table);
    const { rows: made } = await tx.execute<{ how: string }>(sql`
      SELECT substring(pg_get_indexdef(indexrelid) from ' USING .*') AS how
      FROM pg_index WHERE indexrelid = ${index}::regclass AND indrelid = ${name}::regclass`);
    await tx.execute(sql`CREATE TEMP TABLE ${sql.identifier(`${name}_copy`)} (LIKE ${table}) ON COMMIT DROP`);
    await tx.execute(
      sql`CREATE INDEX email_key_copy_idx ON ${sql.identifier(`${name}_copy`)}${sql.raw(made[0]!.how)}`,
    );
    await tx.execute(sql`SET LOCAL enable_seqscan = off`);
    const { rows } = await tx.execute<{ "QUERY PLAN": string }>(sql`
      EXPLAIN SELECT 1 FROM ${sql.identifier(`${name}_copy`)} AS ${sql.identifier(name)}
      WHERE ${EMAIL_KEY_SQL(email)} = 'someone@example.com'`);
    return rows.map((row) => row["QUERY PLAN"]).join("\n");
  });

describe("account deletion's invite lookups", () => {
  it("find care group invites by the inbox key index", async () => {
    expect(
      await planOf(careGroupInviteSchema, careGroupInviteSchema.email, "care_group_invite_email_key_idx"),
    ).toContain("email_key_copy_idx");
  });

  it("find app invites by the inbox key index", async () => {
    expect(await planOf(appInviteSchema, appInviteSchema.email, "app_invite_email_key_idx")).toContain(
      "email_key_copy_idx",
    );
  });
});
