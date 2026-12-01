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
import { userModel } from "../models";
import * as accountDeletionService from "./accountDeletionService";
import * as adminAuditService from "./adminAuditService";
import { invalid } from "./invalid";
import * as recordsDeletionService from "./recordsDeletionService";
import { auditActorId, staffRefusal } from "./staffAccess";

// Staff deletion (`users.delete`): an account, with or without the records its
// person added, and the records alone once the account is gone. One audited
// transaction each, with a reason: a returned error undoes all of it.

/** Postgres's own code for a deadlock, which the layers above wrap in codes of theirs. */
const isDeadlock = (res: unknown) => {
  for (let cause = res; cause instanceof Error; cause = cause.cause)
    if ((cause as { code?: unknown }).code === "40P01") return true;
  return false;
};

/**
 * Run `fn` in a transaction, once more if a deadlock undid it (a tick or a
 * rollup locks todos the other way). A second one is `tryAgain`.
 */
const runTwice = async <T>(ctx: ServiceContext, fn: (tx: Tx) => Promise<T>): Promise<T | AppError> => {
  // Never inline in the caller's transaction: what a failure undoes is this savepoint.
  const run = () => withTransaction(fn, { tx: ctx.tx });
  const first = await run();
  if (!isDeadlock(first)) return first;
  const second = await run();
  return isDeadlock(second) ? newError({ code: "staffDeletionService:tryAgain", cause: second }) : second;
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

  return runTwice(ctx, async (tx) => {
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

  return runTwice(ctx, async (tx) => {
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
