import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { GROUP_MANAGER_ROLES, isManagerRole } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  appRoleZSchema,
  careGroupMemberSchema as member,
  careGroupSchema as careGroup,
  careRecipientSchema as recipient,
  newCareGroupZSchema,
  registeredAppGroupSchema as appGroup,
  registeredAppMemberSchema as appMember,
  registeredAppSchema as app,
  resolveNewCareGroup,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { isSystemUser } from "../permissions";
import { create as createCareGroup } from "./careGroupService";
import { defaultLimit as groupLimitDefault } from "./groupLimitService";
import { invalid } from "./invalid";

// Care groups as a registered app sees them, and the roles people have there.
// The tables are the system's only: this service is the one way to them, and
// its reads are its own queries, naming their columns.
//
// A person's role in an app for a group where the app is on (and the app
// itself isn't disabled): `owner` or `admin` when that is their membership's
// role, else their `registered_app_member` role, else none. None means the
// group doesn't exist for them in that app: every call answers `notFound`,
// never "not allowed". Of the recipient an app gets only the name, preferred
// name and time zone; of people never an email.
//
// `managed`, `turnOn` and `turnOff` are for Caretook's own page: they go by
// the person's membership, never by an app role.

const QUERY = "appGroupService:query" as const;
const notFound = () => newError({ code: "appGroupService:notFound" });
const managersOnly = () => newError({ code: "appGroupService:managersOnly" });
const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, QUERY);

/** A person's role in an app: `owner`, `admin` or the app's own word. */
export type AppRole = string;

/** A group as an app sees it. */
export type AppGroupView = {
  id: string;
  name: string;
  role: AppRole;
  recipient: { name: string; preferredName: string | null; timeZone: string } | null;
};

/** Someone in a group as an app sees them; `caretookRole` only for owners and admins. */
export type AppGroupPerson = {
  id: string;
  name: string | null;
  image: string | null;
  role: AppRole | null;
  caretookRole?: GroupRoleName | null;
};

const MANAGERS = [...GROUP_MANAGER_ROLES];

/** The role a membership's role and an app role make: a manager's membership wins. */
const resolveRole = (caretookRole: GroupRoleName | null, appRole: string | null): AppRole | null =>
  caretookRole && isManagerRole(caretookRole) ? caretookRole : appRole;

/** Joins that put `userId`'s membership and app role beside each app group row. */
const theirMembership = (userId: string) =>
  and(eq(member.groupId, appGroup.groupId), eq(member.userId, userId));
const theirAppRole = (userId: string) =>
  and(
    eq(appMember.appId, appGroup.appId),
    eq(appMember.groupId, appGroup.groupId),
    eq(appMember.userId, userId),
  );
const liveApp = and(eq(app.id, appGroup.appId), isNull(app.disabledAt));
/** The app is on for the group, and the person has a role in it there. */
const inReach = (appId: string) =>
  and(
    eq(appGroup.appId, appId),
    isNull(appGroup.turnedOffAt),
    or(inArray(member.role, MANAGERS), isNotNull(appMember.id)),
  );

/**
 * `userId`'s role in app `appId` for `groupId`, with their membership's role
 * (`caretookRole`, null when they have none); null when the group is out of
 * their reach there.
 */
export const roleIn = async (appId: string, groupId: string, userId: string, tx?: Tx) => {
  const rows = await dbFails(() =>
    txOrDb(tx)
      .select({ caretookRole: member.role, appRole: appMember.role })
      .from(appGroup)
      .innerJoin(app, liveApp)
      .leftJoin(member, theirMembership(userId))
      .leftJoin(appMember, theirAppRole(userId))
      .where(and(inReach(appId), eq(appGroup.groupId, groupId)))
      .limit(1),
  );
  if (isError(rows)) return rows;
  const [row] = rows;
  const role = row ? resolveRole(row.caretookRole, row.appRole) : null;
  return row && role ? { role, caretookRole: row.caretookRole } : null;
};

/** The acting person's id, or `notFound` for no one (and the system: it has no role in an app). */
const personOf = (ctx: ServiceContext) =>
  ctx.authUser && !isSystemUser(ctx.authUser) ? ctx.authUser.id : null;

/** Whether app `appId` exists and isn't disabled. */
const appIsLive = async (appId: string, tx?: Tx) => {
  const rows = await dbFails(() =>
    txOrDb(tx)
      .select({ id: app.id })
      .from(app)
      .where(and(eq(app.id, appId), isNull(app.disabledAt))),
  );
  return isError(rows) ? rows : rows.length > 0;
};

