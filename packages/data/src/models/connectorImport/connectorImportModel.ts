import type { ConnectorImport, Tx } from "../../db";

import { and, eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { connectorImportSchema } from "../../db/schema";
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
