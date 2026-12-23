import type {
  AppointmentSeries,
  AppointmentSeriesRole,
  Provider,
  SeriesRoleHolder,
  SeriesRoleInput,
  TimelineEntry,
  Tx,
} from "../db";
import type { EntryRole } from "../domain";
import type { HeldMember } from "../models/careGroupMember/types";
import type { ServiceContext } from "./types";

import { SYSTEM_USER, isWriterRole } from "../constants";
import { withTransaction } from "../db";
import {
  entryNeedId,
  entryPersonId,
  seriesHolderRoleId,
  seriesRoleId,
  seriesRoleZSchema,
} from "../db/schema";
import { isPastVisit } from "../db/schema/appointments/seriesEdit";
import { accountOf, openRoles, rolesForEntry } from "../domain";
import { isError, newError } from "../errors";
import { logSkip } from "../logging";
import {
  appointmentSeriesModel,
  appointmentSeriesRoleModel,
  careGroupMemberModel,
  timelineEntryMemberModel,
  timelineEntryNeedModel,
  userModel,
} from "../models";
import { rejectError } from "../permissions";
import { holdContact, withContact, withContacts } from "./entryContacts";
import { invalid } from "./invalid";

// A repeating event's roles on every visit: a need (no one named), and one
// standing claim per role, a member's or a saved person's (without an account). Write through here: this is where the
// series (live, in the row's group), the role (an event's) and the member are
// checked. Every write to a series' roles locks the series first, so two takes,
// or a take and an unmark, decide one at a time. Row ids are derived
// (`seriesRoleId`), so every write is idempotent.
//
// A standing claim is the actor's own, or one a writer gives another member or a saved person
// (`putOnEveryVisit`). A split's copy of one (`copyHolder`) is checked against
// the series it was split from, so a stale device can't bring one back.

export const schemaName = appointmentSeriesRoleModel.schemaName;

type RoleOn = Pick<SeriesRoleInput, "id" | "groupId" | "seriesId" | "role">;

const notFound = () => newError({ code: "seriesRoleService:notFound" });
const notCopied = () => newError({ code: "seriesRoleService:notCopied" });
const copyTooLate = () => newError({ code: "seriesRoleService:copyTooLate" });
/** Whether a row is the need, naming no one. */
const isNeed = (row: Pick<AppointmentSeriesRole, "userId" | "contactId">) =>
  row.userId === null && row.contactId === null;
/** Who a row, or an input, names, their ids as they are stored. */
const namedBy = ({ userId, contactId }: SeriesRoleHolder) => ({
  userId: userId?.toLowerCase() ?? null,
  contactId: contactId?.toLowerCase() ?? null,
});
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
    },
  });
  return isError(rows) ? rows : (rows.data.find((row) => !isNeed(row)) ?? null);
};

/**
 * Make room for `who`'s new standing claim on `role`: none is there, or its member
 * has left the group, or its saved person was deleted (their row fills nothing;
 * it goes), and null. A row that is theirs by the other id (a member, and the
 * saved person linked to them) is returned: they have the role. Anyone else's
 * is `taken`, naming them in the issues' shape.
 */
const makeRoom = async (
  ctx: ServiceContext,
  tx: Tx,
  series: AppointmentSeries,
  role: EntryRole,
  who: ReturnType<typeof namedBy>,
) => {
  const holder = await holderOf(tx, series.id, role);
  if (isError(holder) || !holder) return holder;
  const [held, asked] = [await withContact(tx, holder), await withContact(tx, who)];
  if (isError(held)) return held;
  if (isError(asked)) return asked;
  const account = accountOf(asked);
  const letGo = async () => {
    const gone = await appointmentSeriesRoleModel.remove({
      ...system(tx),
      filter: { id: { type: "eq", value: holder.id } },
    });
    return isError(gone) ? gone : null;
  };
  const taken = (name: string | null | undefined) =>
    newError({
      code: "seriesRoleService:taken",
      meta: { issues: name ? [{ path: "holder", message: name }] : [] },
    });
  if (!holder.userId) {
    if (!held.contact) return letGo();
    return account && held.contact.memberId === account ? holder : taken(held.contact.name);
  }
  const members = await careGroupMemberModel.list({
    ...system(tx),
    filter: {
      groupId: { type: "eq", value: series.groupId },
      userId: { type: "eq", value: holder.userId },
    },
  });
  if (isError(members)) return members;
  if (!members.data.length) return letGo();
  if (holder.userId === account) return holder;
  const user = await userModel.getById(holder.userId, { ...ctx, tx });
  if (isError(user)) return user;
  return taken(user?.name);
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
      data: {
        id,
        groupId: series.groupId,
        seriesId: series.id,
        role: parsed.role,
        userId: null,
        contactId: null,
      },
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
    if (!isNeed(row)) return wrongRow();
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
 * Put a member on a role on every visit of a series, as their standing claim:
 * the actor themselves (any member, whatever their role), or another member
 * (writers), or a saved person of the group (writers). The series is locked first, against other takes and unmarks, then
 * the named member's membership (or the person's row) held, then everything that decides is read. The
 * series must need the role, and nobody else hold it (`taken`, naming them);
 * one already theirs (a replay, or held as the saved person linked to them) is returned as it is. Someone who isn't in the
 * group, or isn't a live person of it, is `notMember`.
 */