const groupColumns = {
  id: careGroup.id,
  name: careGroup.name,
  recipientName: recipient.name,
  preferredName: recipient.preferredName,
  timeZone: recipient.timeZone,
};

type GroupRow = {
  id: string;
  name: string;
  recipientName: string | null;
  preferredName: string | null;
  timeZone: string | null;
};

const viewOf = (row: GroupRow, role: AppRole): AppGroupView => ({
  id: row.id,
  name: row.name,
  role,
  recipient:
    row.recipientName !== null && row.timeZone !== null
      ? { name: row.recipientName, preferredName: row.preferredName, timeZone: row.timeZone }
      : null,
});

/** The groups app `appId` shows the actor, each with their role there, by name. */
export const list = async (ctx: ServiceContext, { appId }: { appId: string }) => {
  const userId = personOf(ctx);
  if (!userId) return [];
  const rows = await dbFails(() =>
    txOrDb(ctx.tx)
      .select({ ...groupColumns, caretookRole: member.role, appRole: appMember.role })
      .from(appGroup)
      .innerJoin(app, liveApp)
      .innerJoin(careGroup, eq(careGroup.id, appGroup.groupId))
      .leftJoin(recipient, eq(recipient.groupId, appGroup.groupId))
      .leftJoin(member, theirMembership(userId))
      .leftJoin(appMember, theirAppRole(userId))
      .where(inReach(appId))
      .orderBy(asc(careGroup.name), asc(careGroup.id)),
  );
  if (isError(rows)) return rows;
  return rows.flatMap((row) => {
    const role = resolveRole(row.caretookRole, row.appRole);
    return role ? [viewOf(row, role)] : [];
  });
};

/** One group as app `appId` shows it to the actor, or `notFound`. */
export const get = async (ctx: ServiceContext, { appId, groupId }: { appId: string; groupId: string }) => {
  const userId = personOf(ctx);
  if (!userId) return notFound();
  const reach = await roleIn(appId, groupId, userId, ctx.tx);
  if (isError(reach)) return reach;
  if (!reach) return notFound();
  const rows = await dbFails(() =>
    txOrDb(ctx.tx)
      .select(groupColumns)
      .from(careGroup)
      .leftJoin(recipient, eq(recipient.groupId, careGroup.id))
      .where(eq(careGroup.id, groupId)),
  );
  if (isError(rows)) return rows;
  const [row] = rows;
  return row ? viewOf(row, reach.role) : notFound();
};

/**
 * The people in a group as app `appId` shows them to the actor. Owners and
 * admins see everyone in the group, each with their role in this app (or
 * none) and their `caretookRole`; anyone else sees only the people with a
 * role in this app, and no `caretookRole`. By name; never an email.
 */
export const members = async (
  ctx: ServiceContext,
  { appId, groupId }: { appId: string; groupId: string },
) => {
  const userId = personOf(ctx);
  if (!userId) return notFound();
  const reach = await roleIn(appId, groupId, userId, ctx.tx);
  if (isError(reach)) return reach;
  if (!reach) return notFound();
  const manager = isManagerRole(reach.caretookRole);

  const db = txOrDb(ctx.tx);
  const memberships = await dbFails(() =>
    db
      .select({ id: userSchema.id, name: userSchema.name, image: userSchema.image, role: member.role })
      .from(member)
      .innerJoin(userSchema, eq(userSchema.id, member.userId))
      .where(and(eq(member.groupId, groupId), manager ? undefined : inArray(member.role, MANAGERS))),
  );
  if (isError(memberships)) return memberships;
  const appRoles = await dbFails(() =>
    db
      .select({ id: userSchema.id, name: userSchema.name, image: userSchema.image, role: appMember.role })
      .from(appMember)
      .innerJoin(userSchema, eq(userSchema.id, appMember.userId))
      .where(and(eq(appMember.appId, appId), eq(appMember.groupId, groupId))),
  );
  if (isError(appRoles)) return appRoles;

  const people = new Map<string, AppGroupPerson>();
  const appRoleOf = new Map(appRoles.map((row) => [row.id, row.role]));
  for (const row of memberships) {
    const role = resolveRole(row.role, appRoleOf.get(row.id) ?? null);
    people.set(row.id, {
      id: row.id,
      name: row.name,
      image: row.image,
      role,
      ...(manager ? { caretookRole: row.role } : {}),
    });
  }
  for (const row of appRoles) {
    if (people.has(row.id)) continue;
    people.set(row.id, {
      id: row.id,
      name: row.name,
      image: row.image,
      role: row.role,
      ...(manager ? { caretookRole: null } : {}),
    });
  }
  return [...people.values()]
    .filter((person) => manager || person.role !== null)
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "") || a.id.localeCompare(b.id));
};

