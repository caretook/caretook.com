import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, withOwnClient } from "../client";
import {
  APP_ROLE_SETTINGS,
  applyRoles,
  ident,
  literal,
  readSyncConfig,
  REPLICATION_WHOLE_TABLES,
  type RoleNames,
  roleSettings,
  rolesSql,
  schemaTables,
} from ".";

// The generated roles on the test database: applied twice,
// then used by connecting as each role. Roles are cluster-wide and the shared
// test Postgres serves every worktree, so the names are unique to this run and
// dropped afterwards; the publication too, so the migrations' `powersync`
// publication is left alone.

const run = randomBytes(4).toString("hex");
const names: RoleNames = {
  migrations: `ct${run}_migrations`,
  app: `ct${run}_app`,
  replication: `ct${run}_replication`,
  publication: `ct${run}_pub`,
};
const password = randomBytes(18).toString("base64url");
const clients: pg.Client[] = [];

const connectAs = async (role: string) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  url.username = role;
  url.password = password;
  const client = new pg.Client({ connectionString: url.toString(), connectionTimeoutMillis: 5000 });
  // A revoke ends the role's sessions: that's an event, not a test failure.
  client.on("error", () => undefined);
  await client.connect();
  clients.push(client);
  return client;
};

/** The Postgres error code a query fails with, or null when it succeeds. */
const failsWith = async (client: pg.Client, query: string) => {
  try {
    await client.query(query);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
};

const INSUFFICIENT_PRIVILEGE = "42501";
const MUST_BE_OWNER = "42501";

let generated: Awaited<ReturnType<typeof applyRoles>>;

/** The innermost cause's message: the Postgres error behind `db:roles`. */
const rootMessage = (error: unknown): string => {
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause) return rootMessage(cause);
  return error instanceof Error ? error.message : String(error);
};

/**
 * What beforeAll applied. A test that needs the roles fails saying they
 * weren't applied, and why, rather than on whatever it tries next.
 */
const applied = () => {
  if ("code" in generated)
    throw new Error(`Roles not applied in beforeAll (${String(generated.code)}): ${rootMessage(generated)}`);
  return generated;
};

beforeAll(async () => {
  generated = await applyRoles({ names });
  if ("code" in generated) return;
  // The tests connect as each role with a password the runbook would set.
  for (const role of [names.migrations, names.app, names.replication])
    await getDb().execute(sql.raw(`ALTER ROLE ${ident(role)} PASSWORD ${literal(password)}`));
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end().catch(() => undefined)));
  const db = getDb();
  await db.execute(sql.raw(`DROP PUBLICATION IF EXISTS ${ident(names.publication)}`));
  for (const role of [names.app, names.replication, names.migrations]) {
    await db.execute(sql.raw(`DROP OWNED BY ${ident(role)} CASCADE`)).catch(() => undefined);
    await db.execute(sql.raw(`DROP ROLE IF EXISTS ${ident(role)}`));
  }
});

