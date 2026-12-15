import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { Candidate, CopyRule, LocalId, TemplateRow } from "./demoCopyRegistry";

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { careGroupMemberSchema } from "../db/schema";
import { deleteOrder } from "../db/resetStaging";
import { BASICS_GROUP_ID } from "../db/seeds/basicsGroup";
import { DEV_GROUP_ID } from "../db/seeds/careGroups";
import { newError } from "../errors";
import { DEMO_COPY_REGISTRY } from "./demoCopyRegistry";

// Copies the two template groups for one person: every row of every table
// with a `group_id` column that the registry copies or derives, under fresh
// ids. One map gives every copied id its copy's, in every column, inside JSON
// and inside text (a stored role `custom-<id>`); ids built from other ids
// (`demoCopyRegistry`'s `derive`) are built again from the copy's. Dates stay
// the template's. Ids the copy doesn't hold (members' accounts, the system
// user) stay as they are.

/** The template groups, in the order `copyFor` returns their copies. */
export const TEMPLATE_GROUP_IDS = { bells: DEV_GROUP_ID, basics: BASICS_GROUP_ID } as const;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const CARETAKER: GroupRoleName = "caretaker";
const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

type Reference = { child: string; parent: string };

/** `value` with every uuid in it, in strings and object keys, passed through `idOf`. */
const remap = (value: unknown, idOf: (id: string) => string): unknown => {
  if (typeof value === "string") return value.replace(UUID, idOf);
  if (Array.isArray(value)) return value.map((v) => remap(v, idOf));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k.replace(UUID, idOf), remap(v, idOf)] as const),
    );
  return value;
};

const same = (value: string) => value;

const idOfRow = (row: TemplateRow) => (typeof row.id === "string" ? row.id : "");

/** The candidate that builds `id` from the template's own values, if any. */
const builder = (id: string, candidates: readonly Candidate[]) =>
  candidates.find((c) => c(same).toLowerCase() === id.toLowerCase());

/**
 * The ids map: each template id to its copy's, worked out on first ask. A row's
 * id is its derivation's from the copy's values (`derive`), else fresh; an id
 * only inside rows (`localIds`) likewise; any other id is kept.
 */
const idMap = (rows: { table: string; row: TemplateRow }[], registry: Readonly<Record<string, CopyRule>>) => {
  const byId = new Map<string, { table: string; row: TemplateRow }>();
  const locals = new Map<string, LocalId>();
  for (const held of rows) {
    const id = idOfRow(held.row).toLowerCase();
    // The first holder wins: a note document shares its owner's id.
    if (id && !byId.has(id)) byId.set(id, held);
    const rule = registry[held.table];
    if (rule?.how === "derive")
      for (const local of rule.localIds?.(held.row) ?? []) {
        const key = local.id.toLowerCase();
        if (!locals.has(key)) locals.set(key, local);
      }
  }

  const memo = new Map<string, string>();
  const working = new Set<string>();
  const build = (id: string, candidates: readonly Candidate[]) => {
    const found = builder(id, candidates);
    return found ? found(mapValue).toLowerCase() : randomUUID();
  };
  const ownId = (table: string, row: TemplateRow) => {
    const rule = registry[table];
    return build(idOfRow(row), rule?.how === "derive" ? rule.candidates(row) : []);
  };
  const idOf = (raw: string): string => {
    const id = raw.toLowerCase();
    const known = memo.get(id);
    if (known) return known;
    const held = byId.get(id);
    const local = held ? null : locals.get(id);
    if (!held && !local) return raw;
    if (working.has(id)) throw new Error("An id is built from itself");
    working.add(id);
    const next = held ? ownId(held.table, held.row) : build(id, local!.candidates);
    working.delete(id);
    memo.set(id, next);
    return next;
  };
  const mapValue = (value: string) => value.replace(UUID, idOf);

  /**
   * The copy of a row. Rows sharing an id share its copy's (a note document's is
   * its owner's; a member's contact share may reuse the member's id); a derived
   * one's own derivation must agree.
   */
  const copyRow = (table: string, row: TemplateRow) => {
    const id = idOfRow(row);
    const first = byId.get(id.toLowerCase());
    if (first && first.row !== row && registry[table]?.how === "derive" && ownId(table, row) !== idOf(id))
      throw new Error("A derived id disagrees with the row sharing it");
    return remap(row, idOf) as TemplateRow;
  };
  return { idOf, copyRow };
};

