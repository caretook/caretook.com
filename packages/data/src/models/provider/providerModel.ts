import type { Provider, Tx } from "../../db";
import type { QuerySelectArgs } from "../base/queryHelpers";

import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { providerSchema } from "../../db/schema";
import { isError } from "../../errors";
import { softDeleteFunctions } from "../base/softDeleteModel";

export type { IncludeDeleted } from "../base/softDeleteModel";

export const schemaName = "providerSchema";
type K = typeof schemaName;

export const dbToModel = (row: Provider) => row;

/** The display order: primary first, then current, then past, each by name. */
export const DISPLAY_ORDER = [
  { field: "isPrimary", direction: "desc" },
  { field: "status", direction: "asc" },
  { field: "name", direction: "asc" },
  { field: "id", direction: "asc" },
] as const satisfies QuerySelectArgs<K>["orderBy"];

// Soft-deleted providers are hidden unless a read asks for them, and can't be
// edited; `remove` sets `deletedAt`, so linked entries can still show the
// provider's name. Writes go through providerService, which validates content.
export const { get, getById, list, create, update, remove, restoreOwnDelete, lockForRestore } =
  softDeleteFunctions({
    schemaName,
    dbToModel,
    defaultOrder: DISPLAY_ORDER,
  });

/**
 * Lock a live provider's row for the rest of `tx` and return it, or null if
 * it's gone or deleted. Internal: no permission scope, so callers check
 * visibility (or the group) themselves.
 *
 * - `update` (deleting a practice) waits for, and blocks, `share`.
 * - `share` (a provider naming it as their practice, or a saved person being
 *   given a todo or a role) blocks the delete, and
 *   after waiting for one, rereads the row and sees it deleted.
 */
export const lockLive = async (id: string, tx: Tx, strength: "update" | "share") => {
  const t = providerSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .select()
        .from(t)
        .where(and(eq(t.id, id), isNull(t.deletedAt)))
        .for(strength),
    "providerModel:lock",
  );
  if (isError(rows)) return rows;
  return rows[0] ?? null;
};

/**
 * The live contacts that name `userId`'s account, in the order they were saved, of every group or only
 * `groupId`. Unscoped. They are the member's only where the account is a member: callers know which groups.
 */
export const listNaming = (userId: string, tx: Tx, groupId?: string) => {
  const t = providerSchema;
  return dbMayFail(
    () =>
      tx
        .select()
        .from(t)
        .where(
          and(eq(t.memberUserId, userId), isNull(t.deletedAt), groupId ? eq(t.groupId, groupId) : undefined),
        )
        .orderBy(asc(t.createdAt), asc(t.id)),
    "providerModel:listNaming",
  );
};

/**
 * Lock, for the rest of `tx`, the live contacts saving the group's emergency list may change: everyone on it, `ids`,
 * and those that name an account. In id order. Unscoped: the caller has checked the actor and holds the memberships.
 */
export const lockForEmergency = (groupId: string, ids: readonly string[], tx: Tx) => {
  const t = providerSchema;
  return dbMayFail(
    () =>
      tx
        .select()
        .from(t)
        .where(
          and(
            eq(t.groupId, groupId),
            isNull(t.deletedAt),
            or(isNotNull(t.emergencyRank), isNotNull(t.memberUserId), inArray(t.id, [...ids])),
          ),
        )
        .orderBy(asc(t.id))
        .for("update"),
    "providerModel:lock",
  );
};

/**
 * Bring a deleted contact back with `content`, whoever deleted it. Internal:
 * no permission scope, so the caller has checked the actor and locked the row.
 */
export const bringBack = (id: string, content: Partial<Provider>, actorId: string, tx: Tx) => {
  const t = providerSchema;
  return dbMayFail(
    () =>
      tx
        .update(t)
        .set({ ...content, deletedAt: null, updatedBy: actorId })
        .where(and(eq(t.id, id), isNotNull(t.deletedAt)))
        .returning(),
    "providerModel:bringBack",
  );
};

/** Lock a group's live providers `ids` for the rest of `tx` and return them, as `lockLive`'s `update` does one, in id order. */
export const lockLiveMany = async (groupId: string, ids: readonly string[], tx: Tx) => {
  const t = providerSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .select()
        .from(t)
        .where(and(eq(t.groupId, groupId), inArray(t.id, [...ids]), isNull(t.deletedAt)))
        .orderBy(asc(t.id))
        .for("update"),
    "providerModel:lock",
  );
  return rows;
};
