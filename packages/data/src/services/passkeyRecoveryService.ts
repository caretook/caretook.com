import type { Tx } from "../db";
import type { AppError } from "../errors";
import type { AccountMailUser } from "./accountAdminService";

import { eq } from "drizzle-orm";
import { isStaff } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import { markerMismatch, readMarker } from "../db/environmentMarker";
import { passkeySchema, userSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { userModel } from "../models";
import * as adminAuditService from "./adminAuditService";
import { signOutEverywhere } from "./signOutEverywhere";

export const schemaName = userModel.schemaName;

// `pnpm admin:remove-passkeys <email> --reason "…"`: the way back for a staff
// member who lost their passkey, which /admin asks for. Runs as the system on
// the server only (no procedure calls it), through `removeStaffPasskeys` in
// @caretook/notifications, which mails the notice.

/** Queues the notice to the account, in the same transaction. */
export type PasskeysRemovedMailer = (user: AccountMailUser, tx: Tx) => Promise<{ id: string } | AppError>;

/**
 * Take every passkey off the staff account at `email`, sign it out everywhere,
 * disconnect its assistants, tell its owner (not when it's disabled, nor without `mail`) and
 * record it with no actor, in one transaction. Its role, password and
 * two-factor stay. Staff accounts only: anyone else signs in with an emailed
 * link and removes the passkey themselves. Refused on a database marked as
 * another environment than `appEnv`. The answer holds counts alone, since the
 * output can land in a public Action log.
 */
export const removePasskeys = (
  { email, reason, appEnv }: { email: string; reason: string; appEnv: string | undefined },
  { mail }: { mail: PasskeysRemovedMailer | null },
) =>
  withTransaction(async (tx) => {
    const why = reason.trim();
    if (!why) return newError({ code: "passkeyRecovery:noReason" });
    const marker = await readMarker(tx);
    if (isError(marker)) return marker;
    const mismatch = markerMismatch(marker, appEnv);
    if (mismatch) return mismatch;

    // The row fully: a session being added to it is waited for, so its delete sees it.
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
    const [account] = found;
    if (!account) return newError({ code: "passkeyRecovery:unknownAddress" });
    if (!isStaff([account.role])) return newError({ code: "passkeyRecovery:notStaff" });

    const removed = await dbMayFail(
      () =>
        tx
          .delete(passkeySchema)
          .where(eq(passkeySchema.userId, account.id))
          .returning({ id: passkeySchema.id }),
      "accountAdmin:query",
    );
    if (isError(removed)) return removed;
    if (!removed.length) return newError({ code: "passkeyRecovery:noPasskey" });
    const ended = await signOutEverywhere(tx, account.id);
    if (isError(ended)) return ended;

    const mailed = mail !== null && !account.disabledAt;
    if (mailed) {
      const queued = await mail({ id: account.id, email: account.email, name: account.name }, tx);
      if (isError(queued)) return queued;
    }
    const recorded = await adminAuditService.record(tx, {
      actorId: null,
      action: "user.passkeysRemoved",
      targetUserId: account.id,
      reason: why,
      changes: { passkeys: [removed.length, 0], sessions: [ended.sessions, 0] },
    });
    if (isError(recorded)) return recorded;
    return { passkeys: removed.length, sessions: ended.sessions, mailed };
  });
