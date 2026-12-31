import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { z } from "zod";
import { withTransaction } from "../db";
import { isError } from "../errors";
import {
  carePeriodModel,
  connectorImportUseModel,
  recipientConditionModel,
  timelineEntryModel,
  todoModel,
} from "../models";

const MODELS = {
  event: timelineEntryModel,
  todo: todoModel,
  condition: recipientConditionModel,
  carePeriod: carePeriodModel,
} as const;
/** The kinds of record an Undo of a save takes back by the flag `RECORD_UNDO_ADD_METADATA`. */
export type UndoAddKind = keyof typeof MODELS;

/**
 * Whether the live record `id` was changed, or anything live names it, since it was made: an Undo of making it then
 * leaves it. Its row is locked until `ctx.tx` ends, so a new link to it waits. One gone, or the actor can't see: false.
 * `own`: the rows the same save made beside it (`recordUndoAddMetadata`). An entry's links to its contacts, its tags
 * and its files are no use of it, while the one who made it made them too; a care period's other half is judged with
 * it, so both stay or neither.
 */
export const isUsedSinceAdded = (
  ctx: ServiceContext & { tx: Tx },
  kind: UndoAddKind,
  id: string,
  own: readonly string[] = [],
) =>
  withTransaction(async (tx) => {
    const row = await MODELS[kind].getById(id, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return false;
    const ids = [row.id];
    const times = [row.createdAt];
    // The ids come from the upload: anything but a uuid names nothing.
    const named = own.filter((one) => z.uuid().safeParse(one).success);
    // A link is hard-deleted and its id derived: one somebody else put back since is their work.
    const ownRows = kind === "event" ? await connectorImportUseModel.ownRowsOf(row, named, tx) : [];
    if (isError(ownRows)) return ownRows;
    const [half] = named;
    if (half && kind === "carePeriod") {
      const other = await carePeriodModel.getById(half, { ...ctx, tx });
      if (isError(other)) return other;
      if (other?.groupId === row.groupId && other.createdBy === row.createdBy) {
        ids.push(other.id);
        times.push(other.createdAt);
      }
    }
    const uses = await connectorImportUseModel.useOf(row.groupId, kind, ids, times, tx, ownRows);
    if (isError(uses)) return uses;
    return [...uses.values()].some((use) => use === "changed" || use === "neededBy");
  }, ctx);
