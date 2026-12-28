import type { SQL } from "drizzle-orm";
import type { RecipientDocument, RecipientDocumentInsert, Tx } from "../../db";
import type { FileAudience, StoredDocumentKind } from "../../domain/documents/documentRules";
import type { AuthUser } from "../../permissions";
import type { QuerySelectArgs } from "../base/queryHelpers";

import { and, eq, gt, inArray, isNotNull, isNull, or, sql, sum } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import { SYSTEM_USER } from "../../constants";
import { GROUP_ROLE_NAMES } from "../../constants/roles";
import { dbMayFail, txOrDb } from "../../db";
import { careGroupMemberSchema, recipientDocumentSchema } from "../../db/schema";
import {
  FILE_AUDIENCES,
  STORED_DOCUMENT_KINDS,
  audienceIncludes,
  documentVisibleTo,
  PENDING_HOLD_MINUTES,
} from "../../domain/documents/documentRules";
import { isError, newError } from "../../errors";
import { isSystemUser } from "../../permissions";
import { softDeleteFunctions } from "../base/softDeleteModel";

export type { IncludeDeleted } from "../base/softDeleteModel";

export const schemaName = "recipientDocumentSchema";
type K = typeof schemaName;

export const dbToModel = (row: RecipientDocument) => row;

/** Newest first, as the profile lists them. */
export const NEWEST_FIRST = [
  { field: "createdAt", direction: "desc" },
  { field: "id", direction: "asc" },
] as const satisfies QuerySelectArgs<K>["orderBy"];

const t = recipientDocumentSchema;
const member = alias(careGroupMemberSchema, "document_member");
const qb = new QueryBuilder();

/**
 * The roles that see each set of kinds (`documentVisibleTo`) at each set of
 * audiences (`audienceIncludes`), one entry per pair of sets. A file is
 * visible when both let the role in (`fileVisibleTo`).
 */
const VISIBLE_SETS = (() => {
  const sets = new Map<string, { kinds: StoredDocumentKind[]; audiences: FileAudience[]; roles: string[] }>();
  for (const role of GROUP_ROLE_NAMES) {
    const kinds = STORED_DOCUMENT_KINDS.filter((kind) => documentVisibleTo(kind, role));
    const audiences = FILE_AUDIENCES.filter((audience) => audienceIncludes(audience, role));
    if (!kinds.length || !audiences.length) continue;
    const key = `${kinds.join(",")}|${audiences.join(",")}`;
    const set = sets.get(key) ?? { kinds, audiences, roles: [] };
    set.roles.push(role);
    sets.set(key, set);
  }
  return [...sets.values()];
})();

/**
 * Reads see only the files the actor's role in the row's group sees: a
 * document's kind and audience and the actor's membership, all in SQL. The
 * system sees every file; anyone else outside the group, none (the scope
 * refuses them).
 */
export const readWhere = (authUser: AuthUser | null): SQL | undefined => {
  if (!authUser || isSystemUser(authUser)) return undefined;
  const groupsWith = (roles: string[]) =>
    qb
      .select({ groupId: member.groupId })
      .from(member)
      .where(and(eq(member.userId, authUser.id), inArray(member.role, roles as never[])));
  return (
    or(
      ...VISIBLE_SETS.map(({ kinds, audiences, roles }) =>
        and(inArray(t.kind, kinds), inArray(t.audience, audiences), inArray(t.groupId, groupsWith(roles))),
      ),
    ) ?? sql`false`
  );
};

// Removed documents are hidden unless a read asks for them; `remove` sets
// `deletedAt` and keeps the stored bytes (Undo needs them). Writes go through
// documentService, which checks the file and the limits.
export const { get, getById, list, create, update, remove, restoreOwnDelete, lockForRestore } =
  softDeleteFunctions({
    schemaName,
    dbToModel,
    defaultOrder: NEWEST_FIRST,
    readWhere,
  });

/** Begun within the hold: a pending row still counts against the limits. */
const withinHold = () => gt(t.createdAt, sql`now() - make_interval(mins => ${PENDING_HOLD_MINUTES})`);

/** The live documents' bytes (file and preview): not removed, and ready or begun within the hold. */
const liveBytes = async (where: SQL, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ bytes: sum(sql`${t.fileBytes} + coalesce(${t.previewBytes}, 0)`) })
        .from(t)
        .where(and(where, isNull(t.deletedAt), or(eq(t.state, "ready"), withinHold()))),
    "baseModel:list",
    { schemaName },
  );
  if (isError(res)) return res;
  return Number(res[0]?.bytes ?? 0);
};

/** The group's live bytes. Internal: no permission scope (the service checks the actor). */
export const groupBytes = (groupId: string, tx?: Tx) => liveBytes(eq(t.groupId, groupId), tx);

/** The live bytes `userId` added, across their groups. Internal: no permission scope. */
export const personBytes = (userId: string, tx?: Tx) => liveBytes(eq(t.createdBy, userId), tx);

/**
 * Hold the group's and the person's limits until `tx` ends, so two adds at
 * once can't both take the last free bytes. Group first, then person.
 */
