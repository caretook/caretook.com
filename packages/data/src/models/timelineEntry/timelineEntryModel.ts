import type { TimelineEntry, Tx } from "../../db";
import type { QuerySelectArgs } from "../base/queryHelpers";
import type { IncludeDeleted } from "../base/softDeleteModel";

import { and, desc, eq, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, SYSTEM_USER } from "../../constants";
import { dbMayFail, txOrDb } from "../../db";
import { timelineEntrySchema } from "../../db/schema";
import { isError, newError } from "../../errors";
import { isSystemUser, rejectError } from "../../permissions";
import * as baseModel from "../base";
import { generateQueryWhere } from "../base/queryHelpers";
import { softDeleteFunctions } from "../base/softDeleteModel";

export type { IncludeDeleted } from "../base/softDeleteModel";

export const schemaName = "timelineEntrySchema";
type K = typeof schemaName;

export const dbToModel = (row: TimelineEntry) => row;

// Soft-deleted entries are hidden unless a read asks for them, and can't be
// edited; `remove` sets `deletedAt`, checked against the table's **delete**
// permission (not update, where `deletedAt` is system-only), so the deletion
// syncs to other devices. `list` returns every matching row, unpaged unless
// asked, in no set order (a series' visits by id or day: B-755). Writes go
// through timelineEntryService, which validates content.
const { live, get, getById, list, create, update, remove } = softDeleteFunctions({ schemaName, dbToModel });
export { get, getById, list, create, update, remove };

/** The hard delete behind `purge`. */
const { remove: hardRemove } = baseModel.getFunctions({ schemaName, dbToModel });

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export type TimelineCursor = { occurredAt: string; id: string };

// Postgres timestamptz text ("2026-11-17 10:00:00.123+00") or ISO 8601.
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/;
const cursorZSchema = z.tuple([z.string().regex(TIMESTAMP_RE), z.uuid()]);

/** An opaque page cursor: the last row's (occurredAt, id). */
export const encodeCursor = ({ occurredAt, id }: TimelineCursor) =>
  Buffer.from(JSON.stringify([occurredAt, id])).toString("base64url");

export const decodeCursor = (cursor: string) => {
  try {
    const parsed = cursorZSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    if (parsed.success) return { occurredAt: parsed.data[0], id: parsed.data[1] };
  } catch {
    // Falls through to the error below.
  }
  return newError({ code: "timelineEntryModel:badCursor" });
};

export type ListPageArgs = Omit<QuerySelectArgs<K>, "orderBy" | "paginate" | "with"> &
  IncludeDeleted & {
    /** From the previous page's `nextCursor`. */
    cursor?: string | null;
    limit?: number;
  };

/**
 * Newest first, keyset-paginated on (occurredAt, id). Offset paging would
 * skip or repeat rows when an offline device uploads older entries between
 * page loads; a keyset cursor doesn't.
 */
export const listPage = async (args: ListPageArgs) => {
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? DEFAULT_PAGE_SIZE) || 1, 1), MAX_PAGE_SIZE);

  const cursor = args.cursor ? decodeCursor(args.cursor) : null;
  if (isError(cursor)) return cursor;

  const where = generateQueryWhere(schemaName, "list", { ...args, filter: live(args.filter, args) });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const after = cursor
    ? sql`(${t.occurredAt}, ${t.id}) < (${cursor.occurredAt}::timestamptz, ${cursor.id}::uuid)`
    : undefined;

  const rows = await dbMayFail(
    () =>
      txOrDb(args.tx)
        .select()
        .from(t)
        .where(and(where, after))
        .orderBy(desc(t.occurredAt), desc(t.id))
        .limit(limit + 1),
    "timelineEntryModel:list",
  );
  if (isError(rows)) return rows;

  const page = rows.slice(0, limit).map(dbToModel);
  const last = page.at(-1);
  return {
    data: page,
    nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
  };
};

export type LatestReadingRow = { entryId: string; occurredAt: string; reading: { type: string } };

/**
 * The newest reading of each vital type across the filtered entries (one
 * row per type, newest entry wins), scoped like `listPage`. Readings live in
 * `details.readings`, so this unnests them in SQL rather than scanning pages.
 */
