import type { SheetChoiceSaveInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { isManagerRole } from "../constants";
import { withTransaction } from "../db";
import { sheetChoiceSaveZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, sheetChoiceModel } from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { invalid } from "./invalid";

// What a group's printed Timeline sheet shows: one choice for everyone in
// it, a family's own setting. It goes with the group, and stays when whoever
// chose leaves.

export const schemaName = sheetChoiceModel.schemaName;

/** Why `ctx`'s user may not choose for the group, or null: another member is refused, an outsider told there is none. */
const refusal = async (ctx: ServiceContext, groupId: string, tx?: Tx) => {
  if (!ctx.authUser) return rejectError(null);
  if (isSystemUser(ctx.authUser)) return null;
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  if (!role) return newError({ code: "sheetChoiceService:notFound" });
  return isManagerRole(role) ? null : rejectError(ctx.authUser);
};

/** The group's choice as it is saved now, null for the standard sheet: for who may change it, whose device may be behind. */
export const get = async (ctx: ServiceContext, groupId: string) => {
  const refused = await refusal(ctx, groupId);
  if (refused) return refused;
  const row = await sheetChoiceModel.get({ ...ctx, filter: { groupId: { type: "eq", value: groupId } } });
  return isError(row) ? row : { groupId, choice: row?.choice ?? null };
};

/**
 * Save the group's choice, whole; null goes back to the standard sheet (its
 * row goes). Owners and admins: another member is refused, and someone
 * outside the group is told there is none.
 */
export const save = (ctx: ServiceContext, input: SheetChoiceSaveInput) =>
  withTransaction(async (tx) => {
    const parsed = sheetChoiceSaveZSchema.safeParse(input);
    if (!parsed.success) return invalid("sheetChoiceService:invalid", parsed.error);
    const { groupId, choice } = parsed.data;
    const refused = await refusal(ctx, groupId, tx);
    if (refused) return refused;
    const locked = await sheetChoiceModel.lockForGroup(groupId, tx);
    if (locked) return locked;
    const filter = { groupId: { type: "eq" as const, value: groupId } };
    const existing = await sheetChoiceModel.get({ ...ctx, tx, filter });
    if (isError(existing)) return existing;
    const saved = { groupId, choice };
    if (!choice) {
      const removed = existing && (await sheetChoiceModel.remove({ ...ctx, tx, filter }));
      return isError(removed) ? removed : saved;
    }
    const written = existing
      ? await sheetChoiceModel.update({ ...ctx, tx, filter, data: { choice } })
      : await sheetChoiceModel.create({ ...ctx, tx, data: { groupId, choice } });
    return isError(written) ? written : saved;
  }, ctx);
