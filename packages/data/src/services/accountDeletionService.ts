import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { alias, union } from "drizzle-orm/pg-core";
import { OWNER_ROLES, SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupMemberSchema,
  careGroupSchema,
  isStaff,
  notificationOutboxSchema as outbox,
  userSchema,
  verificationSchema,
} from "../db/schema";
import { EMAIL_KEY_SQL } from "../db/schema/auth/emailKey";
import { isError, newError } from "../errors";
import { careGroupMemberModel, userModel } from "../models";
import { voidPendingLinks } from "./accountAdminService";
import * as adminAuditService from "./adminAuditService";
import { leaveSteps } from "./careGroupMemberService";
import { deleteGroup } from "./careGroupService";
import { groupDisplayName } from "./groupNames";
import { dropSignUpUses } from "./linkSignUpUses";

// Deleting an account: `deleteAccount` is the only code that does it, for the
// person themselves (`remove`) and for staff. Server work, as the system, in
// one transaction; Google is told after commit and never blocks. The evidence
// (consent, legal acceptance, the audit log) stays, by bare id.

/** A shared group the account is the only owner of: handed over or deleted first. */
export type DeletionBlocker = { id: string; name: string };

const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "accountDeletionService:db");

const m = careGroupMemberSchema;
const other = alias(careGroupMemberSchema, "other_member");

/** Each group of `userId`'s: whether anyone else is in it, and whether they're its only owner. */
const standings = async (userId: string, tx?: Tx) =>
  dbFails(() =>
    txOrDb(tx)
      .select({
        groupId: m.groupId,
        shared: sql<boolean>`count(${other.id}) > 0`,
        onlyOwner: sql<boolean>`${inArray(m.role, [...OWNER_ROLES])}
          AND count(${other.id}) FILTER (WHERE ${inArray(other.role, [...OWNER_ROLES])}) = 0`,
      })
      .from(m)
      .leftJoin(other, and(eq(other.groupId, m.groupId), ne(other.userId, m.userId)))
      .where(eq(m.userId, userId))
      .groupBy(m.id)
      .orderBy(m.groupId),
  );

type Standing = { groupId: string; shared: boolean; onlyOwner: boolean };

/** The shared groups among `groups` with no other owner, named as their members see them. */
const blockersAmong = async (groups: readonly Standing[], tx?: Tx) => {
  const blockers: DeletionBlocker[] = [];
  for (const { groupId, shared, onlyOwner } of groups) {
    if (!shared || !onlyOwner) continue;
    const name = await groupDisplayName(groupId, tx);
    if (isError(name)) return name;
    blockers.push({ id: groupId, name });
  }
  return blockers;
};

/**
 * What stops the actor deleting their account: the groups with other members
 * where they're the only owner. Each is handed over or deleted first.
 */
export const blockers = async (ctx: ServiceContext) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const groups = await standings(ctx.authUser.id, ctx.tx);
  if (isError(groups)) return groups;
  return blockersAmong(groups, ctx.tx);
};

/** The account's row, locked until the transaction ends. */
const lockAccount = async (userId: string, tx: Tx) => {
  const rows = await dbFails(() =>
    tx
      .select({
        id: userSchema.id,
        email: userSchema.email,
        emailKey: userSchema.emailKey,
        role: userSchema.role,
      })
      .from(userSchema)
      .where(eq(userSchema.id, userId))
      .for("update"),
  );
  if (isError(rows)) return rows;
  return rows[0] ?? newError({ code: "accountDeletionService:notFound" });
};

const invite = careGroupInviteSchema;
const request = careGroupJoinRequestSchema;

/** The groups the deletion writes in: theirs, and those with an invite or a join request that names them. */
const touchedGroups = ({ id, emailKey }: { id: string; emailKey: string }, tx: Tx) =>
  union(
    tx.select({ id: m.groupId }).from(m).where(eq(m.userId, id)),
    tx
      .select({ id: invite.groupId })
      .from(invite)
      .where(
        or(
          eq(EMAIL_KEY_SQL(invite.email), emailKey),
          eq(invite.acceptedBy, id),
          eq(invite.consentAttestedBy, id),
        ),
      ),
    tx
      .select({ id: request.groupId })
      .from(request)
      .where(or(eq(request.userId, id), eq(request.decidedBy, id))),
  );

/**
 * Lock what the deletion reads and changes, in one order for every caller:
 * the account (no membership of theirs can start while it's held), the groups
 * it writes in by id, then the memberships by id. Invites, join requests and
 * mail come after these, so whatever joins someone to a group holds the
 * accounts, then the group, before those (`lockForJoin`).
 *
 * Two deletions that meet on an invite, a request or its mail meet on the
 * group first, and so does a deletion of that group: one waits for the other.
 * Their own groups are held `FOR UPDATE` (none gains a member), another's only
 * `FOR NO KEY UPDATE`, which its members' writes and joins pass. One at a
 * time, so each gets its own strength in the one id order.
 */
const lockAll = async (userId: string, tx: Tx) => {
  const account = await lockAccount(userId, tx);
  if (isError(account)) return account;
  const own = inArray(careGroupSchema.id, tx.select({ id: m.groupId }).from(m).where(eq(m.userId, userId)));
  const groups = await dbFails(async () => {
    const touched = await tx
      .select({ id: careGroupSchema.id, own: sql<boolean>`${own}` })
      .from(careGroupSchema)
      .where(inArray(careGroupSchema.id, touchedGroups(account, tx)))
      .orderBy(careGroupSchema.id);
    for (const group of touched)
      await tx
        .select({ id: careGroupSchema.id })
        .from(careGroupSchema)
        .where(eq(careGroupSchema.id, group.id))
        .for(group.own ? "update" : "no key update");
    return touched.filter((group) => group.own);
  });
  if (isError(groups)) return groups;
  const members = await careGroupMemberModel.lockForAccount(
    userId,
    groups.map((group) => group.id),
    tx,
  );
  if (isError(members)) return members;
  return account;
};

