import type { AppointmentSeriesRole, AppointmentSeriesRoleInsert, Tx } from "../../db";
import type { HeldMember } from "../careGroupMember/types";

import { and, asc, eq, exists, inArray, isNotNull, sql } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { SPLIT_COPY_WINDOW_MS } from "../../domain/sync/writeLimit";
import { appointmentSeriesRoleSchema, appointmentSeriesSchema, careGroupMemberSchema } from "../../db/schema";
import { isError, newError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "appointmentSeriesRoleSchema";

export const dbToModel = (row: AppointmentSeriesRole) => row;

// A series' roles on every visit are written and removed, never changed.
// Write through seriesRoleService, which checks the series, the role and the
// member.
const base = baseModel.getFunctions({ schemaName, dbToModel });
export const { get, getById, list, remove } = base;

type CreateArgs = Parameters<typeof base.create>[0];

/**
 * Write a need (`userId` null) or a standing claim: a member only as a
 * `HeldMember` (their membership held in `tx`).
 */
export const create = (
  args: Omit<CreateArgs, "data"> & {
    data: Omit<CreateArgs["data"], "userId"> & { userId: HeldMember | null };
  },
) => base.create(args);

/**
 * Lock a series `FOR NO KEY UPDATE` for the rest of `tx`, so one write to its
 * roles at a time decides (two takes, a take and an unmark). Whether the
 * series is live. No permission scope: the caller has checked the actor sees
 * it.
 */
export const lockSeriesForTake = async (seriesId: string, tx: Tx) => {
  const t = appointmentSeriesSchema;
  const rows = await dbMayFail(
    () => tx.select({ deletedAt: t.deletedAt }).from(t).where(eq(t.id, seriesId)).for("no key update"),
    "appointmentSeriesRoleModel:lockSeries",
  );
  if (isError(rows)) return rows;
  return rows[0]?.deletedAt === null;
};

/** How long after making a series its creator may still copy claims onto it in a later write. */
export const SPLIT_COPY_WINDOW = `${SPLIT_COPY_WINDOW_MS / 1000} seconds`;

/**
 * Whether series `seriesId` was created, and whether it was deleted, in `tx`:
 * its `created_at` (or `deleted_at`) is the transaction's `now()`, as the
 * column stores it (to the millisecond). `createdBy`: whether `actorId` made it
 * within `SPLIT_COPY_WINDOW` (a write over the limit commits op by op);
 * `lateBy`: whether `actorId` made it, but before that window. Null when
 * there's no such series. No permission scope: the caller has checked
 * the actor sees it.
 */
export const seriesWrittenInTx = async (seriesId: string, actorId: string | null, tx: Tx) => {
  const t = appointmentSeriesSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .select({
          created: sql<boolean>`${t.createdAt} = now()::timestamptz(3)`,
          deleted: sql<boolean>`coalesce(${t.deletedAt} = now()::timestamptz(3), false)`,
          createdBy: sql<boolean>`coalesce(${t.createdBy} = ${actorId}::uuid AND ${t.createdAt} > now() - ${SPLIT_COPY_WINDOW}::interval, false)`,
          lateBy: sql<boolean>`coalesce(${t.createdBy} = ${actorId}::uuid AND ${t.createdAt} <= now() - ${SPLIT_COPY_WINDOW}::interval, false)`,
        })
        .from(t)
        .where(eq(t.id, seriesId)),
    "appointmentSeriesRoleModel:writtenInTx",
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/**
 * Lock series `FOR SHARE` for the rest of `tx` (in id order), so a new visit's
 * fill reads their roles only once no need, take or unmark is deciding, and
 * none starts before it commits (`lockSeriesForTake` waits). Fills share it.
 */
export const shareSeries = async (seriesIds: readonly string[], tx: Tx) => {
  const t = appointmentSeriesSchema;
  if (!seriesIds.length) return null;
  const rows = await dbMayFail(
    () =>
      tx
        .select({ id: t.id })
        .from(t)
        .where(inArray(t.id, [...seriesIds]))
        .orderBy(asc(t.id))
        .for("share"),
    "appointmentSeriesRoleModel:shareSeries",
  );
  return isError(rows) ? rows : null;
};

/**
 * Write the actor's own standing claim. No permission scope: the caller has
 * held their membership (`HeldMember`) and checked, under
 * `lockSeriesForTake`, that the series needs the role and nobody holds it.
 */
export const holderRow = async (
  data: Required<Pick<AppointmentSeriesRoleInsert, "id" | "groupId" | "seriesId" | "role">>,
  actorId: HeldMember,
  tx: Tx,
) => {
  const rows = await dbMayFail(
    () =>
      tx
        .insert(appointmentSeriesRoleSchema)
        .values({ ...data, userId: actorId, createdBy: actorId, updatedBy: actorId })
        .returning(),
    "appointmentSeriesRoleModel:holderRow",
  );
  if (isError(rows)) return rows;
  return rows[0] ? dbToModel(rows[0]) : newError({ code: "appointmentSeriesRoleModel:holderRow" });
};

/**
 * Remove the actor's own standing claim: only a row that names them, in a
 * group they're still in. The whole rule is in the SQL; no ids when there was
 * nothing of theirs to remove.
 */
export const removeOwnHolder = async (id: string, actorId: string, tx: Tx) => {
  const t = appointmentSeriesRoleSchema;
  const m = careGroupMemberSchema;
  const membership = tx
    .select({ one: sql`1` })
    .from(m)
    .where(and(eq(m.groupId, t.groupId), eq(m.userId, actorId)));
  const rows = await dbMayFail(
    () =>
      tx
        .delete(t)
        .where(and(eq(t.id, id), isNotNull(t.userId), eq(t.userId, actorId), exists(membership)))
        .returning({ id: t.id }),
    "appointmentSeriesRoleModel:removeOwn",
  );
  return isError(rows) ? rows : { ids: rows.map((r) => r.id) };
};