export const putOnEveryVisit = (ctx: ServiceContext, input: RoleOn & SeriesRoleHolder) =>
  withTransaction(async (tx) => {
    const actor = ctx.authUser?.id.toLowerCase();
    if (!actor) return rejectError(ctx.authUser);
    const { id: given, groupId: inGroup, seriesId: onSeries, role: as } = input;
    const who = namedBy(input);
    const { userId, contactId } = who;
    const parsed = parse({ id: given, groupId: inGroup, seriesId: onSeries, role: as, ...who });
    if (isError(parsed)) return parsed;
    if (!userId && !contactId) return wrongRow();
    const own = userId === actor;

    const series = await lockedSeries(ctx, tx, parsed.groupId, parsed.seriesId);
    if (isError(series)) return series;
    if (!own) {
      const actorRole = await careGroupMemberModel.getRole(series.groupId, actor, { tx });
      if (isError(actorRole)) return actorRole;
      if (!isWriterRole(actorRole)) return rejectError(ctx.authUser);
    }
    // Held after the series lock, as a visit's claim holds it after the event's.
    const held = userId ? await careGroupMemberModel.holdCurrentMember(series.groupId, userId, tx) : null;
    if (isError(held)) return held;
    const contact = contactId ? await holdContact(tx, series.groupId, contactId) : null;
    if (isError(contact)) return contact;
    if (!held && !contact)
      return own ? rejectError(ctx.authUser) : newError({ code: "seriesRoleService:notMember" });
    if (!fits(series, parsed.role)) return newError({ code: "seriesRoleService:wrongRole" });

    const id = seriesHolderRoleId(series.id, parsed.role, who);
    const existing = await rowOf(tx, id);
    if (isError(existing) || existing) return existing;
    const need = await needed(tx, series.id, parsed.role);
    if (isError(need)) return need;
    if (!need) return newError({ code: "seriesRoleService:notNeeded" });
    const room = await makeRoom(ctx, tx, series, parsed.role, who);
    if (room) return room;
    const row = { id, groupId: series.groupId, seriesId: series.id, role: parsed.role };
    if (own && held) return appointmentSeriesRoleModel.holderRow(row, held, tx);
    return appointmentSeriesRoleModel.create({ ...ctx, tx, data: { ...row, userId: held, contactId } });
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
    if (isNeed(row)) return wrongRow();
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
 * Whether `to` is the series a split ("This and later") of `from` made. A
 * device uploads a split as one write: the new series, then its roles, so the
 * copy must come in the write that created `to`. A write over the limit goes
 * op by op, each its own transaction: then `madeInUpload` (the caller saw
 * `to` written earlier in the same upload) and the actor must have created
 * `to` shortly before. `to` is `from`'s own kind and recipient, starting no
 * earlier; `from` is live, or deleted in that same write (a split at its
 * first visit; op by op, the delete comes after the copy). `"late"`: all of
 * that, but the actor made `to` before the window (`lateBy`).
 */
const splitOf = async (
  tx: Tx,
  { actorId, madeInUpload }: { actorId: string | null; madeInUpload: boolean },
  from: AppointmentSeries,
  to: AppointmentSeries,
) => {
  if (from.id === to.id || from.kind !== to.kind || from.recipientId !== to.recipientId) return false;
  if (to.startsOn < from.startsOn) return false;
  const made = await appointmentSeriesRoleModel.seriesWrittenInTx(to.id, actorId, tx);
  if (isError(made)) return made;
  const fresh = !!made?.created || (madeInUpload && !!made?.createdBy);
  if (!fresh && !(madeInUpload && made?.lateBy)) return false;
  const along = fresh || ("late" as const);
  if (!from.deletedAt) return along;
  const gone = await appointmentSeriesRoleModel.seriesWrittenInTx(from.id, actorId, tx);
  return isError(gone) ? gone : !!gone?.deleted && along;
};

/**
 * A split's copy of another member's, or a saved person's, standing claim onto the new series.
 * Writers only. Accepted only along a split (`splitOf`) of `fromSeriesId`, a
 * series in the group whose same role that member holds (else `notCopied`);
 * the new series must need the role and nobody else hold it there, as for a
 * take. A member who has left the group, or a person deleted since, is skipped (null, no row), so a stale
 * device's split still lands. A copy that passes all of that but whose split
 * was made before the window is refused `copyTooLate`, so a device can drop
 * just that copy and still show any other refusal. A copy already there (a replay) is returned as
 * it is. `madeInUpload`: the series was written earlier in the same upload,
 * op by op (a split over the write limit).
 */
export const copyHolder = (
  ctx: ServiceContext,
  {
    madeInUpload = false,
    ...input
  }: RoleOn & SeriesRoleHolder & { fromSeriesId: string; madeInUpload?: boolean },
) =>
  withTransaction(async (tx) => {
    const parsed = parse(input);
    if (isError(parsed)) return parsed;
    const { fromSeriesId } = parsed;
    const who = namedBy(parsed);
    const { userId, contactId } = who;
    if ((!userId && !contactId) || !fromSeriesId) return notCopied();

    const series = await lockedSeries(ctx, tx, parsed.groupId, parsed.seriesId);
    if (isError(series)) return series;
    if (!fits(series, parsed.role)) return newError({ code: "seriesRoleService:wrongRole" });
    const id = seriesHolderRoleId(series.id, parsed.role, who);
    const existing = await appointmentSeriesRoleModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;

    const from = await appointmentSeriesModel.getById(fromSeriesId, { ...system(tx), includeDeleted: true });
    if (isError(from)) return from;
    if (!from || from.groupId !== series.groupId) return notCopied();
    const split = await splitOf(tx, { actorId: ctx.authUser?.id ?? null, madeInUpload }, from, series);
    if (isError(split)) return split;
    if (!split) return notCopied();
    const source = await rowOf(tx, seriesHolderRoleId(from.id, parsed.role, who));
    if (isError(source)) return source;
    if (!source) return notCopied();
    const held = userId ? await careGroupMemberModel.holdCurrentMember(series.groupId, userId, tx) : null;
    if (isError(held)) return held;
    const contact = contactId ? await holdContact(tx, series.groupId, contactId, { copied: true }) : null;
    if (isError(contact)) return contact;
    if (!held && !contact) {
      logSkip("seriesRoleService: a split's copy of a member who left, or a deleted person, was dropped", {
        actorId: ctx.authUser?.id,
        groupId: series.groupId,
        recordId: id,
      });
      return null;
    }

    const need = await needed(tx, series.id, parsed.role);
    if (isError(need)) return need;
    if (!need) return newError({ code: "seriesRoleService:notNeeded" });
    const room = await makeRoom(ctx, tx, series, parsed.role, who);
    if (room) return room;
    // Last, so a late copy refused anyway hears why; the refusal rolls back
    // any room made.
    if (split === "late") return copyTooLate();
    return appointmentSeriesRoleModel.create({
      ...ctx,
      tx,
      data: {
        id,
        groupId: series.groupId,
        seriesId: series.id,
        role: parsed.role,
        userId: held,
        contactId,
        fromSeriesId: from.id,
      },
    });
  }, ctx);

/** A visit as the fill reads it: a new entry's own row. */
export type FillableVisit = Pick<
  TimelineEntry,
  | "id"
  | "groupId"
  | "kind"
  | "details"
  | "createdBy"
  | "occurredAt"
  | "allDay"
  | "timeZone"
  | "seriesId"
  | "seriesDetached"
  | "cancelledAt"
  | "deletedAt"
>;

/** Whether a visit takes its series' roles: a live, upcoming event still on its series. */
const fillable = (visit: FillableVisit, now: Date) =>
  visit.kind === "event" &&
  !!visit.seriesId &&
  !visit.seriesDetached &&
  !visit.deletedAt &&
  !visit.cancelledAt &&
  !isPastVisit(
    { occurredAt: new Date(visit.occurredAt).toISOString(), allDay: visit.allDay },
    visit.timeZone,
    now,
  );

/**
 * Fill new visits from their series' roles, in `tx`: each need the series has
 * becomes the visit's need (`entryNeedId`), then each standing taker whose role
 * is still open on it (`openRoles`) is put on it (`entryPersonId`), a member's as
 * a claim. A taker who has left the group, or a person deleted since, is skipped. Only a live, upcoming event on a
 * live series and not detached is filled; a row already there stays, so
 * filling twice changes nothing. Written as the system: whoever wrote the
 * visit (the cron, or a device's upload) is often not the taker. Reads each
 * series' roles once; a batch with none costs one read.
 */
export const fillVisits = async (
  _ctx: ServiceContext,
  tx: Tx,
  visits: readonly FillableVisit[],
  now: Date = new Date(),
) => {
  const due = visits.filter((visit) => fillable(visit, now));
  if (!due.length) return null;
  const seriesIds = [...new Set(due.map((visit) => visit.seriesId!.toLowerCase()))];
  // Held before the roles are read: a need or take on one of them waits for this fill.
  const shared = await appointmentSeriesRoleModel.shareSeries(seriesIds, tx);
  if (shared) return shared;
  const rows = await appointmentSeriesRoleModel.list({
    ...system(tx),
    filter: { seriesId: { type: "inArray", value: seriesIds } },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });
  if (isError(rows) || !rows.data.length) return isError(rows) ? rows : null;
  // A deleted series keeps its roles; they fill nothing.
  const live = await appointmentSeriesModel.list({
    ...system(tx),
    filter: { id: { type: "inArray", value: [...new Set(rows.data.map((row) => row.seriesId))] } },
  });
  if (isError(live)) return live;
  const liveIds = new Set(live.data.map((series) => series.id));
  const bySeries = new Map<string, AppointmentSeriesRole[]>();
  for (const row of rows.data)
    if (liveIds.has(row.seriesId)) bySeries.set(row.seriesId, [...(bySeries.get(row.seriesId) ?? []), row]);

  const membersOf = new Map<string, ReadonlySet<string>>();
  const held: Held = { members: new Map(), contacts: new Map() };
  for (const visit of due) {
    const roles = bySeries.get(visit.seriesId!.toLowerCase());
    if (!roles) continue;
    const filled = await fillOne(tx, visit, roles, membersOf, held);
    if (filled) return filled;
  }
  return null;
};

/** `fillVisits` for one visit. */
export const fillVisit = (ctx: ServiceContext, tx: Tx, visit: FillableVisit, now?: Date) =>
  fillVisits(ctx, tx, [visit], now);

/** Who a fill has looked up and held so far: null for one who can't be put on a visit. */
type Held = { members: Map<string, HeldMember | null>; contacts: Map<string, Provider | null> };

/** One visit's fill (`fillVisits`): an error, else null. Members and holds are cached across visits. */
const fillOne = async (
  tx: Tx,
  visit: FillableVisit,
  roles: readonly AppointmentSeriesRole[],
  membersOf: Map<string, ReadonlySet<string>>,
  held: Held,
) => {
  const ctx = system(tx);
  const onVisit = { entryId: { type: "eq" as const, value: visit.id } };
  const needs = await timelineEntryNeedModel.list({ ...ctx, filter: onVisit });
  if (isError(needs)) return needs;
  const needed = needs.data.map(({ role }) => ({ role }));
  for (const { role } of roles.filter(isNeed)) {
    if (needed.some((one) => one.role === role)) continue;
    const id = entryNeedId(visit.id, role);
    const made = await timelineEntryNeedModel.create({
      ...ctx,
      data: { id, groupId: visit.groupId, entryId: visit.id, role },
    });
    if (isError(made)) return made;
    needed.push({ role });
  }

  const holders = roles.filter((row) => !isNeed(row));
  if (!holders.length) return null;
  let memberIds = membersOf.get(visit.groupId);
  if (!memberIds) {
    const members = await careGroupMemberModel.list({
      ...ctx,
      filter: { groupId: { type: "eq", value: visit.groupId } },
    });
    if (isError(members)) return members;
    memberIds = new Set(members.data.map((member) => member.userId));
    membersOf.set(visit.groupId, memberIds);
  }
  const links = await timelineEntryMemberModel.list({ ...ctx, filter: onVisit });
  if (isError(links)) return links;
  const people = await withContacts(tx, links.data);
  if (isError(people)) return people;
  for (const { role, userId, contactId } of holders) {
    if (userId && !memberIds.has(userId)) continue;
    if (!openRoles(visit, needed, people, memberIds).includes(role)) continue;
    let member: HeldMember | null = null;
    let contact: Provider | null = null;
    if (userId) {
      const key = `${visit.groupId}|${userId}`;
      if (!held.members.has(key)) {
        const hold = await careGroupMemberModel.holdCurrentMember(visit.groupId, userId, tx);
        if (isError(hold)) return hold;
        held.members.set(key, hold);
      }
      member = held.members.get(key) ?? null;
    } else if (contactId) {
      if (!held.contacts.has(contactId)) {
        const hold = await holdContact(tx, visit.groupId, contactId, { copied: true });
        if (isError(hold)) return hold;
        held.contacts.set(contactId, hold);
      }
      contact = held.contacts.get(contactId) ?? null;
    }
    const id = entryPersonId(visit.id, role, { userId: member, contactId: contact?.id });
    if (!id) continue;
    const made = await timelineEntryMemberModel.create({
      ...ctx,
      data: {
        id,
        groupId: visit.groupId,
        entryId: visit.id,
        role,
        userId: member,
        contactId: contact?.id ?? null,
        name: null,
        // Only a member can give back what they took.
        claimed: !!member,
      },
    });
    if (isError(made)) return made;
    if (!made) continue;
    const put = await withContact(tx, made);
    if (isError(put)) return put;
    people.push(put);
  }
  return null;
};
