import type { SQL } from "drizzle-orm";
import type { RecipientDocumentText, Tx } from "../../db";
import type { FileText } from "../../domain/documents/documentRules";
import type { AuthUser } from "../../permissions";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";
import { dbMayFail } from "../../db";
import { recipientDocumentSchema, recipientDocumentTextSchema } from "../../db/schema";
import { isError } from "../../errors";
import { isSystemUser } from "../../permissions";
import * as baseModel from "../base";
import { readWhere as fileReadWhere } from "../recipientDocument";

export const schemaName = "recipientDocumentTextSchema";

export const dbToModel = (row: RecipientDocumentText) => row;

const t = recipientDocumentTextSchema;
const file = recipientDocumentSchema;
const qb = new QueryBuilder();

/**
 * Reads see the text of only the files the actor sees (the file model's own
 * rule), live and ready; the system sees every text.
 */
export const readWhere = (authUser: AuthUser | null): SQL | undefined => {
  if (!authUser || isSystemUser(authUser)) return undefined;
  return inArray(
    t.id,
    qb
      .select({ id: file.id })
      .from(file)
      .where(and(fileReadWhere(authUser), eq(file.state, "ready"), isNull(file.deletedAt))),
  );
};

export const { get, getById, list } = baseModel.getFunctions({ schemaName, dbToModel, readWhere });

/**
 * Write or replace the text of the live, ready file `id` as `actorId`
 * (`first`: write it only where there is none): null when there is no such file. Its kind, audience and group are read from the
 * file, held until `tx` ends. Internal: no permission scope; only
 * documentService calls it, after its own check.
 */
export const setFor = async (
  actorId: string,
  id: string,
  values: FileText,
  { tx, first }: { tx: Tx; first?: boolean },
) => {
  const res = await dbMayFail(
    async () => {
      const [of] = await tx
        .select({ groupId: file.groupId, kind: file.kind, audience: file.audience })
        .from(file)
        .where(and(eq(file.id, id), eq(file.state, "ready"), isNull(file.deletedAt)))
        .for("share");
      if (!of) return [];
      const insert = tx.insert(t).values({ id, ...of, ...values, createdBy: actorId, updatedBy: actorId });
      if (first) {
        await insert.onConflictDoNothing({ target: t.id });
        return [{ id }];
      }
      return insert
        .onConflictDoUpdate({
          target: t.id,
          set: { ...values, updatedBy: actorId, updatedAt: sql`now()` },
        })
        .returning({ id: t.id });
    },
    "baseModel:update",
    { schemaName },
  );
  return isError(res) ? res : (res[0] ?? null);
};
