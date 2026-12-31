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
  recordTagModel,
  timelineEntryEventModel,
  timelineEntryMedicationModel,
  timelineEntryModel,
  timelineEntryProviderModel,
  timelineEntryTodoModel,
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

/** The ids come from the upload: anything but a uuid names nothing. */
const uuidsOf = (own: readonly string[]) => own.filter((one) => z.uuid().safeParse(one).success);

/** The rows that link an entry to something, or tag it. */
const ENTRY_LINKS = [
  recordTagModel,
  timelineEntryProviderModel,
  timelineEntryMedicationModel,
  timelineEntryEventModel,
  timelineEntryTodoModel,
];

/**
 * The entry `id` is about to go by its save's Undo: the links and tags that save made on it (`own`) go with it. Here,
 * never by the device's own deletes, which would take them off an entry the server keeps.
 */
export const removeOwnLinks = (ctx: ServiceContext & { tx: Tx }, id: string, own: readonly string[]) =>
  withTransaction(async (tx) => {
    const entry = await timelineEntryModel.getById(id, { ...ctx, tx });
    if (isError(entry)) return entry;
    if (!entry) return null;
    const ids = await connectorImportUseModel.ownRowsOf(entry, uuidsOf(own), tx);
    if (isError(ids)) return ids;
    if (!ids.length) return null;
    for (const model of ENTRY_LINKS) {
      // As the system: whether the actor may delete the entry is judged with its own delete, in this transaction.
      const gone = await model.remove({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "inArray", value: ids } },
      });
      if (isError(gone) && gone.code !== "baseModel:remove:nothingRemoved") return gone;
    }
    return null;
  }, ctx);

/**
 * Whether the live record `id` was changed, or anything live names it, since it was made: an Undo of making it then
 * leaves it. Its row is locked until `ctx.tx` ends, so a new link to it waits. One gone, or the actor can't see: false.
 * `own`: the rows the same save made beside it (`recordUndoAddMetadata`). An entry's links, its tags and its
 * files are no use of it, while the one who made it made them too; a care period's other half is judged with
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
    const named = uuidsOf(own);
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
