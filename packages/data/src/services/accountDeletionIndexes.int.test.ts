import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { getTableName, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "../db";
import { appInviteSchema, careGroupInviteSchema } from "../db/schema";
import { EMAIL_KEY_SQL } from "../db/schema/auth/emailKey";

// Deleting an account finds the invites sent to its inbox by
// `EMAIL_KEY_SQL(email) = key`. Each invite table has an index on that very
// expression; if the two drift apart, every deletion scans the whole table.

interface PlanNode {
  "Index Cond"?: string;
  Plans?: PlanNode[];
}

const KEY = "someone@example.com";

/**
 * What the lookup's plan looks up in an index, sequential scans priced out: an index read whole, its rows
 * filtered after, has no such condition. Asked on an empty copy of the table with all its indexes, as Postgres
 * takes the few rows of the table itself for cheap to read whole by any of them.
 */
const lookedUp = async (table: PgTable, email: PgColumn) =>
  getDb().transaction(async (tx) => {
    const name = getTableName(table);
    const copy = sql.identifier(`${name}_copy`);
    await tx.execute(sql`CREATE TEMP TABLE ${copy} (LIKE ${table} INCLUDING INDEXES) ON COMMIT DROP`);
    await tx.execute(sql`SET LOCAL enable_seqscan = off`);
    const { rows } = await tx.execute<{ "QUERY PLAN": { Plan: PlanNode }[] }>(sql`
      EXPLAIN (FORMAT JSON) SELECT 1 FROM ${copy} AS ${sql.identifier(name)}
      WHERE ${EMAIL_KEY_SQL(email)} = ${sql.raw(`'${KEY}'`)}`);
    const conditions = (node: PlanNode): string[] => [
      ...(node["Index Cond"] ? [node["Index Cond"]] : []),
      ...(node.Plans ?? []).flatMap(conditions),
    ];
    return rows[0]!["QUERY PLAN"].flatMap(({ Plan }) => conditions(Plan)).join("\n");
  });

describe("account deletion's invite lookups", () => {
  it("find care group invites by an index on the inbox key", async () => {
    expect(await lookedUp(careGroupInviteSchema, careGroupInviteSchema.email)).toContain(KEY);
  });

  it("find app invites by an index on the inbox key", async () => {
    expect(await lookedUp(appInviteSchema, appInviteSchema.email)).toContain(KEY);
  });
});
