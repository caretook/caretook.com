import type { SQL } from "drizzle-orm";
import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { AccountMailUser } from "./accountAdminService";

import { and, eq } from "drizzle-orm";
import { isStaff } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import { markerMismatch, readMarker } from "../db/environmentMarker";
import { passkeySchema, sessionSchema, userSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { userModel } from "../models";
import * as adminAuditService from "./adminAuditService";
import { endAppSignIns, revokeAssistantsForUser } from "./connectorGrantService";
import { signOutEverywhere } from "./signOutEverywhere";

export const schemaName = userModel.schemaName;

// `pnpm admin:remove-passkeys <email> --reason "…"`: the way back for a staff
// member who lost their passkey, which /admin asks for. Runs as the system on
// the server only (no procedure calls it), through `removeStaffPasskeys` in
// @caretook/notifications, which mails the notice.

/** Queues the notice to the account, in the same transaction. */
export type PasskeysRemovedMailer = (user: AccountMailUser, tx: Tx) => Promise<{ id: string } | AppError>;

type Recovery = { reason: string; appEnv: string | undefined };

/**
 * The account `which` picks, its row locked fully: a session or a passkey being
 * added to it is waited for, so the deletes see it. Refused on a database
 * marked as another environment than `appEnv`.
 */
const lockAccount = async (tx: Tx, which: SQL, appEnv: string | undefined) => {
  const marker = await readMarker(tx);
  if (isError(marker)) return marker;
  const mismatch = markerMismatch(marker, appEnv);
  if (mismatch) return mismatch;
  const found = await dbMayFail(
    () =>
      tx
        .select({
          id: userSchema.id,
          email: userSchema.email,
          name: userSchema.name,
          role: userSchema.role,
          disabledAt: userSchema.disabledAt,
        })
        .from(userSchema)
        .where(which)
        .for("update")
        .limit(1),
    "accountAdmin:query",
  );
  if (isError(found)) return found;
  return found[0] ?? newError({ code: "passkeyRecovery:unknownAddress" });
};

/** Takes off the account's passkeys and the sessions signed in with one; how many of each. */
const takeOff = (tx: Tx, userId: string) =>
  dbMayFail(async () => {
    const passkeys = await tx
      .delete(passkeySchema)
      .where(eq(passkeySchema.userId, userId))
      .returning({ id: passkeySchema.id });
    const sessions = await tx
      .delete(sessionSchema)
      .where(and(eq(sessionSchema.userId, userId), eq(sessionSchema.signedInWithPasskey, true)))
      .returning({ id: sessionSchema.id });
    return { passkeys: passkeys.length, sessions: sessions.length };
  }, "accountAdmin:query");

const record = (tx: Tx, userId: string, reason: string, off: Record<string, number>) =>
  adminAuditService.record(tx, {
    actorId: null,
    action: "user.passkeysRemoved",
    targetUserId: userId,
    reason: reason.trim(),
    changes: Object.fromEntries(Object.entries(off).map(([what, count]) => [what, [count, 0]])),
  });

/**
 * Take every passkey off the staff account at `email`, sign it out everywhere,
 * disconnect its assistants, tell its owner (not when it's disabled, nor without `mail`) and
 * record it with no actor, in one transaction. Its role, password and
 * two-factor stay. Staff accounts only: anyone else signs in with an emailed
 * link and removes the passkey themselves. With no passkey left it still goes
 * ahead for a session signed in with one, or a connected assistant (whose
 * session may be gone), so a run cut short can be run again. That also takes a
 * staff account that never had a passkey but has an assistant.
 * Answers with counts, since the output can land in a public Action log, and
 * the account's id for the later looks, never to be printed.
 */
export const removePasskeys = (
  input: Recovery & { email: string },
  { mail }: { mail: PasskeysRemovedMailer | null },
) =>
  withTransaction(async (tx) => {
    if (!input.reason.trim()) return newError({ code: "passkeyRecovery:noReason" });
    const byEmail = eq(userSchema.email, userModel.normalizeEmail(input.email));
    const account = await lockAccount(tx, byEmail, input.appEnv);
    if (isError(account)) return account;
    if (!isStaff([account.role])) return newError({ code: "passkeyRecovery:notStaff" });

    const off = await takeOff(tx, account.id);
    if (isError(off)) return off;
    const ended = await signOutEverywhere(tx, account.id);
    if (isError(ended)) return ended;
    const { assistants } = ended;
    // An error undoes the transaction, the sign-out too.
    if (!off.passkeys && !off.sessions && !assistants) return newError({ code: "passkeyRecovery:noPasskey" });
    const removed = { passkeys: off.passkeys, sessions: off.sessions + ended.sessions, assistants };

    const mailed = mail !== null && !account.disabledAt;
    if (mailed) {
      const queued = await mail({ id: account.id, email: account.email, name: account.name }, tx);
      if (isError(queued)) return queued;
    }
    const recorded = await record(tx, account.id, input.reason, removed);
    if (isError(recorded)) return recorded;
    return { ...removed, mailed, userId: account.id };
  });

/**
 * A later look, once the requests under way at the one before have ended.
 * Better Auth reads a passkey or a session first and writes last, so one that
 * began before `removePasskeys` can add a passkey, or a session signed in with
 * one, after it, and that session can add more. This takes those off, and every
 * assistant connected since (its session may be gone by now), and records what
 * it found; a session made meanwhile by an emailed link stays. By the account's
 * id, never its email: the address can have changed hands since. The caller
 * looks again until a look finds nothing. A look that finds something also ends
 * the account's sign-ins to registered apps, uncounted, as the first does; one
 * that finds nothing leaves them, since an emailed link's session may have made
 * them. An account that isn't staff any more is left alone: its owner can
 * remove a passkey themselves.
 *
 * What stays open, on purpose: until a look finds it, such a session can act,
 * as it could the minute before; and a passkey still being written while a look
 * finds nothing would stay, which takes a session that began adding it and
 * ended within that wait, its request still running at the look. Closing
 * either would put a check on every member's sign-in or passkey for a command
 * run by hand, rarely.
 */
export const removeLatePasskeys = ({ userId, reason, appEnv }: Recovery & { userId: string }) =>
  withTransaction(async (tx) => {
    const account = await lockAccount(tx, eq(userSchema.id, userId), appEnv);
    if (isError(account)) return account;
    if (!isStaff([account.role])) return { passkeys: 0, sessions: 0, assistants: 0 };
    const off = await takeOff(tx, userId);
    if (isError(off)) return off;
    const disconnected = await revokeAssistantsForUser(tx, userId);
    if (isError(disconnected)) return disconnected;
    const found = { ...off, assistants: disconnected.count };
    if (!found.passkeys && !found.sessions && !found.assistants) return found;
    const failed = await endAppSignIns(tx, userId);
    if (failed) return failed;
    const recorded = await record(tx, userId, reason, found);
    if (isError(recorded)) return recorded;
    return found;
  });
