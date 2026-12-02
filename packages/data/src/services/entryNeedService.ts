import type { EntryNeedInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { entryNeedId, entryNeedZSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { timelineEntryMemberModel, timelineEntryModel, timelineEntryNeedModel } from "../models";
import { rejectError } from "../permissions";
import { fitsEntry, storedRole } from "./entryRole";
import { invalid } from "./invalid";

// The roles an event needs someone in. Write through here: this is where the
// entry (a live event, in the need's group) and the role (one of an event's)
// are checked. A row's id is derived (`entryNeedId`), so marking is idempotent.

export const schemaName = timelineEntryNeedModel.schemaName;

const entryNotFound = () => newError({ code: "entryNeedService:entryNotFound" });
const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/**
 * A live entry the actor can see, or the right refusal: `unauthorized` when
 * it's in a group they can't see, `entryNotFound` when it doesn't exist or is
 * deleted.
 */
const visibleEntry = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const entry = await timelineEntryModel.getById(id, { ...ctx, tx });
  if (isError(entry) || entry) return entry;
  const any = await timelineEntryModel.getById(id, system(tx));
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : entryNotFound();
};

/** An entry's needs as rows, oldest first (`openRoles` reads them). */
export const listForEntry = (ctx: ServiceContext, entryId: string) =>
  timelineEntryNeedModel.list({
    ...ctx,
    filter: { entryId: { type: "eq", value: entryId } },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });

/**
 * Mark a role as needed on an event. Writers only. The event must be live and
 * in `groupId`, the role one of an event's, or one of its group's own (made
 * offline under a name it was renamed onto, it's stored as that role:
 * `storedRole`). A need already there (a replay) is returned as it is.
 */
export const need = (ctx: ServiceContext, input: EntryNeedInput) =>
  withTransaction(async (tx) => {
    const parsed = entryNeedZSchema.safeParse(input);
    if (!parsed.success) return invalid("entryNeedService:invalid", parsed.error);
    const { groupId, entryId } = parsed.data;

    const entry = await visibleEntry(ctx, tx, entryId);
    if (isError(entry)) return entry;
    // So the event can't be deleted meanwhile.
    const live = await timelineEntryMemberModel.lockEntry(entryId, tx);
    if (isError(live)) return live;
    if (!live) return entryNotFound();
    if (entry.groupId !== groupId) return newError({ code: "entryNeedService:immutable" });
    const role = await storedRole({ ...ctx, tx }, groupId, parsed.data.role);
    if (isError(role)) return role;
    const id = entryNeedId(entryId, role);

    const existing = await timelineEntryNeedModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;

    const fits = entry.kind === "event" && (await fitsEntry({ ...ctx, tx }, entry, role));
    if (isError(fits)) return fits;
    if (!fits) return newError({ code: "entryNeedService:wrongRole" });
    return timelineEntryNeedModel.create({ ...ctx, tx, data: { id, groupId, entryId, role } });
  }, ctx);

/**
 * Unmark a need (a hard delete). Writers only. One that's already gone is fine
 * (a replay); one the actor may not remove is refused.
 */
export const unneed = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const res = await timelineEntryNeedModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (!isError(res)) return res;
    if (res.code !== "baseModel:remove:nothingRemoved") return res;
    const any = await timelineEntryNeedModel.getById(id, system(tx));
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : { ids: [] as string[] };
  }, ctx);
