import type { SQL } from "drizzle-orm";
import type { RecipientDocument, Tx } from "../../db";
import type { DocumentKind } from "../../domain/documents/documentRules";
import type { AuthUser } from "../../permissions";
import type { QuerySelectArgs } from "../base/queryHelpers";

import { and, eq, gt, inArray, isNull, or, sql, sum } from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import { GROUP_ROLE_NAMES } from "../../constants/roles";
import { dbMayFail, txOrDb } from "../../db";
import { careGroupMemberSchema, recipientDocumentSchema } from "../../db/schema";
import { DOCUMENT_KINDS, documentVisibleTo } from "../../domain/documents/documentRules";
import { isError } from "../../errors";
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

/** The roles that see each set of kinds (`documentVisibleTo`), one entry per set. */
const KIND_SETS = (() => {
  const sets = new Map<string, { kinds: DocumentKind[]; roles: string[] }>();
  for (const role of GROUP_ROLE_NAMES) {
    const kinds = DOCUMENT_KINDS.filter((kind) => documentVisibleTo(kind, role));
    if (!kinds.length) continue;
    const key = kinds.join(",");
    const set = sets.get(key) ?? { kinds, roles: [] };
    set.roles.push(role);
    sets.set(key, set);
  }
  return [...sets.values()];
})();

/**
 * Reads see only the kinds the actor's role in the row's group sees: a
 * document's kind and the actor's membership, both in SQL. The system sees
 * every kind; anyone else outside the group, none (the scope refuses them).
 */
const readWhere = (authUser: AuthUser | null): SQL | undefined => {
  if (!authUser || isSystemUser(authUser)) return undefined;
  const groupsWith = (roles: string[]) =>
    qb
      .select({ groupId: member.groupId })
      .from(member)
      .where(and(eq(member.userId, authUser.id), inArray(member.role, roles as never[])));
  return (
    or(
      ...KIND_SETS.map(({ kinds, roles }) =>
        and(inArray(t.kind, kinds), inArray(t.groupId, groupsWith(roles))),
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

/** How long a `pending` document holds its bytes against the limits. */
export const PENDING_HOLD_MINUTES = 60;

/** The live documents' bytes (file and preview): not removed, and ready or begun within the hold. */
const liveBytes = async (where: SQL, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ bytes: sum(sql`${t.fileBytes} + coalesce(${t.previewBytes}, 0)`) })
        .from(t)
        .where(
          and(
            where,
            isNull(t.deletedAt),
            or(
              eq(t.state, "ready"),
              gt(t.createdAt, sql`now() - make_interval(mins => ${PENDING_HOLD_MINUTES})`),
            ),
          ),
        ),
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

/**
 * The document `id` when it is still `pending`, not removed, added by
 * `userId` and begun within the hold, else null (a retried begin reuses only
 * such a row). Internal: no permission scope (the service checks the actor).
 */
export const ownPending = async (id: string, userId: string, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .select()
        .from(t)
        .where(
          and(
            eq(t.id, id),
            eq(t.state, "pending"),
            isNull(t.deletedAt),
            eq(t.createdBy, userId),
            gt(t.createdAt, sql`now() - make_interval(mins => ${PENDING_HOLD_MINUTES})`),
          ),
        )
        .limit(1),
    "baseModel:get",
    { schemaName },
  );
  return isError(res) ? res : (res[0] ?? null);
};

/** Delete a pending document's row outright (its upload failed). Internal: no permission scope. */
export const discardPending = async (id: string, tx?: Tx) => {
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .delete(t)
        .where(and(eq(t.id, id), eq(t.state, "pending"))),
    "baseModel:remove",
    { schemaName },
  );
  return isError(res) ? res : null;
};

/**
 * Mark a pending document ready (both objects stored), keeping who last
 * changed it. Internal: no permission scope (the service checks the adder).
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
  return isError(res) ? res : null;
};
