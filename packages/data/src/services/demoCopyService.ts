import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { Candidate, CopyRule, DateMover, DateRule, LocalId, TemplateRow } from "./demoCopyRegistry";

import { randomBytes, randomUUID } from "node:crypto";
import { inArray, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import { careGroupMemberSchema, FALLBACK_TIME_ZONE, groupFileKeySchema } from "../db/schema";
import { deleteOrder, references } from "../db/deleteOrder";
import { BASICS_GROUP_ID, DEV_GROUP_ID } from "../db/seeds/templateGroupIds";
import { dayInZone } from "../domain/core/zonedDay";
import { daysBetween, moveDate, moveInstant, moveRule } from "../domain/demo/dateShift";
import { FILE_KEY_BYTES, sealedIdOf, unwrapFileKey, wrapFileKey } from "../domain/documents";
import { isError, newError } from "../errors";
import { rebuildShares } from "./memberSharingService";
import { type KeyService, keyService } from "../files";
import {
  DEMO_COPY_REGISTRY,
  DEMO_GROUP_DATES,
  ISO_DATE,
  ISO_INSTANT,
  namesDatePath,
  UNMOVED,
  UUID_PATTERN,
} from "./demoCopyRegistry";

// Copies the two template groups for one person: every row of every table
// with a `group_id` column that the registry copies or derives, under fresh
// ids. One map gives every copied id its copy's, in every column, inside JSON
// and inside text (a stored role `custom-<id>`); ids built from other ids
// (`demoCopyRegistry`'s `derive`) are built again from the copy's, with its
// moved dates. Every date the registry names as moved (columns, JSON paths,
// repeat rules) moves by the whole days from the template group's creation day
// to the copy's day, keeping its wall-clock time in its row's zone; a timeline
// entry that had happened when the template was made but would fall after the
// copy's now is left out, with what hangs off it (`leftOut`). Ids the
// copy doesn't hold (members' accounts, the system user) stay as they are.
// Documents share the template's stored bytes: a copy group gets its own file
// key, each document's file key is wrapped again with it under the copy's id,
// and the copy names the id the bytes were sealed under. No bytes are read.
// The key service is called only before the copy's transaction (`copyKeys`),
// never while it is open.

/** The template groups, in the order `copyFor` returns their copies. */
export const TEMPLATE_GROUP_IDS = { bells: DEV_GROUP_ID, basics: BASICS_GROUP_ID } as const;

const UUID = new RegExp(UUID_PATTERN, "gi");

const CARETAKER: GroupRoleName = "caretaker";
const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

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
  candidates.find((c) => c(same, UNMOVED).toLowerCase() === id.toLowerCase());

/** The mover of `days` whole days, instants kept at their wall-clock time in `zone`. */
const moverOf = (days: number, zone: string): DateMover =>
  days === 0
    ? UNMOVED
    : {
        instant: (iso) => moveInstant(iso, days, zone),
        date: (day) => moveDate(day, days),
        rule: (rule) => moveRule(rule, days),
      };

/** A date or time value moved: an ISO instant or calendar date; anything else as it is. */
const moveValue = (value: unknown, move: DateMover) => {
  if (typeof value !== "string") return value;
  if (ISO_INSTANT.test(value)) return move.instant(value);
  if (ISO_DATE.test(value)) return move.date(value);
  return value;
};

/** A JSON value with each date at a path `patterns` names moved. */
const moveJson = (
  value: unknown,
  patterns: readonly string[],
  move: DateMover,
  path: string[] = [],
): unknown => {
  if (typeof value === "string") return namesDatePath(patterns, path) ? moveValue(value, move) : value;
  if (Array.isArray(value)) return value.map((v, i) => moveJson(v, patterns, move, [...path, String(i)]));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, moveJson(v, patterns, move, [...path, k])] as const),
    );
  return value;
};

/** `row` with the dates `rule` names moved. */
const moveRow = (row: TemplateRow, rule: DateRule, move: DateMover): TemplateRow => {
  if (move === UNMOVED) return row;
  const out = { ...row };
  for (const column of rule.move) out[column] = moveValue(out[column], move);
  for (const column of rule.rules ?? [])
    if (typeof out[column] === "string") out[column] = move.rule(out[column]);
  for (const [column, patterns] of Object.entries(rule.json ?? {}))
    out[column] = moveJson(out[column], patterns, move);
  return out;
};

