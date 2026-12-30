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
import { revokeAllForUser } from "./connectorGrantService";
import { signOutEverywhere } from "./signOutEverywhere";

export const schemaName = userModel.schemaName;

// `pnpm admin:remove-passkeys <email> --reason "…"`: the way back for a staff
// member who lost their passkey, which /admin asks for. Runs as the system on
// the server only (no procedure calls it), through `removeStaffPasskeys` in
// @caretook/notifications, which mails the notice.

/** Queues the notice to the account, in the same transaction. */
export type PasskeysRemovedMailer = (user: AccountMailUser, tx: Tx) => Promise<{ id: string } | AppError>;

type Recovery = { email: string; reason: string; appEnv: string | undefined };

/**
 * The account at `email`, its row locked fully: a session or a passkey being
 * added to it is waited for, so the deletes see it. Refused on a database
 * marked as another environment than `appEnv`.
 */
const lockAccount = async (tx: Tx, { email, appEnv }: Recovery) => {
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
        .where(eq(userSchema.email, userModel.normalizeEmail(email)))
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

const record = (tx: Tx, userId: string, reason: string, off: { passkeys: number; sessions: number }) =>
  adminAuditService.record(tx, {
    actorId: null,
    action: "user.passkeysRemoved",
    targetUserId: userId,
    reason: reason.trim(),
    changes: { passkeys: [off.passkeys, 0], sessions: [off.sessions, 0] },
  });

/**
 * Take every passkey off the staff account at `email`, sign it out everywhere,
 * disconnect its assistants, tell its owner (not when it's disabled, nor without `mail`) and
 * record it with no actor, in one transaction. Its role, password and
 * two-factor stay. Staff accounts only: anyone else signs in with an emailed
 * link and removes the passkey themselves. With no passkey left it still goes
 * ahead for a session signed in with one, so a run cut short can be run again.
 * The answer holds counts alone, since the output can land in a public Action log.
 */
export const removePasskeys = (input: Recovery, { mail }: { mail: PasskeysRemovedMailer | null }) =>
  withTransaction(async (tx) => {
    if (!input.reason.trim()) return newError({ code: "passkeyRecovery:noReason" });
    const account = await lockAccount(tx, input);
    if (isError(account)) return account;
    if (!isStaff([account.role])) return newError({ code: "passkeyRecovery:notStaff" });

    const off = await takeOff(tx, account.id);
    if (isError(off)) return off;
    if (!off.passkeys && !off.sessions) return newError({ code: "passkeyRecovery:noPasskey" });
    const ended = await signOutEverywhere(tx, account.id);
    if (isError(ended)) return ended;
    const removed = { passkeys: off.passkeys, sessions: off.sessions + ended.sessions };

    const mailed = mail !== null && !account.disabledAt;
    if (mailed) {
      const queued = await mail({ id: account.id, email: account.email, name: account.name }, tx);
      if (isError(queued)) return queued;
    }
    const recorded = await record(tx, account.id, input.reason, removed);
    if (isError(recorded)) return recorded;
    return { ...removed, mailed };
  });

/**
 * The second look, once any request under way at the first has ended. Better
 * Auth looks at a passkey or a session first and writes last, so one that
 * began before `removePasskeys` can add a passkey, or a session signed in with
 * one, after it. Those go too, with whatever assistants the account has
 * connected since, and that is recorded; a session made meanwhile by an emailed
 * link stays. Nothing found, nothing recorded.
 *
 * Between the looks such a session can act, for those seconds, as it could the
 * minute before: left so on purpose. Closing that would put a check on every
 * member's sign-in for a command run by hand, rarely.
 */
export const removeLatePasskeys = (input: Recovery) =>
  withTransaction(async (tx) => {
    const account = await lockAccount(tx, input);
    if (isError(account)) return account;
    const off = await takeOff(tx, account.id);
    if (isError(off)) return off;
    if (!off.passkeys && !off.sessions) return off;
    const disconnected = await revokeAllForUser(account.id, tx);
    if (isError(disconnected)) return disconnected;
    const recorded = await record(tx, account.id, input.reason, off);
    if (isError(recorded)) return recorded;
    return off;
  });
