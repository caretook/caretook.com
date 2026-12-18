import type { SQLWrapper } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "../db";
import { appInviteSchema, careGroupInviteSchema } from "../db/schema";
import { EMAIL_KEY_SQL } from "../db/schema/auth/emailKey";

// Deleting an account finds the invites sent to its inbox by
// `EMAIL_KEY_SQL(email) = key`. Each invite table has an index on that very
// expression; if the two drift apart, every deletion scans the whole table.

/** The plan Postgres picks for the lookup with sequential scans priced out. */
const planOf = async (table: PgTable, email: PgColumn) =>
  getDb().transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL enable_seqscan = off`);
    const lookup: SQLWrapper = tx
      .select({ id: sql`1` })
      .from(table)
      .where(eq(EMAIL_KEY_SQL(email), "someone@example.com"));
    const { rows } = await tx.execute<{ "QUERY PLAN": string }>(sql`EXPLAIN ${lookup}`);
    return rows.map((row) => row["QUERY PLAN"]).join("\n");
  });

describe("account deletion's invite lookups", () => {
  it("find care group invites by the inbox key index", async () => {
    expect(await planOf(careGroupInviteSchema, careGroupInviteSchema.email)).toContain(
      "care_group_invite_email_key_idx",
    );
  });

  it("find app invites by the inbox key index", async () => {
    expect(await planOf(appInviteSchema, appInviteSchema.email)).toContain("app_invite_email_key_idx");
  });
});