/**
 * Start a care group from app `appId`: made by `careGroupService.create` as
 * the actor (their limit of started groups and the group's defaults apply;
 * they're its owner), with the app turned on for it, all or nothing. Input as
 * Caretook's own form takes it (`newCareGroupZSchema`).
 */
export const start = async (ctx: ServiceContext, { appId, group }: { appId: string; group: unknown }) => {
  const userId = personOf(ctx);
  if (!userId) return notFound();
  const parsed = newCareGroupZSchema.safeParse(group);
  if (!parsed.success) return invalid("appGroupService:invalid", parsed.error);
  const live = await appIsLive(appId, ctx.tx);
  if (isError(live)) return live;
  if (!live) return notFound();
  // Read before the transaction opens (B-1036): `careGroupService.create`
  // reads it again inside, from the warm cache.
  await groupLimitDefault();
  return withTransaction(async (tx) => {
    const made = await createCareGroup({ authUser: ctx.authUser, tx }, resolveNewCareGroup(parsed.data));
    if (isError(made)) return made;
    const { group: created } = made;
    if (!created) return newError({ code: QUERY });
    const on = await dbFails(() =>
      tx.insert(appGroup).values({
        appId,
        groupId: created.id,
        turnedOnBy: userId,
        createdBy: userId,
        updatedBy: userId,
      }),
    );
    if (isError(on)) return on;
    return get({ authUser: ctx.authUser, tx }, { appId, groupId: created.id });
  }, ctx);
};

/**
 * Lock the memberships of `userIds` in `groupId` `FOR SHARE`, in id order (as
 * every lock on them is), so no role change or removal of theirs runs until
 * this transaction ends: what `roleIn` reads next holds.
 */
const holdMemberships = (tx: Tx, groupId: string, userIds: string[]) =>
  dbFails(() =>
    tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.groupId, groupId), inArray(member.userId, userIds)))
      .orderBy(asc(member.id))
      .for("share"),
  );

type RoleTarget = { appId: string; groupId: string; userId: string };

/**
 * In `tx`: the actor may change `target`'s role in the app (they're an owner
 * or admin there; the target is in the group, in Caretook or the app, and
 * isn't an owner or admin). Null when they may.
 */
const roleChangeRefusal = async (tx: Tx, actorId: string, target: RoleTarget) => {
  const held = await holdMemberships(tx, target.groupId, [actorId, target.userId]);
  if (isError(held)) return held;
  const actor = await roleIn(target.appId, target.groupId, actorId, tx);
  if (isError(actor)) return actor;
  if (!actor) return notFound();
  if (!isManagerRole(actor.caretookRole)) return managersOnly();

  const rows = await dbFails(() =>
    tx
      .select({ caretookRole: member.role, appRole: appMember.role })
      .from(appGroup)
      .leftJoin(member, theirMembership(target.userId))
      .leftJoin(appMember, theirAppRole(target.userId))
      .where(and(eq(appGroup.appId, target.appId), eq(appGroup.groupId, target.groupId))),
  );
  if (isError(rows)) return rows;
  const [row] = rows;
  if (!row || (!row.caretookRole && !row.appRole)) return notFound();
  if (isManagerRole(row.caretookRole)) return newError({ code: "appGroupService:managedInCaretook" });
  return null;
};

/**
 * Give `userId` the role `role` in app `appId` for `groupId`, or change it.
 * Owners and admins only; the person must be in the group already, in
 * Caretook or the app; an owner's or admin's role is Caretook's
 * (`managedInCaretook`).
 */
