import type { SymptomTypeAddInput, Tx } from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, asc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { hasGroupRole, isLoggerRole, isWriterRole, OWNER_ROLES, SYSTEM_USER } from "../constants";
import { dbMayFail, getDb, txOrDb, withTransaction } from "../db";
import {
  careGroupSchema,
  DEFAULT_SYMPTOMS,
  resolveSymptom,
  SYMPTOM_NAME_MAX,
  symptomKey,
  symptomName,
  symptomTypeAddZSchema,
  symptomTypeNameZSchema,
  symptomTypeRow,
  symptomTypeSchema,
  timelineEntrySchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, symptomTypeModel } from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { invalid } from "./invalid";

// A care group's symptom catalog. Write through here:
// the id and the key are derived from the group and the name
// (`symptomTypeRow`), so adding a name the group already has, in any case
// or spacing, returns that row. Rows are never renamed or removed; a writer
// archives one and brings it back (`archive`, `unarchive`).
//
// Three ways in: `addDefaults` when a group is made, `ensure` when someone
// logs a name, and `backfill` (the migrate command and the seed's last step)
// for groups and entries from before the catalog.

export const schemaName = symptomTypeModel.schemaName;

const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

/**
 * The group's catalog lock (B-992), held to the end of `tx`: `replace` takes
 * it exclusive, and every symptom entry write (through `ensure`, or the entry
 * service's own check) takes it shared before it reads which row a name logs
 * under. So a write can't resolve a name, or keep a stored pointer, from the
 * catalog as it was before a replace and land after it, on the tombstone the
 * replace just made. Taken before any name's lock, so the order is always
 * catalog, then name.
 */
export const lockCatalog = (tx: Tx, groupId: string, mode: "shared" | "exclusive") => {
  const key = `symptom_catalog:${groupId.toLowerCase()}`;
  return dbMayFail(
    () =>
      tx.execute(
        mode === "shared"
          ? sql`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`
          : sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
      ),
    "baseModel:update",
    { schemaName },
  );
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** A group's catalog, A to Z. Any member; nobody else sees a row. */
export const list = (ctx: ServiceContext, { groupId }: { groupId: string }) =>
  symptomTypeModel.list({ ...ctx, filter: { groupId: { type: "eq", value: groupId } } });

export const getById = (ctx: ServiceContext, id: string) => symptomTypeModel.getById(id, ctx);

/** The group's row for `name` (any case or spacing), or null. */
export const getByName = (ctx: ServiceContext, groupId: string, name: string) =>
  symptomTypeModel.get({
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId }, nameKey: { type: "eq", value: symptomKey(name) } },
  });

/**
 * The row `name` logs under: the group's row for it, or
 * a deleted name's replacement (`resolveSymptom`); null when the group has
 * no row for it. Adds nothing.
 */
export const getResolved = async (ctx: ServiceContext, groupId: string, name: string) => {
  const row = await getByName(ctx, groupId, name);
  if (isError(row) || !row?.replacedById) return row;
  const replacement = await getById(ctx, row.replacedById);
  if (isError(replacement)) return replacement;
  return resolveSymptom(name, replacement ? [row, replacement] : [row]);
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * The group's row for `name`, added when it has none: as the actor (who must
 * be able to log: `LOGGERS`), inside the caller's transaction when there is
 * one. Idempotent: any case or spacing of a name returns its one row, and two
 * transactions adding the same name at once wait for each other (an
 * advisory lock on the derived id) instead of colliding. A deleted name (a
 * tombstone) returns its replacement (`resolveSymptom`), and adds nothing.
 * Holds the catalog lock shared (`lockCatalog`) first, so it never answers
 * with a row a running `replace` is retiring.
 */
