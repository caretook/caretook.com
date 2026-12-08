import type { Medication, Tx } from "../../db";
import type { QuerySelectArgs } from "../base/queryHelpers";

import { eq, sql } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { medicationSchema } from "../../db/schema";
import { isError } from "../../errors";
import { softDeleteFunctions } from "../base/softDeleteModel";

export type { IncludeDeleted } from "../base/softDeleteModel";

export const schemaName = "medicationSchema";
type K = typeof schemaName;

export const dbToModel = (row: Medication) => row;

/** By name. `medicationService.list` puts current ones first. */
export const NAME_ORDER = [
  { field: "name", direction: "asc" },
  { field: "id", direction: "asc" },
] as const satisfies QuerySelectArgs<K>["orderBy"];

// Soft-deleted medications are hidden unless a read asks for them, and can't be
// edited; `remove` sets `deletedAt`, so the doses and changes already on the
// timeline can still show the medication's name. Writes go through
// medicationService, which validates content, checks the prescriber and
// pharmacy, and writes the timeline's change entry. `restoreOwnDelete` is the
// Undo of the actor's own delete (`medicationService.restoreOwn`).
export const { get, getById, list, create, update, remove, restoreOwnDelete, lockForRestore } =
  softDeleteFunctions({
    schemaName,
    dbToModel,
    defaultOrder: NAME_ORDER,
  });

/**
 * Date medication `id` as made at `at` (ISO 8601), when that is earlier than
 * its `created_at`: the moment a device added it, which an offline add
 * uploads later. `medicationService.create` is its only caller.
 */
export const stampAddedAt = async (id: string, at: string, tx: Tx) => {
  const t = medicationSchema;
  const res = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ createdAt: sql`least(${t.createdAt}, ${at}::timestamptz)` })
        .where(eq(t.id, id))
        .returning({ createdAt: t.createdAt }),
    "medicationModel:stampAddedAt",
  );
  if (isError(res)) return res;
  return res[0]?.createdAt ?? null;
};