/**
 * The mail to the account's inbox, emptied of the address and what it said;
 * what was still to go (or being sent, which a failed send would retry) is
 * skipped. An error text that names an address goes too.
 */
const emptyMail = (emailKey: string, tx: Tx) => {
  const waiting = inArray(outbox.status, ["pending", "sending"]);
  return dbFails(() =>
    tx
      .update(outbox)
      .set({
        recipient: "",
        subject: "",
        html: "",
        text: "",
        lastError: sql`CASE WHEN ${waiting} THEN 'accountDeleted'
          WHEN position('@' IN ${outbox.lastError}) > 0 THEN NULL ELSE ${outbox.lastError} END`,
        // The purge goes by `sent_at`, so a skipped row needs one.
        sentAt: sql`CASE WHEN ${waiting} THEN now() ELSE ${outbox.sentAt} END`,
        status: sql`CASE WHEN ${waiting} THEN 'skipped' ELSE ${outbox.status} END`,
        updatedBy: SYSTEM_USER.id,
        updatedAt: sql`now()`,
      })
      .where(eq(EMAIL_KEY_SQL(outbox.recipient), emailKey)),
  );
};

/** What's kept by the account's address rather than its id, so nothing cascades it: invites, mail, pending links and codes. */
const clearAddress = async (account: { id: string; email: string; emailKey: string }, tx: Tx) => {
  const invites = await dbFails(() =>
    tx.delete(careGroupInviteSchema).where(eq(EMAIL_KEY_SQL(careGroupInviteSchema.email), account.emailKey)),
  );
  if (isError(invites)) return invites;
  const mail = await emptyMail(account.emailKey, tx);
  if (isError(mail)) return mail;
  const links = await voidPendingLinks(tx, account);
  if (isError(links)) return links;
  // Two-factor challenges hold the account's id, its other codes the address.
  const codes = await dbFails(() =>
    tx.delete(verificationSchema).where(
      or(
        eq(verificationSchema.value, account.id),
        inArray(
          verificationSchema.identifier,
          ["email-verification", "forget-password"].map((kind) => `${kind}-otp-${account.email}`),
        ),
      ),
    ),
  );
  if (isError(codes)) return codes;
  const uses = await dbFails(() => dropSignUpUses(tx, account.email));
  return isError(uses) ? uses : null;
};

/**
 * Delete `userId`'s account inside `tx` (from `withTransaction`; an error
 * means the caller rolls it back). Everything is locked, then the blockers
 * are read again: a group they're the only owner of, with others in it, is
 * `lastOwner` (`meta.groups`). A group only they are in goes whole; a shared
 * one they leave, its records staying without them and their open todos
 * unassigned. Then the invites and mail to their address, the audit entry
 * (the actor, the bare id, staff's reason), and the account row, which takes
 * its sessions, sign-in methods, contacts and preferences with it. The
 * caller has checked who may.
 */
export const deleteAccount = async (
  tx: Tx,
  { userId, actorId, reason }: { userId: string; actorId: string | null; reason?: string | null },
) => {
  const account = await lockAll(userId, tx);
  if (isError(account)) return account;
  const groups = await standings(userId, tx);
  if (isError(groups)) return groups;
  const blocking = await blockersAmong(groups, tx);
  if (isError(blocking)) return blocking;
  if (blocking.length)
    return newError({ code: "accountDeletionService:lastOwner", meta: { groups: blocking } });

  for (const { groupId, shared } of groups) {
    if (!shared) {
      const deleted = await deleteGroup(tx, { groupId, actorId });
      if (isError(deleted)) return deleted;
      continue;
    }
    const removed = await careGroupMemberModel.remove({
      authUser: SYSTEM_USER,
      tx,
      filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
    });
    if (isError(removed)) return removed;
    // Before the account row goes: its cascade would take the Google connection, and the token to revoke.
    const left = await leaveSteps(tx, { groupId, userId, keepName: false });
    if (left) return left;
  }

  const cleared = await clearAddress(account, tx);
  if (cleared) return cleared;
  const audited = await adminAuditService.record(tx, {
    actorId,
    action: "user.deleted",
    targetUserId: userId,
    reason,
  });
  if (isError(audited)) return audited;
  const removed = await userModel.remove({
    authUser: SYSTEM_USER,
    tx,
    filter: { id: { type: "eq", value: userId } },
  });
  if (isError(removed)) return removed;
  return { userId };
};

/**
 * The actor deletes their own account, typing its email to confirm
 * (`wrongEmail` otherwise). A staff account is refused (`staffAccount`): its
 * role is read from the locked row, not the session.
 */
export const remove = (ctx: ServiceContext, { confirmEmail }: { confirmEmail: string }) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const account = await lockAccount(ctx.authUser.id, tx);
    if (isError(account)) return account;
    if (userModel.normalizeEmail(confirmEmail) !== userModel.normalizeEmail(account.email))
      return newError({ code: "accountDeletionService:wrongEmail" });
    if (isStaff([account.role])) return newError({ code: "accountDeletionService:staffAccount" });
    return deleteAccount(tx, { userId: account.id, actorId: account.id });
  }, ctx);