describe("applyRoles", () => {
  it("applies twice without error and ends with the same grants", async () => {
    const first = applied();
    const again = await applyRoles({ names });
    if ("code" in again) throw new Error(`The second apply failed: ${rootMessage(again)}`, { cause: again });
    expect(again.summary).toEqual(first.summary);
  });

  // A VACUUM or ANALYZE (autovacuum's, in CI) holds SHARE UPDATE EXCLUSIVE on
  // a table while its pg_class update waits for the roles transaction, which
  // has rewritten that row with a GRANT. The publication statement then asks
  // for the same lock: a deadlock, unless the roles SQL locks first.
  it("doesn't deadlock with a VACUUM that starts while the grants are open", async () => {
    applied();
    const { statements } = rolesSql({ syncConfig: readSyncConfig(), tables: schemaTables(), names });
    const roles = await getDb().$client.connect();
    const vacuuming = await getDb().$client.connect();
    try {
      await roles.query("BEGIN");
      for (const statement of statements.slice(0, -1)) await roles.query(statement);
      const pid = (await vacuuming.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]?.pid;
      const vacuum = vacuuming.query(`VACUUM (ANALYZE) "tag"`).then(
        () => null,
        (e: unknown) => e,
      );
      await expect
        .poll(
          async () =>
            (await getDb().execute(sql`SELECT wait_event_type FROM pg_stat_activity WHERE pid = ${pid}`))
              .rows[0]?.wait_event_type,
        )
        .toBe("Lock");
      await roles.query(statements.at(-1) ?? "");
      await roles.query("COMMIT");
      expect(await vacuum).toBeNull();
    } finally {
      await roles.query("ROLLBACK").catch(() => undefined);
      roles.release(true);
      vacuuming.release(true);
    }
  });

  const settingsRow = async (role: string) =>
    (
      await getDb().execute<{ xmin: string; setconfig: string[] }>(sql`
        SELECT s.xmin::text AS xmin, s.setconfig FROM pg_db_role_setting s
        JOIN pg_roles r ON r.oid = s.setrole WHERE r.rolname = ${role}`)
    ).rows[0];

  it("gives the app role its timeouts, once, and the others none", async () => {
    applied();
    const before = await settingsRow(names.app);
    expect(before?.setconfig.sort()).toEqual(
      Object.entries(APP_ROLE_SETTINGS)
        .map(([name, value]) => `${name}=${value}`)
        .sort(),
    );
    await getDb().execute(sql.raw(roleSettings(names.app, APP_ROLE_SETTINGS).join("\n")));
    expect((await settingsRow(names.app))?.xmin).toBe(before?.xmin);
    expect(await settingsRow(names.migrations)).toBeUndefined();
    expect(await settingsRow(names.replication)).toBeUndefined();

    const app = await connectAs(names.app);
    expect((await app.query("SHOW statement_timeout")).rows).toEqual([{ statement_timeout: "30s" }]);
  });

  it("warns, and doesn't fail, when the connected role may not alter the app role", async () => {
    applied();
    await getDb().execute(sql.raw(`ALTER ROLE ${ident(names.app)} RESET lock_timeout`));
    const warnings: string[] = [];
    try {
      await withOwnClient(async (db, client) => {
        client.on("notice", (notice) => warnings.push(`${notice.severity}: ${notice.message}`));
        await db.execute(sql.raw(`SET ROLE ${ident(names.migrations)}`));
        for (const statement of roleSettings(names.app, APP_ROLE_SETTINGS))
          await db.execute(sql.raw(statement));
      });
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/^WARNING: /);
      expect(warnings[0]).toContain(`ALTER ROLE ${ident(names.app)} SET lock_timeout = '10s';`);
    } finally {
      await getDb().execute(sql.raw(roleSettings(names.app, APP_ROLE_SETTINGS).join("\n")));
    }
  });

  it("lets the app role read and write every table, and nothing more", async () => {
    applied();
    const app = await connectAs(names.app);
    const id = randomUUID();
    await app.query(
      `INSERT INTO "user" (id, email, name, created_by, updated_by) VALUES ($1, $2, 'Role Test', $1, $1)`,
      [id, `roles-${run}@example.com`],
    );
    const read = await app.query(`SELECT name FROM "user" WHERE id = $1`, [id]);
    expect(read.rows).toEqual([{ name: "Role Test" }]);
    await app.query(`DELETE FROM "user" WHERE id = $1`, [id]);

    expect(await failsWith(app, `CREATE TABLE ct${run}_nope (id int)`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failsWith(app, `ALTER TABLE "user" ADD COLUMN nope int`)).toBe(MUST_BE_OWNER);
    expect(await failsWith(app, `DROP TABLE "account"`)).toBe(MUST_BE_OWNER);
  });

  it("lets the app role add to and read the audit log, never change or delete a row", async () => {
    applied();
    const app = await connectAs(names.app);
    const userId = randomUUID();
    await app.query(
      `INSERT INTO "user" (id, email, name, created_by, updated_by) VALUES ($1, $2, 'Audited', $1, $1)`,
      [userId, `roles-audit-${run}@example.com`],
    );
    const inserted = await app.query<{ id: string }>(
      `INSERT INTO admin_audit_log (actor_id, action, target_user_id) VALUES ($1, 'user.view', $1) RETURNING id`,
      [userId],
    );
    const entryId = inserted.rows[0]?.id;
    expect(entryId).toBeTruthy();
    const read = await app.query(`SELECT action FROM admin_audit_log WHERE id = $1`, [entryId]);
    expect(read.rows).toEqual([{ action: "user.view" }]);

    expect(
      await failsWith(app, `UPDATE admin_audit_log SET reason = 'changed' WHERE id = '${entryId}'`),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failsWith(app, `DELETE FROM admin_audit_log WHERE id = '${entryId}'`)).toBe(
      INSUFFICIENT_PRIVILEGE,
    );

    // Deleting the audited account still works, and the entry stays with
    // the bare id (no foreign key).
    await app.query(`DELETE FROM "user" WHERE id = $1`, [userId]);
    const kept = await app.query(`SELECT actor_id, target_user_id FROM admin_audit_log WHERE id = $1`, [
      entryId,
    ]);
    expect(kept.rows).toEqual([{ actor_id: userId, target_user_id: userId }]);
  });

  it("gives the app role tables the migrations role creates later", async () => {
    applied();
    const table = `ct${run}_later`;
    const migrations = await connectAs(names.migrations);
    await migrations.query(`CREATE TABLE ${table} (id int PRIMARY KEY, secret text)`);
    try {
      const app = await connectAs(names.app);
      await app.query(`INSERT INTO ${table} VALUES (1, 'x')`);
      expect((await app.query(`SELECT id FROM ${table}`)).rows).toEqual([{ id: 1 }]);
      const replication = await connectAs(names.replication);
      expect(await failsWith(replication, `SELECT id FROM ${table}`)).toBe(INSUFFICIENT_PRIVILEGE);
    } finally {
      await migrations.query(`DROP TABLE ${table}`);
    }
  });

  it("lets the replication role read only the synced tables, and only their columns", async () => {
    const { generated: made, summary } = applied();
    const replication = await connectAs(names.replication);
    // Accounts are refused, even their id; co-members' profiles read whole.
    expect(await failsWith(replication, `SELECT id FROM "user"`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failsWith(replication, `SELECT * FROM "user"`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await failsWith(replication, `SELECT id, name, image, avatar_color, avatar_icon FROM public_profile`),
    ).toBeNull();
    expect(await failsWith(replication, `SELECT id, group_id, title FROM timeline_entry`)).toBeNull();
    // Conditions: the table and the recipient's flag.
    expect(
      await failsWith(
        replication,
        `SELECT id, group_id, name, status, since_year, since_month, note, diagnosed_by_id, deleted_at FROM recipient_condition`,
      ),
    ).toBeNull();
    expect(await failsWith(replication, `SELECT no_known_conditions_at FROM care_recipient`)).toBeNull();
    // What a medication is for.
    expect(
      await failsWith(
        replication,
        `SELECT id, group_id, medication_id, condition_id FROM medication_condition`,
      ),
    ).toBeNull();
    // Who manages a condition.
    expect(
      await failsWith(replication, `SELECT id, group_id, condition_id, provider_id FROM condition_manager`),
    ).toBeNull();
    // Which todos an entry links.
    expect(
      await failsWith(
        replication,
        `SELECT id, group_id, entry_id, todo_id, created_by FROM timeline_entry_todo`,
      ),
    ).toBeNull();
    // Tags and which records carry them.
    expect(
      await failsWith(replication, `SELECT id, group_id, name, name_key, created_by FROM tag`),
    ).toBeNull();
    expect(
      await failsWith(
        replication,
        `SELECT id, group_id, tag_id, entry_id, todo_id, provider_id, medication_id, created_by FROM record_tag`,
      ),
    ).toBeNull();
    // Who an entry was with.
    expect(
      await failsWith(
        replication,
        `SELECT id, group_id, entry_id, role, user_id, name, created_by FROM timeline_entry_member`,
      ),
    ).toBeNull();
    // The symptom catalog.
    expect(
      await failsWith(replication, `SELECT id, group_id, name, name_key, created_by FROM symptom_type`),
    ).toBeNull();
    // The group's own roles.
    expect(await failsWith(replication, `SELECT id, group_id, name, created_by FROM group_role`)).toBeNull();
    expect(await failsWith(replication, `SELECT password FROM account`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failsWith(replication, `SELECT id FROM session`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failsWith(replication, `SELECT id FROM admin_audit_log`)).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await failsWith(replication, `INSERT INTO "user" (id, email) VALUES (gen_random_uuid(), 'x')`),
    ).toBe(INSUFFICIENT_PRIVILEGE);

    const role = await getDb().execute(
      sql`SELECT rolreplication FROM pg_roles WHERE rolname = ${names.replication}`,
    );
    expect(role.rows).toEqual([{ rolreplication: true }]);
    // Column grants for every synced table but REPLICATION_WHOLE_TABLES, which get a table grant.
    const replicationRole = summary.roles.find((r) => r.role === names.replication);
    expect(replicationRole?.columns).toEqual(
      Object.fromEntries(
        made.replication
          .filter((g) => !REPLICATION_WHOLE_TABLES.includes(g.table))
          .map((g) => [g.table, [...g.columns].sort()]),
      ),
    );
    expect(replicationRole?.tablePrivileges).toEqual({ SELECT: REPLICATION_WHOLE_TABLES.length });
  });

  // PowerSync's first snapshot of each published table is `SELECT * FROM <table>`
  // (1.28.3, module-postgres SnapshotQuery). A synced table whose stream leaves a
  // column out, and that isn't in REPLICATION_WHOLE_TABLES, fails here, not on
  // the first deploy.
  it("lets the replication role run PowerSync's snapshot query on every synced table", async () => {
    const { generated: made } = applied();
    const replication = await connectAs(names.replication);
    const refused: string[] = [];
    for (const { table } of made.replication) {
      const code = await failsWith(replication, `SELECT * FROM ${ident(table)} LIMIT 1`);
      if (code) refused.push(`${table} (${code})`);
    }
    expect(refused).toEqual([]);
  });

  it("leaves none of the retired simple-mode columns in the database", async () => {
    const left = await getDb().$client.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name IN ('care_group', 'care_group_member')
         AND column_name LIKE 'simple\\_%'`,
    );
    expect(left.rows).toEqual([]);
  });

  it("leaves no retired event link column on the todo table", async () => {
    const left = await getDb().$client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'todo' AND column_name IN ('id', 'event_id')`,
    );
    expect(left.rows).toEqual([{ column_name: "id" }]);
  });

  it("publishes the same tables with the same column lists", () => {
    const { generated: made, summary } = applied();
    const sorted = (lists: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(lists).map(([t, cols]) => [t, [...cols].sort()]));
    const expected = Object.fromEntries(made.replication.map((g) => [g.table, g.columns]));
    expect(sorted(summary.publication)).toEqual(sorted(expected));
    expect([...(summary.publication.public_profile ?? [])].sort()).toEqual([
      "avatar_color",
      "avatar_icon",
      "id",
      "image",
      "name",
    ]);
    expect(summary.publication).not.toHaveProperty("user");
    expect(summary.publication).not.toHaveProperty("account");
  });
});
