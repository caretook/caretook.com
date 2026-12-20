import type { ConnectorImportKey, ConnectorImportKind, Tx } from "../../db";

import { and, eq, inArray, or } from "drizzle-orm";
import { SYSTEM_USER } from "../../constants";
import { dbMayFail } from "../../db";
import { connectorImportKeySchema, connectorImportSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "connectorImportKeySchema";

export const dbToModel = (row: ConnectorImportKey) => row;

const base = baseModel.getFunctions({ schemaName, dbToModel });

// Written and read only by the system (connectorImportService).
export const { create } = base;

/** The unique index that decides two runs adding the same key. */
export const UNIQUE_KEY = "connector_import_key_unique";

/**
 * The keys of `groupId` among `externalIds`, whatever their kind (the caller
 * matches kinds), in one query. Unscoped: the system's own lookup, after the
 * service has checked the actor.
 */
export const findKeys = (groupId: string, externalIds: readonly string[], tx: Tx) =>
  dbMayFail(
    () =>
      tx
        .select({
          kind: connectorImportKeySchema.kind,
          externalId: connectorImportKeySchema.externalId,
          recordId: connectorImportKeySchema.recordId,
        })
        .from(connectorImportKeySchema)
        .where(
          and(
            eq(connectorImportKeySchema.groupId, groupId),
            inArray(connectorImportKeySchema.externalId, [...externalIds]),
          ),
        ),
    "connectorImportKeyModel:findKeys",
  );

/** One key's record, or null (unscoped, as `findKeys`). */
export const findKey = async (groupId: string, kind: ConnectorImportKind, externalId: string, tx: Tx) => {
  const rows = await dbMayFail(
    () =>
      tx
        .select({ recordId: connectorImportKeySchema.recordId })
        .from(connectorImportKeySchema)
        .where(
          and(
            eq(connectorImportKeySchema.groupId, groupId),
            eq(connectorImportKeySchema.kind, kind),
            eq(connectorImportKeySchema.externalId, externalId),
          ),
        )
        .limit(1),
    "connectorImportKeyModel:findKey",
  );
  if (isError(rows)) return rows;
  return rows[0]?.recordId ?? null;
};

/** The keys of the records the import `importId` added, oldest first (unscoped, as `findKeys`). */
export const keysOfImport = (importId: string, tx: Tx) =>
  dbMayFail(
    () =>
      tx
        .select({
          id: connectorImportKeySchema.id,
          kind: connectorImportKeySchema.kind,
          externalId: connectorImportKeySchema.externalId,
          recordId: connectorImportKeySchema.recordId,
          createdAt: connectorImportKeySchema.createdAt,
        })
        .from(connectorImportKeySchema)
        .where(eq(connectorImportKeySchema.importId, importId))
        .orderBy(
          connectorImportKeySchema.createdAt,
          connectorImportKeySchema.kind,
          connectorImportKeySchema.externalId,
        ),
    "connectorImportKeyModel:keysOfImport",
  );

/**
 * Tie the keys `recordKeys` names to the import `importId`, as records it
 * added. Only keys of the import's own group are touched.
 */
export const setImport = async (
  importId: string,
  recordKeys: readonly Pick<ConnectorImportKey, "kind" | "externalId">[],
  tx: Tx,
) => {
  if (!recordKeys.length) return;
  const res = await dbMayFail(
    () =>
      tx
        .update(connectorImportKeySchema)
        .set({ importId, updatedBy: SYSTEM_USER.id })
        .where(
          and(
            inArray(
              connectorImportKeySchema.groupId,
              tx
                .select({ groupId: connectorImportSchema.groupId })
                .from(connectorImportSchema)
                .where(eq(connectorImportSchema.id, importId)),
            ),
            or(
              ...recordKeys.map((k) =>
                and(
                  eq(connectorImportKeySchema.kind, k.kind),
                  eq(connectorImportKeySchema.externalId, k.externalId),
                ),
              ),
            ),
          ),
        ),
    "connectorImportKeyModel:setImport",
  );
  if (isError(res)) return res;
};

/**
 * Forget every key of `groupId` that names one of the records, whichever
 * import it came with: each of their external ids can be imported again.
 */
export const removeKeysOf = async (groupId: string, recordIds: readonly string[], tx: Tx) => {
  if (!recordIds.length) return;
  const res = await dbMayFail(
    () =>
      tx
        .delete(connectorImportKeySchema)
        .where(
          and(
            eq(connectorImportKeySchema.groupId, groupId),
            inArray(connectorImportKeySchema.recordId, [...recordIds]),
          ),
        ),
    "connectorImportKeyModel:removeKeysOf",
  );
  if (isError(res)) return res;
};