export const lockLimits = async (groupId: string, userId: string, tx: Tx) => {
  for (const key of [`recipient_document:group:${groupId}`, `recipient_document:person:${userId}`]) {
    const res = await dbMayFail(
      () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`),
      "baseModel:update",
      { schemaName },
    );
    if (isError(res)) return res;
  }
  return null;
};

/** Whether any document, removed or not, has `id`. Internal: no permission scope. */
export const exists = async (id: string, tx?: Tx) => {
  const res = await dbMayFail(
    () => txOrDb(tx).select({ id: t.id }).from(t).where(eq(t.id, id)).limit(1),
    "baseModel:get",
    { schemaName },
  );
  return isError(res) ? res : res.length > 0;
};

const ownPendingWhere = (id: string, userId: string) =>
  and(eq(t.id, id), eq(t.state, "pending"), isNull(t.deletedAt), eq(t.createdBy, userId));

/**
 * The document `id` when it is still `pending`, not removed, added by
 * `userId`, else null (a retried begin reuses only such a row); `held`, whether
 * it was begun within the hold, so still counts against the limits. Internal: no permission scope (the service checks the actor).
 */
export const ownPending = async (id: string, userId: string, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ row: t, held: sql<boolean>`${withinHold()}` })
        .from(t)
        .where(ownPendingWhere(id, userId))
        .limit(1),
    "baseModel:get",
    { schemaName },
  );
  return isError(res) ? res : (res[0] ?? null);
};

/**
 * Hold `userId`'s own pending document `id` anew: begun now, its storage keys
 * as they were. Null when it is no longer theirs to upload (ready, removed or
 * purged since it was read). Internal: no permission scope (the service checks
 * the actor and the limits).
 */
export const renewPending = async (id: string, userId: string, tx: Tx) => {
  const res = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ createdAt: sql`now()`, updatedAt: sql`now()` })
        .where(ownPendingWhere(id, userId))
        .returning(),
    "baseModel:update",
    { schemaName },
  );
  return isError(res) ? res : (res[0] ?? null);
};

/**
 * Delete a pending document's row outright (its upload failed), returning its
 * storage keys, or null when no pending row was there to delete (another
 * confirm or the purge got to it first). Internal: no permission scope.
 */
export const discardPending = async (id: string, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .delete(t)
        .where(and(eq(t.id, id), eq(t.state, "pending")))
        .returning({ fileKey: t.fileKey, previewKey: t.previewKey }),
    "baseModel:remove",
    { schemaName },
  );
  return isError(res) ? res : (res[0] ?? null);
};

/**
 * Mark a pending document ready (both objects stored), keeping who last
 * changed it: true, or false when no pending row was there to change.
 * Internal: no permission scope (the service checks the adder).
 */
export const markReady = async (id: string, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .update(t)
        .set({ state: "ready", updatedAt: sql`now()` })
        .where(and(eq(t.id, id), eq(t.state, "pending")))
        .returning({ id: t.id }),
    "baseModel:update",
    { schemaName },
  );
  return isError(res) ? res : res.length > 0;
};

// Writes on a member's behalf: run as the system, with `createdBy` and
// `updatedBy` set to that member, so the adder's confirm, their byte count and
// the remover's Undo hold for a member the table's permissions refuse (an Easy
// helper on an entry they may change). Internal: no permission scope; only
// documentService calls them, after its own check.

/** Add a document as `actorId`. */
export const createFor = async (actorId: string, values: RecipientDocumentInsert, tx: Tx) => {
  const res = await dbMayFail(
    () =>
      tx
        .insert(t)
        .values({ ...values, createdBy: actorId, updatedBy: actorId })
        .returning(),
    "baseModel:create",
    { schemaName },
  );
  if (isError(res)) return res;
  return res[0] ? dbToModel(res[0]) : newError({ code: "baseModel:create" });
};

/**
 * Soft delete a live document as `actorId`: the factory's remove, run as the
 * system, then `updatedBy` set to the actor (Undo is the remover's own).
 */
export const removeFor = async (actorId: string, id: string, tx: Tx) => {
  const removed = await remove({ authUser: SYSTEM_USER, tx, filter: { id: { type: "eq", value: id } } });
  if (isError(removed)) return removed.code === "baseModel:remove:nothingRemoved" ? null : removed;
  const res = await dbMayFail(
    () => tx.update(t).set({ updatedBy: actorId }).where(eq(t.id, id)),
    "baseModel:update",
    { schemaName },
  );
  return isError(res) ? res : removed;
};

/**
 * Rename a live document, set or clear its disturbing mark or change its audience as `actorId`
 * (`updatedBy` set to them); null when no live document has `id`.
 */
export const updateFor = async (
  actorId: string,
  id: string,
  values: Partial<Pick<RecipientDocument, "name" | "disturbingReason" | "audience">>,
  tx: Tx,
) => {
  const res = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ ...values, updatedBy: actorId, updatedAt: sql`now()` })
        .where(and(eq(t.id, id), isNull(t.deletedAt)))
        .returning(),
    "baseModel:update",
    { schemaName },
  );
  if (isError(res)) return res;
  return res[0] ? dbToModel(res[0]) : null;
};

/**
 * Bring back a removed document, as it was, as `actorId`: only while the
 * removal is still `removedBy`'s (the one the caller read); null when nothing
 * came back.
 */
export const restoreFor = async (
  actorId: string,
  id: string,
  { removedBy }: { removedBy: string },
  tx: Tx,
) => {
  const res = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ deletedAt: null, updatedBy: actorId })
        .where(and(eq(t.id, id), isNotNull(t.deletedAt), eq(t.updatedBy, removedBy)))
        .returning(),
    "baseModel:update",
    { schemaName },
  );
  if (isError(res)) return res;
  return res[0] ? dbToModel(res[0]) : null;
};
