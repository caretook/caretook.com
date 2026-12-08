import type { AppointmentSeries, SeriesRoleInput, Tx } from "../db";
import type { EntryRole } from "../domain";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { seriesRoleId, seriesRoleZSchema } from "../db/schema";
import { rolesForEntry } from "../domain";
import { isError, newError } from "../errors";
import {
  appointmentSeriesModel,
  appointmentSeriesRoleModel,
  careGroupMemberModel,
  userModel,
} from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";

// A repeating event's roles on every visit: a need (no member), and one
// member's standing claim per role. Write through here: this is where the
// series (live, in the row's group), the role (an event's) and the member are
// checked. Every write to a series' roles locks the series first, so two takes,
// or a take and an unmark, decide one at a time. Row ids are derived
// (`seriesRoleId`), so every write is idempotent.
//
// The server never takes a device's word on who holds a role: a standing
// claim is the actor's own (`takeEveryVisit`), or a writer's copy of one the
// series it was split from holds (`copyHolder`).

export const schemaName = appointmentSeriesRoleModel.schemaName;

type RoleOn = Pick<SeriesRoleInput, "id" | "groupId" | "seriesId" | "role">;

const notFound = () => newError({ code: "seriesRoleService:notFound" });
const notCopied = () => newError({ code: "seriesRoleService:notCopied" });
const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

const parse = (input: SeriesRoleInput) => {
  const parsed = seriesRoleZSchema.safeParse(input);
  return parsed.success ? parsed.data : invalid("seriesRoleService:invalid", parsed.error);
};

/**
 * A live series the actor can see, locked for the rest of `tx`, in `groupId`;
 * or the right refusal: `unauthorized` when it's in a group they can't see,
 * `notFound` when it doesn't exist or is deleted.
 */
const lockedSeries = async (ctx: ServiceContext, tx: Tx, groupId: string, id: string) => {
  const series = await appointmentSeriesModel.getById(id, { ...ctx, tx });
  if (isError(series)) return series;
  if (!series) {
    const any = await appointmentSeriesModel.getById(id, system(tx));
    if (isError(any)) return any;
    return any ? rejectError(ctx.authUser) : notFound();
  }
  const live = await appointmentSeriesRoleModel.lockSeriesForTake(series.id, tx);
  if (isError(live)) return live;
  if (!live) return notFound();
  if (series.groupId !== groupId.toLowerCase()) return newError({ code: "seriesRoleService:immutable" });
  return series;
};

/** Whether a role fits every visit of a series: one of an event's built-in roles. */
const fits = (series: AppointmentSeries, role: EntryRole) =>
  rolesForEntry({ kind: series.kind, details: null }).some((one) => one === role);

/** A series' roles, oldest first. */
export const listForSeries = (ctx: ServiceContext, seriesId: string) =>
  appointmentSeriesRoleModel.list({
    ...ctx,
    filter: { seriesId: { type: "eq", value: seriesId } },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });

/** Whether the series needs `role` on every visit. */
const needed = async (tx: Tx, seriesId: string, role: EntryRole) => {
  const need = await appointmentSeriesRoleModel.getById(seriesRoleId(seriesId, role, null), system(tx));
  return isError(need) ? need : need !== null;
};

/** The standing claim on `role` in a series, whoever's, or null. */
const holderOf = async (tx: Tx, seriesId: string, role: EntryRole) => {
  const rows = await appointmentSeriesRoleModel.list({
    ...system(tx),
    filter: {
      seriesId: { type: "eq", value: seriesId },
      role: { type: "eq", value: role },
      userId: { type: "isNotNull" },
    },
  });
  return isError(rows) ? rows : (rows.data[0] ?? null);
};

/**
 * Make room for a new standing claim on `role`: none is there, or its member
 * has left the group (their row fills nothing; it goes). A current member's
 * is `taken`, naming them in the issues' shape.
 */