export const latestReadings = async (args: Omit<QuerySelectArgs<K>, "orderBy" | "paginate" | "with">) => {
  const where = generateQueryWhere(schemaName, "list", {
    ...args,
    filter: live({ ...args.filter, kind: { type: "eq", value: "vital" } }),
  });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const res = await dbMayFail(
    () =>
      txOrDb(args.tx).execute<LatestReadingRow>(sql`
        SELECT DISTINCT ON (r.value->>'type')
          ${t.id} AS "entryId", ${t.occurredAt}::text AS "occurredAt", r.value AS "reading"
        FROM ${t} CROSS JOIN LATERAL jsonb_array_elements(${t.details}->'readings') AS r(value)
        WHERE ${where ?? sql`true`}
        ORDER BY r.value->>'type', ${t.occurredAt} DESC, ${t.id} DESC`),
    "timelineEntryModel:latestReadings",
  );
  if (isError(res)) return res;
  return res.rows;
};

/**
 * Each medication's live doses before `before`, from the latest one with no
 * other dose of it less than `gapMinutes` before (a sure answer of its
 * from-given chain, `intervalAnswerGapMinutes`) on, oldest first, scoped like
 * `listPage`: what a from-given interval goes on from.
 */
export const answerRuns = async (
  args: Omit<QuerySelectArgs<K>, "orderBy" | "paginate" | "with"> & {
    medications: readonly { medicationId: string; gapMinutes: number }[];
    /** ISO 8601, exclusive. */
    before: string;
  },
) => {
  if (!args.medications.length) return [];
  const where = generateQueryWhere(schemaName, "list", {
    ...args,
    filter: live({ ...args.filter, kind: { type: "eq", value: "dose" } }),
  });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const medicationId = sql<string>`${t.details}->>'medicationId'`;
  const gaps = sql.join(
    args.medications.map((m) => sql`(${m.medicationId}::text, ${m.gapMinutes}::int)`),
    sql`, `,
  );
  const starts = await dbMayFail(
    () =>
      txOrDb(args.tx).execute<{ medicationId: string; runFrom: string }>(sql`
        SELECT d.medication_id AS "medicationId", max(d.occurred_at)::text AS "runFrom"
        FROM (
          SELECT ${medicationId} AS medication_id, ${t.occurredAt} AS occurred_at, g.gap,
            lag(${t.occurredAt}) OVER (PARTITION BY ${medicationId} ORDER BY ${t.occurredAt}, ${t.id}) AS prev_at
          FROM ${t} JOIN (VALUES ${gaps}) AS g(medication_id, gap) ON g.medication_id = ${medicationId}
          WHERE ${where ?? sql`true`} AND ${t.occurredAt} < ${args.before}::timestamptz
        ) d
        WHERE d.prev_at IS NULL OR d.prev_at <= d.occurred_at - make_interval(mins => d.gap)
        GROUP BY d.medication_id`),
    "timelineEntryModel:answerRuns",
  );
  if (isError(starts)) return starts;
  if (!starts.rows.length) return [];
  const rows = await dbMayFail(
    () =>
      txOrDb(args.tx)
        .select()
        .from(t)
        .where(
          and(
            where,
            sql`${t.occurredAt} < ${args.before}::timestamptz`,
            or(
              ...starts.rows.map(
                (s) =>
                  sql`(${medicationId} = ${s.medicationId} AND ${t.occurredAt} >= ${s.runFrom}::timestamptz)`,
              ),
            ),
          ),
        )
        .orderBy(t.occurredAt, t.id),
    "timelineEntryModel:answerRuns",
  );
  if (isError(rows)) return rows;
  return rows.map(dbToModel);
};

/**
 * Whether the actor may `permission` (update or delete) the live entry
 * `id`: the permission's scope, in SQL (an Easy helper only on the entries
 * they created: `groupOwn`). False for a missing or deleted entry.
 */
