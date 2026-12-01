import type { ServiceContext } from "../services/types";

import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { customRole } from "../domain";
import { isError } from "../errors";
import { groupRoleModel } from "../models";
import { timelineEntryService } from "../services";
import { MIGRATIONS_FOLDER } from "./migrate";
import { groupRoleId } from "./schema";

// The group's own roles in the database: the migration over rows already
// there (inside one transaction, rolled back), the two role checks, and who
// may read and add a row. Every name is made up.

const file = readdirSync(MIGRATIONS_FOLDER).find((f) => f.endsWith("_group_roles.sql"))!;
const statements = readFileSync(join(MIGRATIONS_FOLDER, file), "utf8").split("--> statement-breakpoint");

const BUILT_IN = "'going', 'driver', 'with', 'phoneSupport', 'gave', 'assisted', 'measured'";
const ROLE_TABLES = ["timeline_entry_member", "timeline_entry_need"] as const;
type RoleTable = (typeof ROLE_TABLES)[number];

let client: pg.Client;
let world: Awaited<ReturnType<typeof setup>>;

const setup = async () => {
  const w = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const entry = ok(
    await timelineEntryService.create(w.u.owner.ctx, {
      groupId: w.groupId,
      kind: "event",
      title: "Clinic visit",
      occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
      timeZone: "America/Los_Angeles",
    }),
  )!;
  return { ...w, entryId: entry.id };
};

beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  world = await setup();
});

afterAll(async () => {
  await client.end();
});

/** Runs `fn` in a transaction that's always rolled back. */
const rolledBack = async (fn: () => Promise<void>) => {
  await client.query("BEGIN");
  try {
    await fn();
  } finally {
    await client.query("ROLLBACK");
  }
};

/** Adds a row with `role`: a person's, or a need's. Returns its id. */
const add = async (table: RoleTable, role: string) => {
  const id = randomUUID();
  const by = world.u.owner.user.id;
  const [column, value] = table === "timeline_entry_member" ? [", name", ", 'Aunt May'"] : ["", ""];
  await client.query(
    `INSERT INTO ${table} (id, group_id, entry_id, role, created_by, updated_by${column})
     VALUES ($1, $2, $3, $4, $5, $5${value})`,
    [id, world.groupId, world.entryId, role, by],
  );
  return id;
};

describe("the group roles migration", () => {
  it("applies with rows present, keeps them, and publishes the table", () =>
    rolledBack(async () => {
      // As the migration before left it: no table, the built-in roles only.
      await client.query("DROP TABLE group_role");
      for (const table of ROLE_TABLES) {
        await client.query(`ALTER TABLE ${table} DROP CONSTRAINT ${table}_role_check`);
        await client.query(
          `ALTER TABLE ${table} ADD CONSTRAINT ${table}_role_check CHECK (role IN (${BUILT_IN})) NOT VALID`,
        );
      }
      const roles = BUILT_IN.split(", ").map((word) => word.slice(1, -1));
      const rows: [RoleTable, string, string][] = [];
      for (const table of ROLE_TABLES)
        for (const role of roles) rows.push([table, await add(table, role), role]);

      for (const statement of statements) await client.query(statement);

      for (const [table, id, role] of rows)
        expect((await client.query(`SELECT role FROM ${table} WHERE id = $1`, [id])).rows).toEqual([
          { role },
        ]);
      for (const table of ROLE_TABLES) await add(table, customRole(randomUUID()));
      const published = await client.query(
        "SELECT 1 FROM pg_publication_tables WHERE pubname = 'powersync' AND tablename = 'group_role'",
      );
      expect(published.rowCount).toBe(1);
    }));
});

describe.each(ROLE_TABLES)("%s's role check", (table) => {
  it("takes a group's own role", () =>
    rolledBack(async () => {
      await add(table, customRole(randomUUID()));
    }));

  const id = randomUUID();
  it.each([
    "custom-x",
    "custom-",
    "cook",
    "",
    `custom-${id.toUpperCase().replace(/^./, "A")}`,
    `custom-${id}x`,
    `x-custom-${id}`,
    `custom-${id}\n`,
  ])("refuses %j", (role) =>
    rolledBack(async () => {
      await expect(add(table, role)).rejects.toThrow(`${table}_role_check`);
    }),
  );
});

describe("a group's own role", () => {
  const create = (who: { ctx: ServiceContext }, name: string) => {
    const { groupId } = world;
    return groupRoleModel.create({
      ...who.ctx,
      data: { id: groupRoleId(groupId, name), groupId, name },
    });
  };

  it.each(["owner", "admin", "caretaker"] as const)("is added by the %s", async (role) => {
    expect(ok(await create(world.u[role], `Cook ${role}`))).toMatchObject({ name: `Cook ${role}` });
  });

  it.each(["viewer", "easy_helper", "easy_viewer", "outsider"] as const)(
    "isn't added by the %s",
    async (role) => {
      expect(isError(await create(world.u[role], `Cook ${role}`))).toBe(true);
    },
  );

  it("is read by every role of its group, and nobody else, and goes with the group", async () => {
    const { u, groupId } = world;
    const row = ok(await create(u.owner, "Note taker"))!;
    for (const role of ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const)
      expect(ok(await groupRoleModel.getById(row.id, u[role].ctx)), role).toMatchObject({
        name: "Note taker",
      });
    expect(ok(await groupRoleModel.getById(row.id, u.outsider.ctx))).toBeNull();

    await rolledBack(async () => {
      await client.query("DELETE FROM timeline_entry WHERE group_id = $1", [groupId]);
      await client.query("DELETE FROM care_group WHERE id = $1", [groupId]);
      expect((await client.query("SELECT 1 FROM group_role WHERE id = $1", [row.id])).rowCount).toBe(0);
    });
  });
});