const makeRoom = async (ctx: ServiceContext, tx: Tx, series: AppointmentSeries, role: EntryRole) => {
  const holder = await holderOf(tx, series.id, role);
  if (isError(holder) || !holder?.userId) return holder;
  const members = await careGroupMemberModel.list({
    ...system(tx),
    filter: {
      groupId: { type: "eq", value: series.groupId },
      userId: { type: "eq", value: holder.userId },
    },
  });
  if (isError(members)) return members;
  if (!members.data.length) {
    const gone = await appointmentSeriesRoleModel.remove({
      ...system(tx),
      filter: { id: { type: "eq", value: holder.id } },
    });
    return isError(gone) ? gone : null;
  }
  const user = await userModel.getById(holder.userId, { ...ctx, tx });
  if (isError(user)) return user;
  const issues = user?.name ? [{ path: "holder", message: user.name }] : [];
  return newError({ code: "seriesRoleService:taken", meta: { issues } });
};

/**
 * Mark a role needed on every visit of a series. Writers only. The series must
 * be live and in `groupId`, the role one of an event's. A need already there
 * (a replay) is returned as it is.
 */
export const needEveryVisit = (ctx: ServiceContext, input: RoleOn) =>
  withTransaction(async (tx) => {
    const parsed = parse({
      id: input.id,
      groupId: input.groupId,
      seriesId: input.seriesId,
      role: input.role,
    });
    if (isError(parsed)) return parsed;
    const series = await lockedSeries(ctx, tx, parsed.groupId, parsed.seriesId);
    if (isError(series)) return series;
    if (!fits(series, parsed.role)) return newError({ code: "seriesRoleService:wrongRole" });
    const id = seriesRoleId(series.id, parsed.role, null);
    const existing = await appointmentSeriesRoleModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;
    return appointmentSeriesRoleModel.create({
      ...ctx,
      tx,
      data: { id, groupId: series.groupId, seriesId: series.id, role: parsed.role, userId: null },
    });
  }, ctx);

/** Remove row `id` within the actor's rule: its ids, a refusal, or null when no row has `id`. */
const remove = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const res = await appointmentSeriesRoleModel.remove({
    ...ctx,
    tx,
    filter: { id: { type: "eq", value: id } },
  });
  if (!isError(res) || res.code !== "baseModel:remove:nothingRemoved") return res;
  const any = await appointmentSeriesRoleModel.getById(id, system(tx));
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : null;
};

/** Row `id`, read past the actor's rule: null when it's gone. */
const rowOf = (tx: Tx, id: string) => appointmentSeriesRoleModel.getById(id, system(tx));

const wrongRow = () => newError({ code: "seriesRoleService:invalid" });

/**
 * Unmark a need on every visit (a hard delete), and with it the role's
 * standing claim. Writers only. One already gone is fine (a replay); one the
 * actor may not remove is refused.
 */
export const unneedEveryVisit = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const none = { ids: [] as string[] };
    const row = await rowOf(tx, id);
    if (isError(row) || !row) return row ?? none;
    if (row.userId !== null) return wrongRow();
    const locked = await appointmentSeriesRoleModel.lockSeriesForTake(row.seriesId, tx);
    if (isError(locked)) return locked;
    const removed = await remove(ctx, tx, row.id);
    if (isError(removed) || !removed) return removed ?? none;
    const holder = await holderOf(tx, row.seriesId, row.role);
    if (isError(holder) || !holder) return holder ?? removed;
    const freed = await remove(ctx, tx, holder.id);
    if (isError(freed)) return freed;
    return { ids: [...removed.ids, ...(freed?.ids ?? [])] };
  }, ctx);

/**
 * Take a role on every visit of a series, as the actor's own standing claim.
 * Any member, whatever their role. The series is locked first, against other
 * takes and unmarks, then their membership held, then everything that decides
 * is read. The series must need the role, and nobody else hold it (`taken`,
 * naming them); the actor's own (a replay) is returned as it is.
 */
