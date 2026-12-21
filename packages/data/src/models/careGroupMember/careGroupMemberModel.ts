import type { CareGroupMember, Tx } from "../../db";
import type { HeldMember } from "./types";

import { and, eq, exists, inArray, max, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { GROUP_MANAGER_ROLES } from "../../constants";
import { dbMayFail, txOrDb } from "../../db";
import { careGroupMemberSchema, careGroupSchema, sessionSchema, userSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "careGroupMemberSchema";

export const dbToModel = (row: CareGroupMember) => row;

const base = baseModel.getFunctions({ schemaName, dbToModel });

// Writes go through careGroupMemberService, which adds the owner rules.
export const { create, get, getById, list, remove, update, upsert } = base;

// ---------------------------------------------------------------------------
// Unscoped helpers for services. They skip RBAC, so services must only use
// them for facts the actor is entitled to (their own role, owner counts
// inside a scoped operation), never to return rows to the caller.
// ---------------------------------------------------------------------------

/** `userId`'s role in `groupId`, or null when they aren't a member. */
export const getRole = async (groupId: string, userId: string, opts: { tx?: Tx } = {}) => {
  const res = await dbMayFail(
    () =>
      txOrDb(opts.tx)
        .select({ role: careGroupMemberSchema.role })
        .from(careGroupMemberSchema)
        .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, userId)))
        .limit(1),
    "careGroupMemberModel:getRole",
  );
  if (isError(res)) return res;
  return res[0]?.role ?? null;
};

const m = careGroupMemberSchema;
const changeTarget = alias(careGroupMemberSchema, "change_target");

/**
 * The membership locks as unrun queries, each `FOR UPDATE` in id order (the
 * lock order, below). The helpers run them; tests read their SQL.
 */
export const lockQueries = {
  owners: (groupId: string, tx: Tx) =>
    tx
      .select({ id: m.id })
      .from(m)
      .where(and(eq(m.groupId, groupId), eq(m.role, "owner")))
      .orderBy(m.id)
      .for("update"),
  forChange: (id: string, tx: Tx) =>
    tx
      .select({ id: m.id })
      .from(m)
      .where(
        or(
          eq(m.id, id),
          and(
            eq(m.role, "owner"),
            inArray(
              m.groupId,
              tx.select({ groupId: changeTarget.groupId }).from(changeTarget).where(eq(changeTarget.id, id)),
            ),
          ),
        ),
      )
      .orderBy(m.id)
      .for("update"),
  groupMembers: (groupId: string, tx: Tx) =>
    tx.select().from(m).where(eq(m.groupId, groupId)).orderBy(m.id).for("update"),
  forAccount: (userId: string, groupIds: readonly string[], tx: Tx) =>
    tx
      .select({ id: m.id })
      .from(m)
      .where(or(inArray(m.groupId, [...groupIds]), eq(m.userId, userId), eq(m.invitedBy, userId)))
      .orderBy(m.id)
      .for("update"),
};

/**
 * Lock the group's owner rows and return how many there are. Call inside a
 * transaction before demoting or removing an owner, so two concurrent
 * changes can't both remove "one of two" owners.
 */
export const lockOwners = async (groupId: string, tx: Tx) => {
  const res = await dbMayFail(() => lockQueries.owners(groupId, tx), "careGroupMemberModel:lockOwners");
  if (isError(res)) return res;
  return res.length;
};

// The lock order: every helper here that locks membership rows locks them in
// id order (`lockOwners`, `lockForChange`, `lockGroupMembers`,
// `lockForAccount`), so a role
// change and an emergency-list save on the same group wait on each other
// instead of deadlocking. A new lock on these rows orders by id too; callers
// that need another order sort the returned rows themselves.

/**
 * Lock membership `id` and its group's owner rows `FOR UPDATE`, in id order
 * (so two role changes in one group can't deadlock), before a service reads
 * the target's role. Returns nothing: the service re-reads the target in the
 * actor's scope once the locks are held, so it sees the committed role.
 */
export const lockForChange = async (id: string, tx: Tx) => {
  const res = await dbMayFail(() => lockQueries.forChange(id, tx), "careGroupMemberModel:lockForChange");
  return isError(res) ? res : null;
};

/**
 * Insert the first owner of a newly created group. This bypasses RBAC (no
 * one can manage the group yet), so only careGroupModel.create calls it, in
 * the same transaction as the group insert.
 */
export const insertFirstOwner = async (args: { groupId: string; userId: string; actorId: string; tx: Tx }) =>
  dbMayFail(
    () =>
      args.tx.insert(careGroupMemberSchema).values({
        groupId: args.groupId,
        userId: args.userId,
        role: "owner",
        createdBy: args.actorId,
        updatedBy: args.actorId,
      }),
    "careGroupMemberModel:insertFirstOwner",
  );

/**
 * Lock every membership in `groupId` and return them. For services that
 * rewrite the emergency list (ranks, the primary contact), inside the
 * transaction that changes it, after they've checked the actor's role.
 */
export const lockGroupMembers = async (groupId: string, tx: Tx) =>
  dbMayFail(() => lockQueries.groupMembers(groupId, tx), "careGroupMemberModel:lockGroupMembers");

/**
 * Lock the memberships deleting `userId`'s account reads or changes: every
 * one in `groupIds` (their groups), and those they let in anywhere, whose
 * `invited_by` empties with the account.
 */
export const lockForAccount = async (userId: string, groupIds: readonly string[], tx: Tx) =>
  dbMayFail(() => lockQueries.forAccount(userId, groupIds, tx), "careGroupMemberModel:lockForAccount");

