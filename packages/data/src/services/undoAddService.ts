import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { z } from "zod";
import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { isError } from "../errors";
import {
  carePeriodModel,
  connectorImportUseModel,
  recipientConditionModel,
  timelineEntryModel,
  timelineEntryProviderModel,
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
 * `own`: the row the same save made beside it (`recordUndoAddMetadata`). An event's link to its contact is no use of
 * it, while the one who made both has it there; a care period's other half is judged with it, so both stay or neither.
 */
export const isUsedSinceAdded = (
  ctx: ServiceContext & { tx: Tx },
  kind: UndoAddKind,
  id: string,
  own: string | null = null,
) =>
  withTransaction(async (tx) => {
    const row = await MODELS[kind].getById(id, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return false;
    const ids = [row.id];
    const times = [row.createdAt];
    const ownRows: string[] = [];
    // The id comes from the upload: anything but a uuid names nothing.
    const named = z.uuid().safeParse(own);
    if (named.success && kind === "event") {
      const link = await timelineEntryProviderModel.getById(named.data, { authUser: SYSTEM_USER, tx });
      if (isError(link)) return link;
      // A link is hard-deleted and its id derived: one somebody else put back since is their work.
      if (link?.entryId === row.id && link.createdBy === row.createdBy) ownRows.push(link.id);
    }
    if (named.success && kind === "carePeriod") {
      const other = await carePeriodModel.getById(named.data, { ...ctx, tx });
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
