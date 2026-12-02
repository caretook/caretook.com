import type { EntryNeedInput, Tx } from "../db";
import type { CustomRole } from "../domain";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { entryNeedId, entryNeedZSchema, groupRoleId } from "../db/schema";
import { customRole } from "../domain";
import { isError, newError } from "../errors";
import {
  groupRoleModel,
  timelineEntryMemberModel,
  timelineEntryModel,
  timelineEntryNeedModel,
} from "../models";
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
 * The group's own roles the actor can see that were renamed since they were
 * made, each to the role a device offline from the rename makes under the
 * new name's derived id (what `storedRole` reads back as the stored one).
 * None when no member is acting.
 */
export const renamedRoles = async (ctx: ServiceContext, tx: Tx) => {
  const renamed = new Map<CustomRole, CustomRole>();
  if (!ctx.authUser) return renamed;
  const rows = await groupRoleModel.list({ ...ctx, tx });
  if (isError(rows)) return rows;
  const ids = new Set(rows.data.map((row) => row.id.toLowerCase()));
  for (const row of rows.data) {
    if (row.builtin !== null) continue;
    const made = groupRoleId(row.groupId, row.name).toLowerCase();
    if (!ids.has(made)) renamed.set(customRole(row.id), customRole(made));
  }
  return renamed;
};

/**
 * The need a device marked offline from its role's rename stored under the
 * role's own id (`need`), found by the id the device gave it: a row the actor
 * can see, on the entry and in the renamed role that id derives from. Null
 * when there's none.
 */
const storedUnder = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const renamed = await renamedRoles(ctx, tx);
  if (isError(renamed) || !renamed.size) return isError(renamed) ? renamed : null;
  const rows = await timelineEntryNeedModel.list({
    ...ctx,
    tx,
    filter: { role: { type: "inArray", value: [...renamed.keys()] } },
  });
  if (isError(rows)) return rows;
  const wanted = id.toLowerCase();
  const offline = (row: (typeof rows.data)[number]) => renamed.get(row.role as CustomRole) ?? row.role;
  return rows.data.find((row) => entryNeedId(row.entryId, offline(row)) === wanted)?.id ?? null;
};

/** Remove need `id`: its ids, a refusal, or null when no row has `id`. */
const remove = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const res = await timelineEntryNeedModel.remove({
    ...ctx,
    tx,
    filter: { id: { type: "eq", value: id } },
  });
  if (!isError(res)) return res;
  if (res.code !== "baseModel:remove:nothingRemoved") return res;
  const any = await timelineEntryNeedModel.getById(id, system(tx));
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : null;
};

/**
 * Unmark a need (a hard delete). Writers only. One that's already gone is fine
 * (a replay); one the actor may not remove is refused. An id no row has may be
 * a device's for a need it marked offline from its role's rename: the need
 * stored for it (`storedUnder`) is the one unmarked.
 */
export const unneed = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const removed = await remove(ctx, tx, id);
    if (removed) return removed;
    const stored = await storedUnder(ctx, tx, id);
    if (isError(stored)) return stored;
    return (stored ? await remove(ctx, tx, stored) : null) ?? { ids: [] as string[] };
  }, ctx);
