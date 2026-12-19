import type { PushSubscriptionRow } from "../db/schema";
import type { StaffDevice } from "../domain/admin/staffPushRules";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, eq } from "drizzle-orm";
import { dbMayFail, getDb, txOrDb } from "../db";
import { pushSubscriptionSchema as device } from "../db/schema";
import { staffDeviceZSchema, TELL_AGAIN_MS } from "../domain/admin/staffPushRules";
import { isError, newError } from "../errors";
import { invalid } from "./invalid";
import { auditActorId, staffRefusal } from "./staffAccess";

// The devices staff turned notifications on for. Not a model service: the
// table is the system's only, so the queries are direct, after the capability
// check, and each reaches the caller's own rows alone. Turning a device on or
// off isn't audited: it is the staff member's own and touches no one's data.
// A device's address and keys never go in a log, an error or an API answer.

const CAPABILITY = "problemReports.handle";

/** The staff member calling. The system is refused too: it has no account, so no device. */
const callerId = (ctx: ServiceContext): string | AppError =>
  staffRefusal(ctx, CAPABILITY) ??
  auditActorId(ctx) ??
  newError({ code: "staff:notAllowed", meta: { capability: CAPABILITY } });

/**
 * Staff: turn notifications on for the device the caller holds. One row per
 * address: turned on again, by them or by someone else signed in on the same
 * browser, the row becomes the caller's, with the keys just given. It counts
 * as told up to 10 minutes ago, so older things stay quiet and the next one is
 * told at once.
 */
export const turnOn = async (
  ctx: ServiceContext,
  input: StaffDevice,
  { now = Date.now() }: { now?: number } = {},
): Promise<{ id: string } | AppError> => {
  const userId = callerId(ctx);
  if (isError(userId)) return userId;
  const parsed = staffDeviceZSchema.safeParse(input);
  if (!parsed.success) return invalid("pushSubscriptionService:invalid", parsed.error);
  const { endpoint, keys } = parsed.data;
  const toldAt = new Date(now - TELL_AGAIN_MS).toISOString();
  const row = {
    userId,
    p256dh: keys.p256dh,
    auth: keys.auth,
    problemReportsToldAt: toldAt,
    inviteRequestsToldAt: toldAt,
    updatedBy: userId,
  };
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .insert(device)
        .values({ ...row, endpoint, createdBy: userId })
        .onConflictDoUpdate({ target: device.endpoint, set: row })
        .returning({ id: device.id }),
    "pushSubscriptionService:query",
  );
  if (isError(rows)) return rows;
  return rows[0] ?? newError({ code: "pushSubscriptionService:query" });
};

/** Staff: turn notifications off for the caller's own device at `endpoint`. Null when done, or when they have none there. */
export const turnOff = async (ctx: ServiceContext, endpoint: string): Promise<null | AppError> => {
  const userId = callerId(ctx);
  if (isError(userId)) return userId;
  const removed = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .delete(device)
        .where(and(eq(device.endpoint, endpoint), eq(device.userId, userId))),
    "pushSubscriptionService:query",
  );
  return isError(removed) ? removed : null;
};

/** Staff: the caller's own device at `endpoint`, or null. For the server only: it holds the address and keys. */
export const find = async (
  ctx: ServiceContext,
  endpoint: string,
): Promise<PushSubscriptionRow | null | AppError> => {
  const userId = callerId(ctx);
  if (isError(userId)) return userId;
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select()
        .from(device)
        .where(and(eq(device.endpoint, endpoint), eq(device.userId, userId))),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/** The system: remove the device `id`, whose push service says it is gone. Null when done. */
export const drop = async (id: string): Promise<null | AppError> => {
  const removed = await dbMayFail(
    () => getDb().delete(device).where(eq(device.id, id)),
    "pushSubscriptionService:query",
  );
  return isError(removed) ? removed : null;
};
