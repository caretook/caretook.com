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
import { builtInRoleRowId, groupRoleId, HIDEABLE_BUILT_IN_ROLES } from "./schema";

// The group's own roles in the database: the migration over rows already
// there (inside one transaction, rolled back), the two role checks, a row's
// hidden and built-in columns, and who may read and add a row. Every name is
// made up.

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

describe("a group role row's hidden and built-in columns", () => {
  /** Adds a `group_role` row by SQL, with `extra` columns. Returns its id. */
  const addRow = async (extra: Record<string, unknown> = {}) => {
    const id = randomUUID();
    const by = world.u.owner.user.id;
    const columns = ["id", "group_id", "name", "created_by", "updated_by", ...Object.keys(extra)];
    const values = [id, world.groupId, `Role ${id.slice(0, 8)}`, by, by, ...Object.values(extra)];
    const params = values.map((_, i) => `$${i + 1}`).join(", ");
    await client.query(`INSERT INTO group_role (${columns.join(", ")}) VALUES (${params})`, values);
    return id;
  };
  const read = async (id: string) =>
    (
      await client.query<{ hidden: boolean; builtin: string | null }>(
        "SELECT hidden, builtin FROM group_role WHERE id = $1",
        [id],
      )
    ).rows;

  it("defaults to not hidden, with no built-in", () =>
    rolledBack(async () => {
      expect(await read(await addRow())).toEqual([{ hidden: false, builtin: null }]);
    }));

  it.each(HIDEABLE_BUILT_IN_ROLES)("takes the built-in %s, hidden", (word) =>
    rolledBack(async () => {
      expect(await read(await addRow({ builtin: word, hidden: true }))).toEqual([
        { hidden: true, builtin: word },
      ]);
    }),
  );

  it.each(["with", "gave", "cook", "Going", "", "custom-x"])("refuses the built-in %j", (word) =>
    rolledBack(async () => {
      await expect(addRow({ builtin: word })).rejects.toThrow("group_role_builtin_check");
    }),
  );
});

describe("a built-in's row id", () => {
  const groupId = "3f2c8a51-7d4e-4b9a-a1c6-0e5d9b7f2a48";
  const other = "9a1b7c3d-2e4f-4a6b-8c0d-1e2f3a4b5c6d";

  it("is stable, and the same in any case of the group id", () => {
    for (const word of HIDEABLE_BUILT_IN_ROLES) {
      expect(builtInRoleRowId(groupId, word)).toBe(builtInRoleRowId(groupId, word));
      expect(builtInRoleRowId(groupId.toUpperCase(), word)).toBe(builtInRoleRowId(groupId, word));
    }
  });

  it("differs by word and by group", () => {
    const ids = HIDEABLE_BUILT_IN_ROLES.flatMap((word) => [
      builtInRoleRowId(groupId, word),
      builtInRoleRowId(other, word),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("differs from the row id of a name spelled as the word, its label or its key", () => {
    for (const word of HIDEABLE_BUILT_IN_ROLES)
      for (const name of [word, word.toUpperCase(), "Going", "Driver", "Phone support", `/builtin/${word}`])
        expect(builtInRoleRowId(groupId, word)).not.toBe(groupRoleId(groupId, name));
  });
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