/** The date rule of a copied table (the group's own row's for `care_group`). */
const datesOf = (registry: Readonly<Record<string, CopyRule>>, table: string): DateRule => {
  if (table === "care_group") return DEMO_GROUP_DATES;
  const rule = registry[table];
  return rule && rule.how !== "skip" ? rule.dates : { move: [] };
};

/**
 * The ids map: each template id to its copy's, worked out on first ask. A row's
 * id is its derivation's from the copy's values (`derive`), else fresh; an id
 * only inside rows (`localIds`) likewise; any other id is kept.
 */
const idMap = (
  rows: { table: string; row: TemplateRow }[],
  registry: Readonly<Record<string, CopyRule>>,
  moverFor: (table: string, row: TemplateRow) => DateMover,
  fixed: ReadonlyMap<string, string>,
) => {
  const byId = new Map<string, { table: string; row: TemplateRow }>();
  const locals = new Map<string, LocalId & { move: DateMover }>();
  for (const held of rows) {
    const id = idOfRow(held.row).toLowerCase();
    // The first holder wins: a note document shares its owner's id.
    if (id && !byId.has(id)) byId.set(id, held);
    const rule = registry[held.table];
    if (rule?.how === "derive")
      for (const local of rule.localIds?.(held.row) ?? []) {
        const key = local.id.toLowerCase();
        if (!locals.has(key)) locals.set(key, { ...local, move: moverFor(held.table, held.row) });
      }
  }

  const memo = new Map<string, string>(fixed);
  const working = new Set<string>();
  const build = (id: string, candidates: readonly Candidate[], move: DateMover) => {
    const found = builder(id, candidates);
    return found ? found(mapValue, move).toLowerCase() : randomUUID();
  };
  const ownId = (table: string, row: TemplateRow) => {
    const rule = registry[table];
    return build(idOfRow(row), rule?.how === "derive" ? rule.candidates(row) : [], moverFor(table, row));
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
    const next = held ? ownId(held.table, held.row) : build(id, local!.candidates, local!.move);
    working.delete(id);
    memo.set(id, next);
    return next;
  };
  const mapValue = (value: string) => value.replace(UUID, idOf);

  /**
   * The copy of a row, its dates moved. Rows sharing an id share its copy's (a
   * note document's is its owner's; a member's contact share may reuse the
   * member's id); a derived one's own derivation must agree.
   */
  const copyRow = (table: string, row: TemplateRow) => {
    const id = idOfRow(row);
    const first = byId.get(id.toLowerCase());
    if (first && first.row !== row && registry[table]?.how === "derive" && ownId(table, row) !== idOf(id))
      throw new Error("A derived id disagrees with the row sharing it");
    return moveRow(remap(row, idOf) as TemplateRow, datesOf(registry, table), moverFor(table, row));
  };
  return { idOf, copyRow };
};

/**
 * The template rows a copy leaves out: each timeline entry that had happened
 * when its template was made (`occurred_at` before the group's `created_at`)
 * but whose moved time falls after `now`, as when a copy is made earlier in the
 * day than its template was, so a copy shows no logged entry ahead of its own
 * now. Moving such an entry back a day instead would land it on the day before's
 * own sample (a daily Med time's round and dose ids are built from its day, so
 * the two would merge or collide). With an entry go its whole dose round
 * (`passLogId`) and every row naming a left-out row in a column (its members,
 * needs, tags, links, roles, documents, its note document, which shares its
 * id, and that note's updates). Planned things (entries after the template was
 * made) move with their group.
 */
const leftOut = (
  rows: { table: string; row: TemplateRow }[],
  now: number,
  shiftOf: (row: TemplateRow) => { days: number; zone: string; reset: number } | undefined,
) => {
  const roundOf = (row: TemplateRow) => {
    const details = row.details as Record<string, unknown> | null;
    return typeof details?.passLogId === "string" ? details.passLogId : null;
  };
  const out = new Set<{ table: string; row: TemplateRow }>();
  const ids = new Set<string>();
  const rounds = new Set<string>();
  const leave = (held: { table: string; row: TemplateRow }) => {
    out.add(held);
    ids.add(idOfRow(held.row).toLowerCase());
    const round = held.table === "timeline_entry" ? roundOf(held.row) : null;
    if (round) rounds.add(round);
  };
  for (const held of rows) {
    if (held.table !== "timeline_entry") continue;
    const shift = shiftOf(held.row);
    const at = typeof held.row.occurred_at === "string" ? held.row.occurred_at : null;
    if (!shift || !at || new Date(at).getTime() >= shift.reset) continue;
    if (new Date(moveInstant(at, shift.days, shift.zone)).getTime() > now) leave(held);
  }
  const hangsOff = ({ table, row }: { table: string; row: TemplateRow }) => {
    const round = table === "timeline_entry" ? roundOf(row) : null;
    if (round && rounds.has(round)) return true;
    return Object.values(row).some((v) => typeof v === "string" && ids.has(v.toLowerCase()));
  };
  for (let grew = out.size > 0; grew;) {
    grew = false;
    for (const held of rows)
      if (!out.has(held) && hangsOff(held)) {
        leave(held);
        grew = true;
      }
  }
  return out;
};