/**
 * Hold the accounts a join writes (nulls skipped), then its group, `FOR KEY
 * SHARE`: what the rows' foreign keys take, taken before the invite's or
 * request's own lock and in the order an account's deletion locks (accounts,
 * groups, memberships, then invites and requests), so the two wait on each
 * other instead of deadlocking. The accounts are locked as given: the joiner
 * first, then who let them in. Returns the ids of those that still exist.
 */
export const lockForJoin = async (
  { userIds, groupId }: { userIds: readonly (string | null)[]; groupId?: string },
  tx: Tx,
) =>
  dbMayFail(async () => {
    const held: string[] = [];
    for (const id of new Set(userIds)) {
      if (!id) continue;
      const rows = await tx
        .select({ id: userSchema.id })
        .from(userSchema)
        .where(eq(userSchema.id, id))
        .for("key share");
      if (rows.length) held.push(id);
    }
    if (groupId)
      await tx
        .select({ id: careGroupSchema.id })
        .from(careGroupSchema)
        .where(eq(careGroupSchema.id, groupId))
        .for("key share");
    return held;
  }, "db:transaction");

/**
 * Hold `userId`'s membership of `groupId` `FOR KEY SHARE`, the weakest lock a
 * removal waits for, with the account and the group before it as a join does
 * (`lockForJoin`): what gives them something in the group takes their account's
 * and the group's locks after this, for its foreign keys. Nothing is held of a
 * membership that isn't there: the caller reads the role after.
 */
export const holdMember = async (groupId: string, userId: string, tx: Tx) => {
  const held = await lockForJoin({ userIds: [userId], groupId }, tx);
  if (isError(held)) return held;
  const res = await dbMayFail(
    () =>
      tx
        .select({ id: m.id })
        .from(m)
        .where(and(eq(m.groupId, groupId), eq(m.userId, userId)))
        .for("key share"),
    "careGroupMemberModel:holdMember",
  );
  return isError(res) ? res : null;
};

/**
 * Hold `userId`'s membership of `groupId` as `holdMember` does (the join locks,
 * then the row `FOR KEY SHARE`) and return their id as a `HeldMember` when the
 * row is there, null when they aren't a member. The one maker of the brand.
 */
export const holdCurrentMember = async (groupId: string, userId: string, tx: Tx) => {
  const held = await lockForJoin({ userIds: [userId], groupId }, tx);
  if (isError(held)) return held;
  const res = await dbMayFail(
    () =>
      tx
        .select({ id: m.id })
        .from(m)
        .where(and(eq(m.groupId, groupId), eq(m.userId, userId)))
        .for("key share"),
    "careGroupMemberModel:holdMember",
  );
  if (isError(res)) return res;
  return res.length ? (userId as HeldMember) : null;
};

/**
 * Hold `userId`'s membership of `groupId` `FOR SHARE`, so a change of their
 * role (or their removal) waits until the transaction ends; the caller reads
 * the role after. Called once the join's locks are held (`lockForJoin`), and
 * before any invite's or request's own lock. Nothing is held of a membership
 * that isn't there.
 */
export const holdRole = async (groupId: string, userId: string, tx: Tx) => {
  const res = await dbMayFail(
    () =>
      tx
        .select({ id: m.id })
        .from(m)
        .where(and(eq(m.groupId, groupId), eq(m.userId, userId)))
        .for("share"),
    "careGroupMemberModel:holdRole",
  );
  return isError(res) ? res : null;
};

/** Every membership of `userId`. Unscoped: for keeping their own shares in step. */
export const listForUser = async (userId: string, tx: Tx) =>
  dbMayFail(
    () => tx.select().from(careGroupMemberSchema).where(eq(careGroupMemberSchema.userId, userId)),
    "careGroupMemberModel:listForUser",
  );

const manager = alias(careGroupMemberSchema, "status_manager");

/**
 * Each member of `groupId` with whether their account's email is confirmed
 * and when their latest remaining session started (null when none is left).
 * Scoped in SQL: only an owner or admin of the group (`actorId`) gets rows;
 * `actorId` null is the system, which sees every group. Never the email.
 */
export const accountStatuses = async (groupId: string, actorId: string | null, opts: { tx?: Tx } = {}) => {
  const db = txOrDb(opts.tx);
  const actorManages =
    actorId === null
      ? undefined
      : exists(
          db
            .select({ one: sql`1` })
            .from(manager)
            .where(
              and(
                eq(manager.groupId, m.groupId),
                eq(manager.userId, actorId),
                inArray(manager.role, [...GROUP_MANAGER_ROLES]),
              ),
            ),
        );
  return dbMayFail(
    () =>
      db
        .select({
          userId: m.userId,
          emailVerified: userSchema.emailVerified,
          // The lasting date (B-3124: signing out deletes sessions), or a newer session's.
          lastSignInAt:
            sql<Date | null>`greatest(${userSchema.lastSignInAt}, ${max(sessionSchema.createdAt)})`.mapWith(
              (at: string | Date) => new Date(at),
            ),
        })
        .from(m)
        .innerJoin(userSchema, eq(userSchema.id, m.userId))
        .leftJoin(sessionSchema, eq(sessionSchema.userId, m.userId))
        .where(and(eq(m.groupId, groupId), actorManages))
        .groupBy(m.userId, userSchema.emailVerified, userSchema.lastSignInAt),
    "careGroupMemberModel:accountStatuses",
  );
};