export const setRole = async (ctx: ServiceContext, input: RoleTarget & { role: unknown }) => {
  const actorId = personOf(ctx);
  if (!actorId) return notFound();
  const role = appRoleZSchema.safeParse(input.role);
  if (!role.success) return invalid("appGroupService:invalid", role.error);
  const { appId, groupId, userId } = input;
  return withTransaction(async (tx) => {
    const refused = await roleChangeRefusal(tx, actorId, { appId, groupId, userId });
    if (refused) return refused;
    const set = await dbFails(() =>
      tx
        .insert(appMember)
        .values({
          appId,
          groupId,
          userId,
          role: role.data,
          givenBy: actorId,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .onConflictDoUpdate({
          target: [appMember.appId, appMember.groupId, appMember.userId],
          set: { role: role.data, givenBy: actorId, updatedBy: actorId, updatedAt: sql`now()` },
        }),
    );
    if (isError(set)) return set;
    return { id: userId, role: role.data };
  }, ctx);
};

/** Take away `userId`'s role in app `appId` for `groupId`, as `setRole` may. */
export const removeRole = async (ctx: ServiceContext, input: RoleTarget) => {
  const actorId = personOf(ctx);
  if (!actorId) return notFound();
  const { appId, groupId, userId } = input;
  return withTransaction(async (tx) => {
    const refused = await roleChangeRefusal(tx, actorId, { appId, groupId, userId });
    if (refused) return refused;
    const removed = await dbFails(() =>
      tx
        .delete(appMember)
        .where(and(eq(appMember.appId, appId), eq(appMember.groupId, groupId), eq(appMember.userId, userId))),
    );
    if (isError(removed)) return removed;
    return { id: userId, role: null };
  }, ctx);
};

/**
 * The groups the actor owns or administers, each with app `appId` on or off
 * there, by name: for Caretook's own page.
 */
export const managed = async (ctx: ServiceContext, { appId }: { appId: string }) => {
  const userId = personOf(ctx);
  if (!userId) return notFound();
  const live = await appIsLive(appId, ctx.tx);
  if (isError(live)) return live;
  if (!live) return notFound();
  const rows = await dbFails(() =>
    txOrDb(ctx.tx)
      .select({
        id: careGroup.id,
        name: careGroup.name,
        on: sql<boolean>`${appGroup.id} IS NOT NULL AND ${appGroup.turnedOffAt} IS NULL`,
      })
      .from(member)
      .innerJoin(careGroup, eq(careGroup.id, member.groupId))
      .leftJoin(appGroup, and(eq(appGroup.groupId, member.groupId), eq(appGroup.appId, appId)))
      .where(and(eq(member.userId, userId), inArray(member.role, MANAGERS)))
      .orderBy(asc(careGroup.name), asc(careGroup.id)),
  );
  return isError(rows) ? rows : rows.map((row) => ({ ...row, on: Boolean(row.on) }));
};

/**
 * Turn app `appId` on or off for `groupId`, as one of its owners or admins
 * (else `managersOnly`; not a member: `notFound`). Off keeps the roles and
 * hides the group from the app at once; on again brings them back.
 */
const turn = async (
  ctx: ServiceContext,
  { appId, groupId }: { appId: string; groupId: string },
  on: boolean,
) => {
  const userId = personOf(ctx);
  if (!userId) return notFound();
  const live = await appIsLive(appId, ctx.tx);
  if (isError(live)) return live;
  if (!live) return notFound();
  return withTransaction(async (tx) => {
    const held = await holdMemberships(tx, groupId, [userId]);
    if (isError(held)) return held;
    const roles = await dbFails(() =>
      tx
        .select({ role: member.role })
        .from(member)
        .where(and(eq(member.groupId, groupId), eq(member.userId, userId))),
    );
    if (isError(roles)) return roles;
    const [membership] = roles;
    if (!membership) return notFound();
    if (!isManagerRole(membership.role)) return managersOnly();

    const changed = await dbFails(() =>
      on
        ? tx
            .insert(appGroup)
            .values({ appId, groupId, turnedOnBy: userId, createdBy: userId, updatedBy: userId })
            .onConflictDoUpdate({
              target: [appGroup.appId, appGroup.groupId],
              set: { turnedOffAt: null, turnedOnBy: userId, updatedBy: userId, updatedAt: sql`now()` },
              setWhere: isNotNull(appGroup.turnedOffAt),
            })
        : tx
            .update(appGroup)
            .set({ turnedOffAt: sql`now()`, updatedBy: userId, updatedAt: sql`now()` })
            .where(
              and(eq(appGroup.appId, appId), eq(appGroup.groupId, groupId), isNull(appGroup.turnedOffAt)),
            ),
    );
    if (isError(changed)) return changed;
    return { id: groupId, on };
  }, ctx);
};

export const turnOn = (ctx: ServiceContext, target: { appId: string; groupId: string }) =>
  turn(ctx, target, true);
export const turnOff = (ctx: ServiceContext, target: { appId: string; groupId: string }) =>
  turn(ctx, target, false);