type Rekey = (table: string, template: TemplateRow, copy: TemplateRow) => TemplateRow;

const keyUnavailable = (cause?: unknown) => newError({ code: "demoCopyService:keyUnavailable", cause });

type GroupKeys = {
  /** The template's wrapped key these were made from. */
  wrapped: string;
  from: Uint8Array<ArrayBuffer>;
  to: Uint8Array<ArrayBuffer>;
  /** `to`, wrapped by the key service for the copy group. */
  wrappedTo: string;
};

/** A copy's group ids and group keys, made by `copyKeys` before its transaction. */
export type CopyKeys = {
  /** Each template group's id to its copy's. */
  groups: ReadonlyMap<string, string>;
  /** Each template group with a file key: its keys. */
  keys: ReadonlyMap<string, GroupKeys>;
};

/**
 * The key-service half of a copy, run before its transaction opens so no
 * transaction waits on the key service: picks each copy group's id, and for
 * each template group with a file key unwraps it and wraps a fresh key for
 * its copy (`documentService.groupKey` likewise wraps between transactions).
 * Writes nothing, so a refusal or failure here leaves no copy. A key that
 * won't open, or no key service while a template has a key, refuses
 * (`demoCopyService:keyUnavailable`).
 */
export const copyKeys = async (
  keys: KeyService | null = keyService(),
): Promise<CopyKeys | ReturnType<typeof keyUnavailable>> => {
  const templates: string[] = Object.values(TEMPLATE_GROUP_IDS);
  const groups = new Map(templates.map((id) => [id, randomUUID()] as const));
  const rows = await getDb()
    .select({ groupId: groupFileKeySchema.groupId, wrappedKey: groupFileKeySchema.wrappedKey })
    .from(groupFileKeySchema)
    .where(inArray(groupFileKeySchema.groupId, templates));
  const made = new Map<string, GroupKeys>();
  if (!rows.length) return { groups, keys: made };
  if (!keys) return keyUnavailable();
  try {
    for (const { groupId, wrappedKey } of rows) {
      const from = new Uint8Array(await keys.unwrap(wrappedKey, groupId));
      const to = new Uint8Array(randomBytes(FILE_KEY_BYTES));
      made.set(groupId, {
        wrapped: wrappedKey,
        from,
        to,
        wrappedTo: await keys.wrap(to, groups.get(groupId)!),
      });
    }
  } catch (cause) {
    return keyUnavailable(cause);
  }
  return { groups, keys: made };
};

/**
 * How the copy's group file keys and documents are keyed, from `copyKeys`'
 * keys: each copy group's key wrapped for it; each document's file key
 * unwrapped with the template group's key under the template's id and wrapped
 * with the copy group's key under the copy's id (no key service), the copy's
 * `sealed_as` naming the id its stored bytes were sealed under. Store keys and
 * sizes stay. A template key that isn't the one `copyKeys` opened, or a file
 * key that won't open, refuses (`demoCopyService:keyUnavailable`).
 */
const documentKeys = async (
  rows: { table: string; row: TemplateRow }[],
  idOf: (id: string) => string,
  prepared: CopyKeys,
): Promise<Rekey | ReturnType<typeof keyUnavailable>> => {
  const groupKeys = rows.filter((r) => r.table === "group_file_key").map((r) => r.row);
  const documents = rows.filter((r) => r.table === "recipient_document").map((r) => r.row);
  if (!groupKeys.length && !documents.length) return (_, __, copy) => copy;

  for (const row of groupKeys)
    if (prepared.keys.get(String(row.group_id))?.wrapped !== row.wrapped_key) return keyUnavailable();
  const wrappedFile = new Map<string, string>();
  try {
    for (const row of documents) {
      const id = idOfRow(row);
      const group = groupKeys.some((g) => g.group_id === row.group_id)
        ? prepared.keys.get(String(row.group_id))
        : undefined;
      if (!group) return keyUnavailable();
      const fileKey = await unwrapFileKey(group.from, String(row.wrapped_key), id);
      wrappedFile.set(id, await wrapFileKey(group.to, fileKey, idOf(id)));
    }
  } catch (cause) {
    return keyUnavailable(cause);
  }

  return (table, template, copy) => {
    if (table === "group_file_key")
      return { ...copy, wrapped_key: prepared.keys.get(String(template.group_id))?.wrappedTo };
    if (table === "recipient_document")
      return {
        ...copy,
        wrapped_key: wrappedFile.get(idOfRow(template)),
        sealed_as: sealedIdOf({
          id: idOfRow(template),
          sealedAs: typeof template.sealed_as === "string" ? template.sealed_as : null,
        }),
      };
    return copy;
  };
};

