import type { EntryMemberLinkInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { SYSTEM_USER, isWriterRole } from "../constants";
import { withTransaction } from "../db";
import { entryMemberId, entryMemberLinkZSchema } from "../db/schema";
import { rolesForEntry } from "../domain";
import { isError, newError } from "../errors";
import { careGroupMemberModel, timelineEntryMemberModel, timelineEntryModel } from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";

// The people on an entry: a member or a typed name, in a role. Write through
// here: this is where the entry (live, in the link's group), the role (it fits
// the entry) and the person (a current member) are checked.
//
// A member's row id is derived (`entryMemberId`), so naming them is idempotent
// everywhere. A row stays as it is when its member leaves.

export const schemaName = timelineEntryMemberModel.schemaName;

const entryNotFound = () => newError({ code: "entryMemberService:entryNotFound" });
const immutable = () => newError({ code: "entryMemberService:immutable" });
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

/** An entry's people as rows, oldest first (`peopleOf` reads them). */
export const listForEntry = (ctx: ServiceContext, entryId: string) =>
  timelineEntryMemberModel.list({
    ...ctx,
    filter: { entryId: { type: "eq", value: entryId } },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });

/**
 * Put someone on an entry. Writers only. The entry must be live and in
 * `groupId`, the role one that fits it, and a member currently in the group.
 * A row already there (a replay) is returned as it is, before the role and
 * the membership are checked: either may have changed since it was written.
 *
 * `copied` (the upload's `ENTRY_MEMBER_COPY_METADATA`) is a reschedule's copy:
 * one naming a member who left since passes every other check, then writes
 * nothing (null).
 */
export const link = (
  ctx: ServiceContext,
  input: EntryMemberLinkInput,
  { copied = false }: { copied?: boolean } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = entryMemberLinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("entryMemberService:invalid", parsed.error);
    const { groupId, entryId, role } = parsed.data;
    const userId = parsed.data.userId?.toLowerCase() ?? null;
    const name = parsed.data.name ?? null;
    const id = userId ? entryMemberId(entryId, role, userId) : (parsed.data.id ?? randomUUID());

    const seen = await visibleEntry(ctx, tx, entryId);
    if (isError(seen)) return seen;
    const live = await timelineEntryMemberModel.lockEntry(entryId, tx);
    if (isError(live)) return live;
    if (!live) return entryNotFound();
    // Read again under the lock: its kind never changes, a dose's status may.
    const entry = await visibleEntry(ctx, tx, entryId);
    if (isError(entry)) return entry;
    if (entry.groupId !== groupId) return immutable();

    // A typed name's id is the device's own: never hand back a row it can't see, or another's.
    const existing = await timelineEntryMemberModel.getById(id, system(tx));
    if (isError(existing)) return existing;
    if (existing) {
      const visible = await timelineEntryMemberModel.getById(id, { ...ctx, tx });
      if (isError(visible)) return visible;
      if (!visible) return rejectError(ctx.authUser);
      const same =
        visible.entryId === entry.id && visible.role === role && (visible.userId ?? null) === userId;
      return same ? visible : immutable();
    }

    if (!rolesForEntry(entry).includes(role)) return newError({ code: "entryMemberService:wrongRole" });
    if (userId) {
      const membership = await careGroupMemberModel.getRole(groupId, userId, { tx });
      if (isError(membership)) return membership;
      if (!membership) {
        if (!copied) return newError({ code: "entryMemberService:notMember" });
        // Nothing is created below to check the actor's role, so it's checked here.
        const actor = ctx.authUser
          ? await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx })
          : null;
        if (isError(actor)) return actor;
        return isWriterRole(actor) ? null : rejectError(ctx.authUser);
      }
    }
    return timelineEntryMemberModel.create({
      ...ctx,
      tx,
      data: { id, groupId, entryId, role, userId, name },
    });
  }, ctx);

/**
 * Take someone off an entry (a hard delete). Writers only. Removing a row
 * that's already gone is fine (a replay); one the actor can see but not
 * remove is refused.
 */
export const unlink = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const res = await timelineEntryMemberModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (!isError(res)) return res;
    if (res.code !== "baseModel:remove:nothingRemoved") return res;
    const any = await timelineEntryMemberModel.getById(id, system(tx));
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : { ids: [] as string[] };
  }, ctx);