/**
 * Copy both template groups for `userId`, who joins each copy as a caretaker
 * beside the template's members (its owner stays the owner). One transaction
 * (a savepoint in `tx`): a failure leaves nothing. Returns the copies' ids.
 * Refuses when a table with a `group_id` column has no registry entry
 * (`demoCopyService:unlisted`), or a template group is missing
 * (`demoCopyService:noTemplate`).
 */
export const copyFor = (
  tx: Tx,
  { userId }: { userId: string },
  registry: Readonly<Record<string, CopyRule>> = DEMO_COPY_REGISTRY,
) =>
  withTransaction(
    async (t) => {
      const { rows: grouped } = await t.execute<{ name: string }>(sql`
        SELECT DISTINCT table_name AS name FROM information_schema.columns
        WHERE table_schema = current_schema() AND column_name = 'group_id'`);
      if (grouped.some(({ name }) => !registry[name])) return newError({ code: "demoCopyService:unlisted" });
      const copied = grouped.map(({ name }) => name).filter((name) => registry[name]?.how !== "skip");

      const { rows: references } = await t.execute<Reference>(sql`
        SELECT child.relname AS child, parent.relname AS parent
        FROM pg_constraint c
        JOIN pg_class child ON child.oid = c.conrelid
        JOIN pg_class parent ON parent.oid = c.confrelid
        JOIN pg_namespace n ON n.oid = child.relnamespace
        WHERE c.contype = 'f' AND n.nspname = current_schema()`);
      const order = deleteOrder(["care_group", ...copied], references);
      if (!order) throw new Error("The group tables reference each other in a cycle");
      const insertOrder = order.reverse();

      const templates = Object.values(TEMPLATE_GROUP_IDS);
      const { rows: columns } = await t.execute<{ table: string; column: string }>(sql`
        SELECT table_name AS table, column_name AS column FROM information_schema.columns
        WHERE table_schema = current_schema() AND is_generated = 'NEVER'
          AND table_name IN (${sql.join(insertOrder, sql`, `)})
        ORDER BY ordinal_position`);

      const rows: { table: string; row: TemplateRow }[] = [];
      for (const table of insertOrder) {
        const filter = table === "care_group" ? sql.identifier("id") : sql.identifier("group_id");
        const { rows: found } = await t.execute<{ row: TemplateRow }>(sql`
          SELECT to_json(r) AS row FROM ${sql.identifier(table)} r
          WHERE ${filter} IN (${sql.join(templates, sql`, `)})`);
        for (const { row } of found) rows.push({ table, row });
      }
      const groups = rows.filter((r) => r.table === "care_group").length;
      if (groups !== templates.length) return newError({ code: "demoCopyService:noTemplate" });

      const { idOf, copyRow } = idMap(rows, registry);
      for (const table of insertOrder) {
        const copies = rows.filter((r) => r.table === table).map((r) => copyRow(table, r.row));
        if (!copies.length) continue;
        const names = sql.join(
          columns.filter((c) => c.table === table).map((c) => sql.identifier(c.column)),
          sql`, `,
        );
        // One statement per table: a row may reference another row of its own table.
        await t.execute(sql`
          INSERT INTO ${sql.identifier(table)} (${names})
          SELECT ${names} FROM json_populate_recordset(NULL::${sql.identifier(table)}, ${JSON.stringify(copies)}::json)`);
      }

      const ids = { bells: idOf(TEMPLATE_GROUP_IDS.bells), basics: idOf(TEMPLATE_GROUP_IDS.basics) };
      await t
        .insert(careGroupMemberSchema)
        .values(Object.values(ids).map((groupId) => ({ groupId, userId, role: CARETAKER, ...audits })));
      return ids;
    },
    { tx },
  );
