import type { AccountHelpInput, StaffDeleteAccountInput } from "../db/schema";
import type { AppError } from "../errors";
import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { and, desc, eq } from "drizzle-orm";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  accountHelpZSchema,
  adminAuditLogSchema as audit,
  isStaff,
  staffDeleteAccountZSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { groupDirectoryModel, userModel } from "../models";
import * as accountDeletionService from "./accountDeletionService";
import * as adminAuditService from "./adminAuditService";
import { invalid } from "./invalid";
import * as recordsDeletionService from "./recordsDeletionService";
import { isDeadlock, retryOnDeadlock } from "./retryOnDeadlock";
import { auditActorId, staffRefusal } from "./staffAccess";

// Staff deletion (`users.delete`): an account, with or without the records its
// person added, and the records alone once the account is gone. One audited
// transaction each, with a reason: a returned error undoes all of it.
// `recordsToDelete` says beforehand what each group would lose.

/**
 * Run `fn` in a transaction, again if a deadlock undid it (a tick or a
 * rollup locks todos the other way; `retryOnDeadlock`). The last one is `tryAgain`.
 */
const runDeletion = async <T>(ctx: ServiceContext, fn: (tx: Tx) => Promise<T>): Promise<T | AppError> => {
  // Never inline in the caller's transaction: what a failure undoes is this savepoint.
  const res = await retryOnDeadlock(() => withTransaction(fn, { tx: ctx.tx }));
  return isDeadlock(res) ? newError({ code: "staffDeletionService:tryAgain", cause: res }) : res;
};

/** When `userId`'s account was deleted, and its id as the log has it. Null when it wasn't. */
const deletionOf = async (userId: string, tx?: Tx) => {
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ userId: audit.targetUserId, at: audit.createdAt })
        .from(audit)
        .where(and(eq(audit.action, "user.deleted"), eq(audit.targetUserId, userId)))
        .orderBy(desc(audit.createdAt))
        .limit(1),
    "staffDeletionService:db",
  );
  if (isError(rows)) return rows;
  const [row] = rows;
  return row?.userId ? { userId: row.userId, at: row.at } : null;
};

/** Delete `userId`'s records and record it, with the ids of the todos emptied, which the next run leaves alone. */
const recordsStep = async (
  tx: Tx,
  { userId, actorId, reason }: { userId: string; actorId: string | null; reason: string },
) => {
  const deleted = await recordsDeletionService.deleteRecordsOf(tx, { userId });
  if (isError(deleted)) return deleted;
  const audited = await adminAuditService.record(tx, {
    actorId,
    action: "user.recordsDeleted",
    targetUserId: userId,
    reason,
    changes: {
      entries: [deleted.entries, 0],
      todos: [deleted.todos, 0],
      emptied: [null, deleted.emptied],
    },
  });
  return isError(audited) ? audited : deleted;
};

/**
 * Admins (`users.delete`): delete someone's account, with a reason and its
 * email typed to confirm, and with `records` the entries and todos they
 * added, in every group. Refused: your own account, a staff one (its role is
 * read from the locked row), a wrong email, and the only owner of a shared
 * group (`accountDeletionService:lastOwner`, `meta.groups`). Everything is
 * locked before anything else of the account is read. Returns what went: the
 * id, and the records' counts or null.
 */
export const deleteAccount = async (ctx: ServiceContext, input: StaffDeleteAccountInput) => {
  const refused = staffRefusal(ctx, "users.delete");
  if (refused) return refused;
  const parsed = staffDeleteAccountZSchema.safeParse(input);
  if (!parsed.success) return invalid("accountAdmin:invalid", parsed.error);
  const { reason, confirmEmail, records } = parsed.data;
  const actorId = auditActorId(ctx);

  return runDeletion(ctx, async (tx) => {
    const account = await accountDeletionService.lockForDeletion(parsed.data.userId, tx);
    if (isError(account)) return account;
    const target = { userId: account.id, actorId, reason };
    if (account.id === actorId) return newError({ code: "accountAdmin:self" });
    if (isStaff([account.role])) return newError({ code: "staffDeletionService:staffAccount" });
    if (userModel.normalizeEmail(confirmEmail) !== userModel.normalizeEmail(account.email))
      return newError({ code: "staffDeletionService:wrongEmail" });

    const deleted = records ? await recordsStep(tx, target) : null;
    if (isError(deleted)) return deleted;
    const gone = await accountDeletionService.deleteAccount(tx, target);
    if (isError(gone)) return gone;
    return { userId: account.id, records: deleted };
  });
};

/**
 * Admins (`users.delete`): delete the entries and todos of someone whose
 * account is already deleted (else `notDeleted`), with a reason. Can be run
 * again. Returns the counts and the todos emptied.
 */
export const deleteRecords = async (ctx: ServiceContext, input: AccountHelpInput) => {
  const refused = staffRefusal(ctx, "users.delete");
  if (refused) return refused;
  const parsed = accountHelpZSchema.safeParse(input);
  if (!parsed.success) return invalid("accountAdmin:invalid", parsed.error);
  const { reason } = parsed.data;

  return runDeletion(ctx, async (tx) => {
    const locked = await accountDeletionService.lockRecordGroups(parsed.data.userId, tx);
    if (locked) return locked;
    const deletion = await deletionOf(parsed.data.userId, tx);
    if (isError(deletion)) return deletion;
    if (!deletion) return newError({ code: "staffDeletionService:notDeleted" });
    // The log's id: the records step compares ids as Postgres writes them.
    return recordsStep(tx, { userId: deletion.userId, actorId: auditActorId(ctx), reason });
  });
};

/** Admins (`users.delete`): when the account `userId` was deleted, or null when it wasn't. */
export const deletedAt = async (ctx: ServiceContext, { userId }: { userId: string }) => {
  const refused = staffRefusal(ctx, "users.delete");
  if (refused) return refused;
  const deletion = await deletionOf(userId, ctx.tx);
  if (isError(deletion)) return deletion;
  return deletion?.at ?? null;
};

/**
 * Admins (`users.delete`): what deleting `userId`'s records would take from
 * each group they're in, or have left with records there: how many entries
 * and, at most, todos; its other members; the owners to contact, never
 * `userId`; and whether the group goes whole with the account (`goesWhole`).
 * Works for a deleted account too. Counts and names only: it locks and
 * writes nothing, and like the groups list isn't audited.
 */
export const recordsToDelete = async (ctx: ServiceContext, { userId }: { userId: string }) => {
  const refused = staffRefusal(ctx, "users.delete");
  if (refused) return refused;
  return withTransaction(async (tx) => {
    const own = await accountDeletionService.standings(userId, tx);
    if (isError(own)) return own;
    const counts = await recordsDeletionService.countRecordsOf(tx, { userId });
    if (isError(counts)) return counts;
    const standing = new Map(own.map((group) => [group.groupId, group]));
    const groups = await groupDirectoryModel.listByIds(
      [...new Set([...standing.keys(), ...counts.keys()])],
      tx,
    );
    if (isError(groups)) return groups;
    return groups.map(({ memberCount, owners, ...group }) => {
      const mine = standing.get(group.id);
      return {
        ...group,
        isMember: !!mine,
        goesWhole: !!mine && !mine.shared,
        entries: counts.get(group.id)?.entries ?? 0,
        todos: counts.get(group.id)?.todos ?? 0,
        otherMembers: memberCount - (mine ? 1 : 0),
        owners: owners.filter((owner) => owner.id !== userId),
      };
    });
  }, ctx);
};
