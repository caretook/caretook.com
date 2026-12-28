import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../test/fixtures";
import { medicationService } from "../services";
import { MIGRATIONS_FOLDER } from "./migrate";

// Migration 0136: each saved strength becomes one nameless ingredient line.
// The test database is already migrated, so inside one transaction (rolled
// back) this drops the new column, writes strengths as they stood before, and
// runs the migration's statements.

const statements = readFileSync(join(MIGRATIONS_FOLDER, "0136_fast_hydra.sql"), "utf8").split(
  "--> statement-breakpoint",
);

let client: pg.Client;
beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});
afterAll(() => client.end());

it("moves each saved strength into one line, whole, and keeps the old column", async () => {
  const owner = await createUser("owner");
  const { group } = await createGroup(owner);
  const saved = { combination: "5-325 mg", spaced: " 10 mg ", blank: " ", none: null };
  const ids = new Map<string, string>();
  for (const name of Object.keys(saved)) {
    const input = { groupId: group.id, name, schedule: { type: "unknown" as const } };
    ids.set(name, ok(await medicationService.create(owner.ctx, input))!.id);
  }

  await client.query("BEGIN");
  try {
    await client.query("ALTER TABLE medication DROP COLUMN ingredients");
    for (const [name, strength] of Object.entries(saved))
      await client.query("UPDATE medication SET strength = $1 WHERE id = $2", [strength, ids.get(name)]);
    for (const statement of statements) await client.query(statement);
    const { rows } = await client.query<{ name: string; strength: string | null; ingredients: unknown }>(
      "SELECT name, strength, ingredients FROM medication WHERE group_id = $1",
      [group.id],
    );
    const now = Object.fromEntries(rows.map((row) => [row.name, [row.strength, row.ingredients]]));
    expect(now).toEqual({
      combination: ["5-325 mg", { lines: [{ strength: "5-325 mg" }] }],
      spaced: [" 10 mg ", { lines: [{ strength: "10 mg" }] }],
      blank: [" ", null],
      none: [null, null],
    });
  } finally {
    await client.query("ROLLBACK");
  }
});