/**
 * Copy both template groups for `userId`, who joins each copy as a caretaker
 * beside the template's members (its owner stays the owner). Each copy's dates
 * move by the whole days from its template's creation day to `now`'s (the
 * clock by default), both in its care recipient's zone; an entry logged before
 * the template was made never lands after `now` (`leftOut`). One transaction
 * (a savepoint in `tx`): a failure leaves nothing. Returns the copies' ids.
 * Refuses when a table with a `group_id` column has no registry entry
 * (`demoCopyService:unlisted`), a template group is missing
 * (`demoCopyService:noTemplate`), or its documents can't be keyed for the copy
 * (`demoCopyService:keyUnavailable`, also when a template's key changed
 * since `copyKeys`). The copies' group ids and keys are `keys`', made by
 * `copyKeys` before the transaction; nothing here calls the key service.
 */
export const copyFor = (
  tx: Tx,
  { userId, keys, now = Date.now() }: { userId: string; keys: CopyKeys; now?: number },
  registry: Readonly<Record<string, CopyRule>> = DEMO_COPY_REGISTRY,
) =>
  withTransaction(
    async (t) => {
      const { rows: grouped } = await t.execute<{ name: string }>(sql`
        SELECT DISTINCT table_name AS name FROM information_schema.columns
        WHERE table_schema = current_schema() AND column_name = 'group_id'`);
      if (grouped.some(({ name }) => !registry[name])) return newError({ code: "demoCopyService:unlisted" });
      const copied = grouped.map(({ name }) => name).filter((name) => registry[name]?.how !== "skip");

      const order = deleteOrder(["care_group", ...copied], await references(t));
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

      // Each template group's days and zone: its care recipient's.
      const zones = new Map(
        rows
          .filter((r) => r.table === "care_recipient")
          .map(({ row }) => [String(row.group_id), String(row.time_zone)] as const),
      );
      const shifts = new Map(
        rows
          .filter((r) => r.table === "care_group")
          .map(({ row }) => {
            const zone = zones.get(idOfRow(row)) ?? FALLBACK_TIME_ZONE;
            const reset = new Date(String(row.created_at));
            const created = dayInZone(reset, zone);
            return [
              idOfRow(row),
              { days: daysBetween(created, dayInZone(new Date(now), zone)), zone, reset: reset.getTime() },
            ] as const;
          }),
      );
      const shiftOf = (table: string, row: TemplateRow) =>
        shifts.get(table === "care_group" ? idOfRow(row) : String(row.group_id));
      const zoneOf = (row: TemplateRow, zone: string) =>
        typeof row.time_zone === "string" && row.time_zone ? row.time_zone : zone;
      const out = leftOut(rows, now, (row) => {
        const shift = shiftOf("timeline_entry", row);
        return shift && { ...shift, zone: zoneOf(row, shift.zone) };
      });
      const kept = rows.filter((held) => !out.has(held));
      const moverFor = (table: string, row: TemplateRow) => {
        const shift = shiftOf(table, row);
        return shift ? moverOf(shift.days, zoneOf(row, shift.zone)) : UNMOVED;
      };

      const { idOf, copyRow } = idMap(kept, registry, moverFor, keys.groups);
      const rekey = await documentKeys(kept, idOf, keys);
      if (isError(rekey)) return rekey;
      for (const table of insertOrder) {
        const copies = kept
          .filter((r) => r.table === table)
          .map((r) => rekey(table, r.row, copyRow(table, r.row)));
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
      for (const groupId of Object.values(ids)) {
        const shown = await rebuildShares(t, userId, groupId);
        if (isError(shown)) return shown;
      }
      return ids;
    },
    { tx },
  );
