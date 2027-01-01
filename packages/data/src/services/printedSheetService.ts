import type { PrintedSheetCreateInput } from "../db";
import type { ServiceContext } from "./types";

import { withTransaction } from "../db";
import { printedSheetCreateZSchema } from "../db/schema";
import { isUniqueRefusal } from "../db/uniqueRefusal";
import { newError } from "../errors";
import { printedSheetModel } from "../models";
import { invalid } from "./invalid";
import { createIfAbsent } from "./upserted";

// What each printed sheet showed, by the code on it. A print makes the
// record; nothing changes or deletes it, since the paper can come back any
// day. It is the group's own bookkeeping: it goes with the group, and stays
// when whoever printed it leaves, or has their account or records deleted
// (so recordsDeletionService leaves it out).

export const schemaName = printedSheetModel.schemaName;

/**
 * Save a printed sheet's record under its device's id, if there is none (a
 * replay changes nothing). Anyone who can open the booklet. A code the group
 * already has on another sheet is refused: the device asks for no other.
 */
export const upsert = (ctx: ServiceContext, input: PrintedSheetCreateInput) =>
  withTransaction(async (tx) => {
    const parsed = printedSheetCreateZSchema.safeParse(input);
    if (!parsed.success) return invalid("printedSheetService:invalid", parsed.error);
    const { data } = parsed;
    const groupId = data.groupId.toLowerCase();

    return createIfAbsent({
      ctx,
      tx,
      getById: printedSheetModel.getById,
      id: data.id,
      create: async () => {
        const created = await printedSheetModel.create({ ...ctx, tx, data: { ...data, groupId } });
        return isUniqueRefusal(created, ["printed_sheet_group_id_code_unique"])
          ? newError({ code: "printedSheetService:codeTaken" })
          : created;
      },
      immutable: (visible) =>
        visible.groupId !== groupId || visible.code !== data.code
          ? newError({ code: "printedSheetService:immutable" })
          : undefined,
    });
  }, ctx);