export const ensure = (ctx: ServiceContext, groupId: string, name: string) =>
  withTransaction(async (tx) => {
    const parsed = symptomTypeNameZSchema.safeParse(name);
    if (!parsed.success)
      return invalid(
        "symptomTypeService:invalid",
        parsed.error.issues.map(({ message }) => ({ path: ["name"], message })),
      );
    const row = symptomTypeRow(groupId, parsed.data);

    const catalog = await lockCatalog(tx, groupId, "shared");
    if (isError(catalog)) return catalog;
    const lock = await dbMayFail(
      () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${row.id}, 0))`),
      "baseModel:create",
      { schemaName },
    );
    if (isError(lock)) return lock;

    const existing = await getResolved({ ...ctx, tx }, groupId, row.name);
    if (isError(existing) || existing) return existing;
    return symptomTypeModel.create({ ...ctx, tx, data: row });
  }, ctx);

/**
 * A device's new name (its `symptom_type` PUT): the
 * group's row for `name`, added when it has none, as `ensure` does. Only
 * someone who may log in the group gets an answer, even for a name the group
 * already has: a viewer's or Easy viewer's upload is refused, never applied.
 * The device's id, when given, must be the one derived from the group and name.
 */
export const add = (ctx: ServiceContext, input: SymptomTypeAddInput) =>
  withTransaction(async (tx) => {
    const parsed = symptomTypeAddZSchema.safeParse(input);
    if (!parsed.success) return invalid("symptomTypeService:invalid", parsed.error);
    const { groupId, name } = parsed.data;
    if (!ctx.authUser) return rejectError(null);
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!isLoggerRole(role)) return rejectError(ctx.authUser);
    }
    return ensure({ ...ctx, tx }, groupId, name);
  }, ctx);

/**
 * Archive one of the group's rows (`archived: true`) or bring it back, as a
 * writer (`WRITERS`): online only (oRPC), never uploaded. Idempotent: a
 * repeat returns the row unchanged. Refuses another group's row or a missing
 * one (`notFound`) and a tombstone (`merged`). Records the actor in
 * `updated_by`.
 */
const setArchived = (
  ctx: ServiceContext,
  { groupId, id }: { groupId: string; id: string },
  archived: boolean,
) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return rejectError(null);
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!isWriterRole(role)) return rejectError(ctx.authUser);
    }
    const row = await getById({ ...ctx, tx }, id);
    if (isError(row)) return row;
    if (!row || row.groupId !== groupId) return newError({ code: "symptomTypeService:notFound" });
    if (row.replacedById) return newError({ code: "symptomTypeService:merged" });
    if (!!row.archivedAt === archived) return row;

    const changed = await symptomTypeModel.setArchived(
      { groupId, id, archived },
      { actorId: ctx.authUser.id, tx },
    );
    if (isError(changed)) return changed;
    return getById({ ...ctx, tx }, id);
  }, ctx);

/** Archive a symptom: it leaves suggestions and pickers; its entries stay. See `setArchived`. */
export const archive = (ctx: ServiceContext, input: { groupId: string; id: string }) =>
  setArchived(ctx, input, true);

/** Bring an archived symptom back. See `setArchived`. */
export const unarchive = (ctx: ServiceContext, input: { groupId: string; id: string }) =>
  setArchived(ctx, input, false);

/**
 * Delete symptom `id` into `replacementId`, as an owner
 * (`OWNER_ROLES`): online only (oRPC), one transaction. Every entry pointing
 * at `id`, soft-deleted ones too, moves to the replacement (its pointer and,
 * when live, `details.name`, with `updated_at` now and the actor in `updated_by`);
 * tombstones that pointed at `id` now point at the replacement, so there's
 * never a chain; and `id` becomes a tombstone (`replaced_by_id`, archived
 * when it wasn't), kept so its derived id can't come back as a new row.
 * Takes the catalog lock exclusive first (`lockCatalog`: every symptom entry
 * write in the group waits, and then sees the tombstone), then the rows.
 * Refuses the same id (`sameSymptom`), a
 * missing or another group's row (`notFound`) or replacement
 * (`replacementNotFound`), and a tombstone as either (`merged`,
 * `replacementMerged`): a rerun is refused and changes nothing. Returns how
 * many entries moved.
 */
export const replace = (
  ctx: ServiceContext,
  { groupId, id, replacementId }: { groupId: string; id: string; replacementId: string },
) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return rejectError(null);
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!hasGroupRole(OWNER_ROLES, role)) return rejectError(ctx.authUser);
    }
    const from = id.toLowerCase();
    const to = replacementId.toLowerCase();
    if (from === to) return newError({ code: "symptomTypeService:sameSymptom" });

    const lock = await lockCatalog(tx, groupId, "exclusive");
    if (isError(lock)) return lock;
    const ids = [from, to].sort();
    const t = symptomTypeSchema;
    const rows = await dbMayFail(
      () => tx.select().from(t).where(inArray(t.id, ids)).orderBy(asc(t.id)).for("update"),
      "baseModel:update",
      { schemaName },
    );
    if (isError(rows)) return rows;
    const row = rows.find((r) => r.id === from);
    const replacement = rows.find((r) => r.id === to);
    if (!row || row.groupId !== groupId) return newError({ code: "symptomTypeService:notFound" });
    if (row.replacedById) return newError({ code: "symptomTypeService:merged" });
    if (!replacement || replacement.groupId !== groupId)
      return newError({ code: "symptomTypeService:replacementNotFound" });
    if (replacement.replacedById) return newError({ code: "symptomTypeService:replacementMerged" });

    const actorId = ctx.authUser.id;
    // Raw SQL: one statement for every entry, deleted ones too, with a live
    // one's `details.name` set inside the JSON (a deleted one's details were
    // scrubbed, `SCRUB_SPECS`, and stay so).
    const moved = await dbMayFail(
      () =>
        tx.execute(sql`
          UPDATE timeline_entry SET
            symptom_type_id = ${to}::uuid,
            details = CASE WHEN deleted_at IS NULL
              THEN jsonb_set(COALESCE(details, '{}'::jsonb), '{name}', to_jsonb(${replacement.name}::text))
              ELSE details END,
            updated_at = now(),
            updated_by = ${actorId}::uuid
          WHERE group_id = ${groupId}::uuid AND symptom_type_id = ${from}::uuid`),
      "baseModel:update",
      { schemaName },
    );
    if (isError(moved)) return moved;

    const repointed = await dbMayFail(
      () =>
        tx
          .update(t)
          .set({ replacedById: to, updatedBy: actorId })
          .where(and(eq(t.groupId, groupId), eq(t.replacedById, from))),
      "baseModel:update",
      { schemaName },
    );
    if (isError(repointed)) return repointed;

    const marked = await dbMayFail(
      () =>
        tx
          .update(t)
          .set({ replacedById: to, archivedAt: sql`COALESCE(${t.archivedAt}, now())`, updatedBy: actorId })
          .where(and(eq(t.groupId, groupId), eq(t.id, from))),
      "baseModel:update",
      { schemaName },
    );
    if (isError(marked)) return marked;

    return { moved: moved.rowCount ?? 0 };
  }, ctx);

/**
 * Catalog rows per insert. A statement takes at most 65,535 parameters and a
 * row binds six, so a batch of groups' defaults (`BATCH` groups, one row per
 * default each) doesn't fit in one.
 */
const INSERT_ROWS = 1000;

/** Insert catalog rows as the system, leaving any the group already has. Returns how many were added. */
const insertRows = async (tx: Tx | undefined, rows: ReturnType<typeof symptomTypeRow>[]) => {
  let count = 0;
  for (let at = 0; at < rows.length; at += INSERT_ROWS) {
    const added = await dbMayFail(
      () =>
        txOrDb(tx)
          .insert(symptomTypeSchema)
          .values(rows.slice(at, at + INSERT_ROWS).map((r) => ({ ...r, ...audits })))
          .onConflictDoNothing()
          .returning({ id: symptomTypeSchema.id }),
      "symptomTypeService:backfill",
    );
    if (isError(added)) return added;
    count += added.length;
  }
  return count;
};

/**
 * A new care group's catalog (`DEFAULT_SYMPTOMS`), as the system, inside the
 * caller's transaction. Every way of creating a group calls this. Returns
 * null, or the error.
 */
export const addDefaults = async (tx: Tx, groupId: string) => {
  const added = await insertRows(
    tx,
    DEFAULT_SYMPTOMS.map((name) => symptomTypeRow(groupId, name)),
  );
  return isError(added) ? added : null;
};

/**
 * Run `fn` on the `rows` whose group is still there, those groups held `FOR
 * KEY SHARE` (what a foreign key takes) to its end: a deletion that came
 * first is waited for, and one that comes after waits. Locked in id order, as
 * an account's deletion locks its groups, and before the types and entries, as
 * every deletion does, so the two never deadlock.
 */
const onLiveGroups = <R extends { groupId: string }, T>(
  rows: R[],
  fn: (tx: Tx, live: R[]) => Promise<T | AppError>,
) =>
  withTransaction(async (tx) => {
    const groups = await dbMayFail(
      () =>
        tx
          .select({ id: careGroupSchema.id })
          .from(careGroupSchema)
          .where(inArray(careGroupSchema.id, [...new Set(rows.map((row) => row.groupId))]))
          .orderBy(asc(careGroupSchema.id))
          .for("key share"),
      "symptomTypeService:backfill",
    );
    if (isError(groups)) return groups;
    const ids = new Set(groups.map(({ id }) => id));
    return fn(
      tx,
      rows.filter((row) => ids.has(row.groupId)),
    );
  });

/** `insertRows` on the groups still there, a statement per transaction. Returns how many were added. */
const insertLiveRows = async (rows: ReturnType<typeof symptomTypeRow>[]) => {
  let count = 0;
  for (let at = 0; at < rows.length; at += INSERT_ROWS) {
    const added = await onLiveGroups(rows.slice(at, at + INSERT_ROWS), insertRows);
    if (isError(added)) return added;
    count += added;
  }
  return count;
};

/** An entry with no pointer yet, and the type its name derives. */
type Pointer = { entryId: string; groupId: string; typeId: string };

/**
 * Point entries of the groups still there at their types, only where the pointer is still null: at a
 * deleted name's replacement (`resolveSymptom`) when its row is a tombstone. Raw
 * SQL, so Drizzle's `$onUpdate` doesn't bump `updated_at`, and `updated_by`
 * is never named: an edit made on a device since still wins, and
 * `details.name` is left as written. Returns how many were filled.
 */
const fillPointers = async (pointers: Pointer[]) =>
  pointers.length ? onLiveGroups(pointers, fillLivePointers) : 0;

const fillLivePointers = async (tx: Tx, pointers: Pointer[]) => {
  if (!pointers.length) return 0;
  const resolved = await resolvedIds(tx, [...new Set(pointers.map((p) => p.typeId))]);
  if (isError(resolved)) return resolved;
  const values = sql.join(
    pointers.map((p) => sql`(${p.entryId}::uuid, ${resolved.get(p.typeId) ?? p.typeId}::uuid)`),
    sql`, `,
  );
  const filled = await dbMayFail(
    () =>
      tx.execute(sql`
        UPDATE timeline_entry AS e SET symptom_type_id = v.type_id
        FROM (VALUES ${values}) AS v(id, type_id)
        WHERE e.id = v.id AND e.symptom_type_id IS NULL`),
    "symptomTypeService:backfill",
  );
  return isError(filled) ? filled : (filled.rowCount ?? 0);
};

/**
 * Each of `ids` (catalog rows, all present) to the id its name logs under:
 * itself, or a tombstone's replacement. Reads the rows and their
 * replacements, then lets `resolveSymptom` decide.
 */
const resolvedIds = async (tx: Tx, ids: string[]) => {
  const t = symptomTypeSchema;
  const cols = { id: t.id, groupId: t.groupId, name: t.name, replacedById: t.replacedById };
  const rows = await dbMayFail(
    () => tx.select(cols).from(t).where(inArray(t.id, ids)),
    "symptomTypeService:backfill",
  );
  if (isError(rows)) return rows;
  const targets = [...new Set(rows.flatMap((r) => (r.replacedById ? [r.replacedById] : [])))];
  const replacements = targets.length
    ? await dbMayFail(
        () => tx.select(cols).from(t).where(inArray(t.id, targets)),
        "symptomTypeService:backfill",
      )
    : [];
  if (isError(replacements)) return replacements;
  const resolved = new Map<string, string>();
  for (const row of rows) {
    if (!row.replacedById) continue;
    const to = resolveSymptom(
      row.name,
      [row, ...replacements].filter((r) => r.groupId === row.groupId),
    );
    if (to) resolved.set(row.id, to.id);
  }
  return resolved;
};

/** Rows per batch: groups for the defaults, entries for their names. */
const BATCH = 500;

export type BackfillSummary = {
  /** Groups looked at. */
  groups: number;
  /** Default rows added (none when every group has them). */
  defaults: number;
  /** Rows added for names found on live symptom entries. */
  history: number;
  /** Live symptom entries given their type (their pointer was null). */
  pointers: number;
  /** Live symptom entries whose name can't be read (missing, empty or too long): left out. */
  unreadable: string[];
};

/** Which groups `backfill` reads: every group, or just these. */
export type BackfillScope = { groupIds?: string[] };

/**
 * Fill in the catalog of every group made before it, or since its defaults
 * changed: the missing `DEFAULT_SYMPTOMS`, and one row per distinct key
 * among **live** symptom entries' names (the earliest entry's spelling). A
 * soft-deleted entry adds no name. Run by `pnpm datastore:migrate` after the
 * SQL migrations, and as the seed's last step. Each of those entries whose
 * `symptom_type_id` is null then points at its type, with its wording,
 * `updated_at` and `updated_by` as they were. Idempotent: a rerun changes
 * nothing. A group deleted while it runs is skipped (`onLiveGroups`). Writes as
 * the system, in batches.
 *
 * Only what's missing is written: a group that has every default's key is
 * skipped, and only entries with no pointer are read (every write sets an
 * entry's pointer from its name, so a pointed entry's name has its row). So a
 * rerun reads the groups and the unpointed entries, and writes nothing.
 * `scope.groupIds` limits it to those groups.
 */
export const backfill = async (scope: BackfillScope = {}) => {
  const db = getDb();
  const summary: BackfillSummary = { groups: 0, defaults: 0, history: 0, pointers: 0, unreadable: [] };
  const ids = scope.groupIds?.map((id) => id.toLowerCase());
  if (ids && !ids.length) return summary;

  // Every group's defaults, for the groups missing any.
  const g = careGroupSchema;
  const defaultKeys = DEFAULT_SYMPTOMS.map(symptomKey);
  const keys = sql.join(
    defaultKeys.map((key) => sql`${key}`),
    sql`, `,
  );
  // Whether the group has every default's key. Raw names: Drizzle leaves a
  // one-table select's columns unqualified, so `care_group.id` is spelled out.
  const complete = sql<boolean>`(SELECT count(*) FROM symptom_type t WHERE t.group_id = care_group.id AND t.name_key IN (${keys})) = ${defaultKeys.length}`;
  let afterGroup: string | null = null;
  for (;;) {
    const groups = await dbMayFail(
      () =>
        db
          .select({ id: g.id, complete })
          .from(g)
          .where(and(afterGroup ? gt(g.id, afterGroup) : undefined, ids ? inArray(g.id, ids) : undefined))
          .orderBy(asc(g.id))
          .limit(BATCH),
      "symptomTypeService:backfill",
    );
    if (isError(groups)) return groups;
    if (!groups.length) break;
    const added = await insertLiveRows(
      groups.flatMap((row) =>
        row.complete ? [] : DEFAULT_SYMPTOMS.map((name) => symptomTypeRow(row.id, name)),
      ),
    );
    if (isError(added)) return added;
    summary.groups += groups.length;
    summary.defaults += added;
    afterGroup = groups.at(-1)!.id;
  }

  // Names on live symptom entries with no pointer yet, oldest first, so the first spelling wins.
  const e = timelineEntrySchema;
  type Cursor = { createdAt: string; id: string };
  type EntryName = Cursor & { groupId: string; name: unknown };
  let after: Cursor | null = null;
  for (;;) {
    const cursor: Cursor | null = after;
    const entries: EntryName[] | AppError = await dbMayFail(
      (): Promise<EntryName[]> =>
        db
          .select({
            id: e.id,
            groupId: e.groupId,
            createdAt: e.createdAt,
            name: sql<unknown>`${e.details}->'name'`,
          })
          .from(e)
          .where(
            and(
              eq(e.kind, "symptom"),
              isNull(e.deletedAt),
              isNull(e.symptomTypeId),
              ids ? inArray(e.groupId, ids) : undefined,
              cursor
                ? or(
                    gt(e.createdAt, cursor.createdAt),
                    and(eq(e.createdAt, cursor.createdAt), gt(e.id, cursor.id)),
                  )
                : undefined,
            ),
          )
          .orderBy(asc(e.createdAt), asc(e.id))
          .limit(BATCH),
      "symptomTypeService:backfill",
    );
    if (isError(entries)) return entries;
    if (!entries.length) break;

    const rows = new Map<string, ReturnType<typeof symptomTypeRow>>();
    const pointers: Pointer[] = [];
    for (const entry of entries) {
      const name = typeof entry.name === "string" ? symptomName(entry.name) : "";
      if (!name || name.length > SYMPTOM_NAME_MAX) {
        summary.unreadable.push(entry.id);
        continue;
      }
      const row = symptomTypeRow(entry.groupId, name);
      if (!rows.has(row.id)) rows.set(row.id, row);
      pointers.push({ entryId: entry.id, groupId: entry.groupId, typeId: row.id });
    }
    const added = await insertLiveRows([...rows.values()]);
    if (isError(added)) return added;
    summary.history += added;
    const pointed = await fillPointers(pointers);
    if (isError(pointed)) return pointed;
    summary.pointers += pointed;
    after = { createdAt: entries.at(-1)!.createdAt, id: entries.at(-1)!.id };
  }

  return summary;
};