export const mayChange = async (
  id: string,
  permission: "update" | "delete",
  args: Omit<QuerySelectArgs<K>, "filter" | "orderBy" | "paginate" | "with">,
) => {
  const where = generateQueryWhere(schemaName, permission, {
    ...args,
    filter: live({ id: { type: "eq", value: id } }),
  });
  if (isError(where)) return false;

  const t = timelineEntrySchema;
  const rows = await dbMayFail(
    () => txOrDb(args.tx).select({ id: t.id }).from(t).where(where).limit(1),
    "timelineEntryModel:mayChange",
  );
  if (isError(rows)) return rows;
  return rows.length > 0;
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** Many entries in one INSERT (a series' visits: B-755). */
export const createMany = baseModel.createMany({ schemaName, dbToModel });

/**
 * Bring a soft-deleted entry back as the actor's own, with `content`: a dose
 * another member deleted whose shared id this member then uploaded. Checked
 * against the table's **create** permission, since it adds the actor's entry
 * (update can't touch `deletedAt`, and an Easy helper can't update another
 * member's row). Nothing happens to a live row. `via` is cleared: it says who
 * created a row.
 */
export const restore = async (
  id: string,
  content: Partial<
    Pick<
      TimelineEntry,
      | "title"
      | "body"
      | "occurredAt"
      | "timeZone"
      | "details"
      | "allDay"
      | "endsAt"
      | "place"
      | "cancelledAt"
      | "cancelledBy"
      | "cancelReason"
      | "rescheduledTo"
      | "seriesId"
      | "seriesDay"
      | "seriesDetached"
    >
  >,
  args: Pick<QuerySelectArgs<K>, "authUser" | "tx">,
) => {
  const where = generateQueryWhere(schemaName, "create", {
    ...args,
    filter: { id: { type: "eq", value: id } },
  });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const actor = args.authUser?.id ?? SYSTEM_USER.id;
  const res = await dbMayFail(
    () =>
      txOrDb(args.tx)
        .update(t)
        .set({ ...content, deletedAt: null, via: null, createdBy: actor, updatedBy: actor })
        .where(and(where, isNotNull(t.deletedAt)))
        .returning({ id: t.id }),
    "timelineEntryModel:restore",
  );
  if (isError(res)) return res;
  return res.length ? getById(id, args) : null;
};

/**
 * Bring back an entry the actor deleted, as it was (an Undo): same id,
 * author and creation time, with `content` (a delete scrubbed the words).
 * Only while it is still deleted, the actor's own delete (`updatedBy`), and
 * within the table's **delete** permission (an Easy helper's own entries),
 * in SQL. Null when nothing came back.
 */
export const restoreOwnDelete = async (
  id: string,
  content: Partial<Pick<TimelineEntry, "title" | "body" | "details">>,
  args: Pick<QuerySelectArgs<K>, "authUser" | "tx">,
) => {
  const where = generateQueryWhere(schemaName, "delete", {
    ...args,
    filter: { id: { type: "eq", value: id } },
  });
  if (isError(where)) return where;

  const t = timelineEntrySchema;
  const actor = args.authUser?.id ?? SYSTEM_USER.id;
  const res = await dbMayFail(
    () =>
      txOrDb(args.tx)
        .update(t)
        .set({ ...content, deletedAt: null, updatedBy: actor })
        .where(and(where, isNotNull(t.deletedAt), eq(t.updatedBy, actor)))
        .returning({ id: t.id }),
    "timelineEntryModel:restore",
  );
  if (isError(res)) return res;
  return res.length ? getById(id, args) : null;
};

/**
 * Hold this entry's id until the transaction ends, whether or not a row has it
 * yet, so two first writes of one shared dose id take turns (B-616).
 */
export const lockId = (id: string, tx: Tx) =>
  dbMayFail(
    () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`timeline_entry:${id}`}, 0))`),
    "timelineEntryModel:lock",
  );

/**
 * `lockId` for many ids in one statement, taken in sorted order (as every
 * caller locking several takes them), so a Given all's slots cost one round
 * trip instead of one each (B-1051).
 */
export const lockIds = (ids: readonly string[], tx: Tx) => {
  const keys = [...new Set(ids)].sort().map((id) => `timeline_entry:${id}`);
  return dbMayFail(
    () =>
      tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(k.key, 0))
              FROM json_array_elements_text(${JSON.stringify(keys)}::json) WITH ORDINALITY AS k(key, n)
             ORDER BY k.n`,
      ),
    "timelineEntryModel:lock",
  );
};

/**
 * Hold one dose slot (`medicationId:day:slot`, whatever the answer) until the
 * transaction ends, so a sheet's given and another's refused for it take
 * turns: a dose's id includes its answer, so `lockId` alone lets both in (B-984).
 */
export const lockDoseSlot = (slotKey: string, tx: Tx) =>
  dbMayFail(
    () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`dose_slot:${slotKey}`}, 0))`),
    "timelineEntryModel:lock",
  );

/** Hard delete, for retention jobs and data-deletion requests. System only. */
export const purge = (args: QuerySelectArgs<K>) =>
  isSystemUser(args.authUser) ? hardRemove(args) : Promise.resolve(rejectError(args.authUser));
