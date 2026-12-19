import type { ConnectorImport, Tx } from "../../db";

import { and, count, desc, eq, gte } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../../db";
import {
  careGroupMemberSchema,
  connectorImportKeySchema,
  connectorImportSchema,
  userSchema,
} from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "connectorImportSchema";

export const dbToModel = (row: ConnectorImport) => row;

const base = baseModel.getFunctions({ schemaName, dbToModel });

// Written and read only by the system.
export const { create } = base;

/**
 * Lock the import `importId` of `groupId` `FOR UPDATE` and return it (null
 * when the group has no such import), so two calls on one import run one
 * after the other. Unscoped: the system's own lookup, after the service has
 * checked the actor.
 */
export const lockForGroup = async (groupId: string, importId: string, tx: Tx) => {
  const rows = await dbMayFail(
    () =>
      tx
        .select()
        .from(connectorImportSchema)
        .where(and(eq(connectorImportSchema.id, importId), eq(connectorImportSchema.groupId, groupId)))
        .for("update"),
    "connectorImportModel:lockForGroup",
  );
  if (isError(rows)) return rows;
  const row = rows[0];
  return row ? dbToModel(row) : null;
};

/**
 * The imports of `groupId` begun at or after `since` that still have keys,
 * newest first, as one row per kind of record with its count; only those
 * `importedBy` one member when given. `memberId` and `memberName` are who ran
 * it, null once they are no member. Unscoped, as `lockForGroup`.
 */
export const countsByKind = (
  groupId: string,
  { since, importedBy, tx }: { since: string; importedBy?: string; tx?: Tx },
) => {
  const i = connectorImportSchema;
  const k = connectorImportKeySchema;
  const m = careGroupMemberSchema;
  return dbMayFail(
    () =>
      txOrDb(tx)
        .select({
          id: i.id,
          createdAt: i.createdAt,
          clientName: i.clientName,
          memberId: m.userId,
          memberName: userSchema.name,
          kind: k.kind,
          count: count(),
        })
        .from(i)
        .innerJoin(k, eq(k.importId, i.id))
        .leftJoin(m, and(eq(m.groupId, i.groupId), eq(m.userId, i.importedBy)))
        .leftJoin(userSchema, eq(userSchema.id, m.userId))
        .where(
          and(
            eq(i.groupId, groupId),
            gte(i.createdAt, since),
            importedBy ? eq(i.importedBy, importedBy) : undefined,
          ),
        )
        .groupBy(i.id, m.userId, userSchema.name, k.kind)
        .orderBy(desc(i.createdAt), i.id),
    "connectorImportModel:countsByKind",
  );
};