export const takeEveryVisit = (ctx: ServiceContext, input: RoleOn) =>
  withTransaction(async (tx) => {
    const actor = ctx.authUser?.id.toLowerCase();
    if (!actor) return rejectError(ctx.authUser);
    const { id: given, groupId: inGroup, seriesId: onSeries, role: as } = input;
    const parsed = parse({ id: given, groupId: inGroup, seriesId: onSeries, role: as, userId: actor });
    if (isError(parsed)) return parsed;

    const series = await lockedSeries(ctx, tx, parsed.groupId, parsed.seriesId);
    if (isError(series)) return series;
    // Held after the series lock, as a visit's claim holds it after the event's.
    const held = await careGroupMemberModel.holdCurrentMember(series.groupId, actor, tx);
    if (isError(held)) return held;
    if (!held) return rejectError(ctx.authUser);
    if (!fits(series, parsed.role)) return newError({ code: "seriesRoleService:wrongRole" });

    const id = seriesRoleId(series.id, parsed.role, actor);
    const existing = await rowOf(tx, id);
    if (isError(existing) || existing) return existing;
    const need = await needed(tx, series.id, parsed.role);
    if (isError(need)) return need;
    if (!need) return newError({ code: "seriesRoleService:notNeeded" });
    const room = await makeRoom(ctx, tx, series, parsed.role);
    if (isError(room)) return room;
    return appointmentSeriesRoleModel.holderRow(
      { id, groupId: series.groupId, seriesId: series.id, role: parsed.role },
      held,
      tx,
    );
  }, ctx);

/**
 * Stop taking a role on every visit (a hard delete of the standing claim).
 * A member their own; writers anyone's. One already gone is fine (a replay);
 * one the actor may not remove is refused, and a need isn't a standing claim.
 */
export const releaseEveryVisit = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const none = { ids: [] as string[] };
    const row = await rowOf(tx, id);
    if (isError(row) || !row) return row ?? none;
    if (row.userId === null) return wrongRow();
    const res = await appointmentSeriesRoleModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: row.id } },
    });
    if (!isError(res) || res.code !== "baseModel:remove:nothingRemoved") return res;
    if (ctx.authUser) {
      const own = await appointmentSeriesRoleModel.removeOwnHolder(row.id, ctx.authUser.id, tx);
      if (isError(own) || own.ids.length) return own;
    }
    const still = await rowOf(tx, row.id);
    if (isError(still)) return still;
    return still ? rejectError(ctx.authUser) : none;
  }, ctx);

/**
 * A split's copy of another member's standing claim onto the new series.
 * Writers only. Accepted only when `fromSeriesId` (deleted or not) is a series
 * in the group whose same role that member holds, and they're still a member
 * (else `notCopied`); the new series must need the role and nobody else hold
 * it there, as for a take. A copy already there (a replay) is returned as it is.
 */
export const copyHolder = (ctx: ServiceContext, input: RoleOn & { userId: string; fromSeriesId: string }) =>
  withTransaction(async (tx) => {
    const parsed = parse(input);
    if (isError(parsed)) return parsed;
    const { userId, fromSeriesId } = parsed;
    if (!userId || !fromSeriesId) return notCopied();

    const series = await lockedSeries(ctx, tx, parsed.groupId, parsed.seriesId);
    if (isError(series)) return series;
    if (!fits(series, parsed.role)) return newError({ code: "seriesRoleService:wrongRole" });
    const id = seriesRoleId(series.id, parsed.role, userId);
    const existing = await appointmentSeriesRoleModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;

    const from = await appointmentSeriesModel.getById(fromSeriesId, { ...system(tx), includeDeleted: true });
    if (isError(from)) return from;
    if (!from || from.groupId !== series.groupId) return notCopied();
    const source = await rowOf(tx, seriesRoleId(from.id, parsed.role, userId));
    if (isError(source)) return source;
    if (!source) return notCopied();
    const held = await careGroupMemberModel.holdCurrentMember(series.groupId, userId.toLowerCase(), tx);
    if (isError(held)) return held;
    if (!held) return notCopied();

    const need = await needed(tx, series.id, parsed.role);
    if (isError(need)) return need;
    if (!need) return newError({ code: "seriesRoleService:notNeeded" });
    const room = await makeRoom(ctx, tx, series, parsed.role);
    if (isError(room)) return room;
    return appointmentSeriesRoleModel.create({
      ...ctx,
      tx,
      data: {
        id,
        groupId: series.groupId,
        seriesId: series.id,
        role: parsed.role,
        userId: held,
        fromSeriesId: from.id,
      },
    });
  }, ctx);
