import type { ConnectorImportKey, ConnectorImportKind, Tx } from "../../db";

import { and, eq, inArray } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { connectorImportKeySchema } from "../../db/schema";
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
