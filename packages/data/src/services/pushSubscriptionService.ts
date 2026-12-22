import type { PushSubscriptionRow } from "../db/schema";
import type { PushDeviceInput, PushDeviceKey } from "../domain/admin/pushDeviceRules";
import type { StaffDevice, StaffPushKind } from "../domain/admin/staffPushRules";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { STAFF_ROLE_NAMES } from "../constants/roles";
import { dbMayFail, getDb, txOrDb, withTransaction } from "../db";
import {
  problemReportSchema,
  pushSubscriptionSchema as device,
  sessionSchema,
  userSchema,
  waitlistEntrySchema,
} from "../db/schema";
import { pushDeviceKeyZSchema, pushDeviceZSchema } from "../domain/admin/pushDeviceRules";
import { staffDeviceZSchema, TELL_AGAIN_MS } from "../domain/admin/staffPushRules";
import { isError, newError } from "../errors";
import { invalid } from "./invalid";
import { auditActorId, staffRefusal } from "./staffAccess";

// The devices push notifications go to. Not a model service: the table is the
// system's only, so the queries are direct, after the caller's check, and each
// reaches the caller's own rows alone. Staff calls (`turnOn`, `turnOff`,
// `find`) need the capability and touch only the `staff` flag; member calls
// (`register`, `keep`, `reminderStatus`, `turnOffReminders`) need a signed-in caller
// and touch only `reminders`. A device both are off for is deleted. Those
// marked "The system" are for the crons and take no caller. Turning a device
// on or off isn't audited: it is the caller's own and touches no one's data.
// A device's address, keys and token never go in a log, an error or an API answer.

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
    staff: true,
    // A staff device is the account's: it outlives the sign-in, so no session's end may take it.
    sessionId: null,
    problemReportsToldAt: toldAt,
    inviteRequestsToldAt: toldAt,
    updatedBy: userId,
  };
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .insert(device)
        .values({ ...row, kind: "web", endpoint, createdBy: userId })
        .onConflictDoUpdate({
          target: device.endpoint,
          set: { ...row, ...sameOwnerKeeps(userId, "reminders") },
        })
        .returning({ id: device.id }),
    "pushSubscriptionService:query",
  );
  if (isError(rows)) return rows;
  return rows[0] ?? newError({ code: "pushSubscriptionService:query" });
};

/**
 * A device turned on again by someone else (signed in on the same browser or
 * phone) becomes theirs, with nothing the last owner turned on: `flag` stays
 * only when it is the same person's.
 */
const sameOwnerKeeps = (userId: string, flag: "staff" | "reminders") => ({
  [flag]: sql`CASE WHEN ${device.userId} = ${userId} THEN ${device[flag]} ELSE false END`,
});

/** The caller's own device by its key, as a condition. */
const ownDevice = (userId: string, key: PushDeviceKey) =>
  and(
    eq(device.userId, userId),
    key.kind === "web" ? eq(device.endpoint, key.endpoint) : eq(device.token, key.token),
  );

/**
 * Turn `flag` off on the caller's device at `key`, and delete it once nothing
 * is on. With only reminders left, it goes with this sign-in again (`register`).
 */
const turnFlagOff = async (
  ctx: ServiceContext,
  userId: string,
  key: PushDeviceKey,
  flag: "staff" | "reminders",
): Promise<null | AppError> => {
  const done = await dbMayFail(async () => {
    const db = txOrDb(ctx.tx);
    await db
      .update(device)
      .set({
        [flag]: false,
        ...(flag === "staff" ? { sessionId: ctx.authUser?.sessionId ?? null } : {}),
        updatedBy: userId,
      })
      .where(ownDevice(userId, key));
    await db
      .delete(device)
      .where(and(ownDevice(userId, key), eq(device.staff, false), eq(device.reminders, false)));
  }, "pushSubscriptionService:query");
  return isError(done) ? done : null;
};

/** Staff: turn notifications off for the caller's own device at `endpoint`. Null when done, or when they have none there. */
export const turnOff = async (ctx: ServiceContext, endpoint: string): Promise<null | AppError> => {
  const userId = callerId(ctx);
  if (isError(userId)) return userId;
  return turnFlagOff(ctx, userId, { kind: "web", endpoint }, "staff");
};

/**
 * Staff: whether the caller's own browser at `endpoint` is also told of their
 * event reminders, so its subscription must stay when staff notifications end.
 */
export const alsoReminds = async (ctx: ServiceContext, endpoint: string): Promise<boolean | AppError> => {
  const userId = callerId(ctx);
  if (isError(userId)) return userId;
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select({ id: device.id })
        .from(device)
        .where(and(ownDevice(userId, { kind: "web", endpoint }), eq(device.reminders, true))),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : rows.length > 0;
};

/** Staff: the caller's own staff device at `endpoint`, or null. For the server only: it holds the address and keys. */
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
        .where(and(eq(device.endpoint, endpoint), eq(device.userId, userId), eq(device.staff, true))),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/**
 * The system: the next `limit` staff devices that may be told of anything, with
 * their account's role: only an enabled account's that is staff now, whatever
 * it was when the device was turned on. In order of id, which telling a device
 * never changes; `after` is the last id of the page before, null for the first
 * page. For the server only: they hold addresses and keys.
 */
export const devicesToTell = ({ after, limit }: { after: string | null; limit: number }) =>
  dbMayFail(
    () =>
      getDb()
        .select({
          id: device.id,
          endpoint: device.endpoint,
          p256dh: device.p256dh,
          auth: device.auth,
          toldAt: { problemReport: device.problemReportsToldAt, inviteRequest: device.inviteRequestsToldAt },
          role: userSchema.role,
        })
        .from(device)
        .innerJoin(userSchema, eq(userSchema.id, device.userId))
        .where(
          and(
            eq(device.staff, true),
            isNull(userSchema.disabledAt),
            inArray(userSchema.role, STAFF_ROLE_NAMES),
            after === null ? undefined : gt(device.id, after),
          ),
        )
        .orderBy(asc(device.id))
        .limit(limit),
    "pushSubscriptionService:query",
  );

const MADE_IN = { problemReport: problemReportSchema, inviteRequest: waitlistEntrySchema } as const;

/**
 * The system: when the newest thing of `kind` made from `from` to `to` (ms,
 * both included) was made, or null with none. Reads that time and nothing else.
 */
export const newestOf = async (
  kind: StaffPushKind,
  { from, to }: { from: number; to: number },
): Promise<string | null | AppError> => {
  const { createdAt } = MADE_IN[kind];
  const rows = await dbMayFail(
    () =>
      getDb()
        .select({ createdAt })
        .from(MADE_IN[kind])
        .where(and(gte(createdAt, new Date(from).toISOString()), lte(createdAt, new Date(to).toISOString())))
        .orderBy(desc(createdAt))
        .limit(1),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : (rows[0]?.createdAt ?? null);
};

const TOLD_AT = { problemReport: "problemReportsToldAt", inviteRequest: "inviteRequestsToldAt" } as const;

/**
 * The system: the device `id` has been told of `kind` up to `at` (ms). Never
 * moves the time back, so a slow run can't undo a later one. Null when done.
 */
export const markTold = async (id: string, kind: StaffPushKind, at: number): Promise<null | AppError> => {
  const toldAt = new Date(at).toISOString();
  const marked = await dbMayFail(
    () =>
      getDb()
        .update(device)
        .set({ [TOLD_AT[kind]]: toldAt, updatedBy: SYSTEM_USER.id })
        .where(and(eq(device.id, id), lt(device[TOLD_AT[kind]], toldAt))),
    "pushSubscriptionService:query",
  );
  return isError(marked) ? marked : null;
};

/** The system: remove the device `id`, whose push service says it is gone. Null when done. */
export const drop = async (id: string): Promise<null | AppError> => {
  const removed = await dbMayFail(
    () => getDb().delete(device).where(eq(device.id, id)),
    "pushSubscriptionService:query",
  );
  return isError(removed) ? removed : null;
};

// ---------------------------------------------------------------------------
// A member's devices, for event reminders
// ---------------------------------------------------------------------------

/** The member calling, and the sign-in the device will last as long as. */
const memberOf = (ctx: ServiceContext): { userId: string; sessionId: string } | AppError => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const { id: userId, sessionId } = ctx.authUser;
  // In-process callers have no session; a device needs one to go with.
  if (!sessionId) return newError({ code: "pushSubscriptionService:invalid" });
  return { userId, sessionId };
};

/** Note on the sign-in whether reminders were turned off on its device (`keep`), its row locked to the end of `tx`. */
const markRemindersOff = (tx: NonNullable<ServiceContext["tx"]>, sessionId: string, off: boolean) =>
  dbMayFail(
    () => tx.update(sessionSchema).set({ pushRemindersOff: off }).where(eq(sessionSchema.id, sessionId)),
    "pushSubscriptionService:query",
  );

/** Save the device with the member's reminders on, tied to their sign-in (`register`). */
const saveReminderDevice = async (
  tx: ServiceContext["tx"],
  { userId, sessionId }: { userId: string; sessionId: string },
  given: PushDeviceInput,
): Promise<{ id: string } | AppError> => {
  const address =
    given.kind === "web"
      ? { endpoint: given.endpoint, p256dh: given.keys.p256dh, auth: given.keys.auth }
      : { token: given.token, apnsEnvironment: given.kind === "apns" ? given.environment : null };
  const row = { userId, reminders: true, sessionId, updatedBy: userId };
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .insert(device)
        .values({ ...row, ...address, kind: given.kind, createdBy: userId })
        .onConflictDoUpdate({
          target: given.kind === "web" ? device.endpoint : device.token,
          set: {
            ...address,
            ...row,
            ...sameOwnerKeeps(userId, "staff"),
            sessionId: sql`CASE WHEN ${device.userId} = ${userId} AND ${device.staff} THEN NULL ELSE ${sessionId}::uuid END`,
          },
        })
        .returning({ id: device.id }),
    "pushSubscriptionService:query",
  );
  if (isError(rows)) return rows;
  return rows[0] ?? newError({ code: "pushSubscriptionService:query" });
};

/**
 * Member: turn event reminders on for the device the caller holds (a browser,
 * an Android phone, an iPhone), tied to this sign-in: signing out on it, or
 * the session ending any way, removes it. A browser that is their staff device
 * too isn't tied: it stays the account's, as staff devices are. One row per
 * address or token: one someone else turned on becomes the caller's.
 */
export const register = async (
  ctx: ServiceContext,
  input: PushDeviceInput,
): Promise<{ id: string } | AppError> => {
  const member = memberOf(ctx);
  if (isError(member)) return member;
  const parsed = pushDeviceZSchema.safeParse(input);
  if (!parsed.success) return invalid("pushSubscriptionService:invalid", parsed.error);
  return withTransaction(
    async (tx) => {
      const pressed = await markRemindersOff(tx, member.sessionId, false);
      return isError(pressed) ? pressed : saveReminderDevice(tx, member, parsed.data);
    },
    { tx: ctx.tx },
  );
};

/**
 * Member: save the caller's device again with reminders still on, without the
 * person asking (its token changed, or their sign-in lapsed and is back).
 * Resolves whether they are on: not once they were turned off in this sign-in,
 * however late this arrives. The session's row orders the two: `turnOffReminders`
 * waits for one under way, and one after it finds the mark.
 */
export const keep = async (ctx: ServiceContext, input: PushDeviceInput): Promise<boolean | AppError> => {
  const member = memberOf(ctx);
  if (isError(member)) return member;
  const parsed = pushDeviceZSchema.safeParse(input);
  if (!parsed.success) return invalid("pushSubscriptionService:invalid", parsed.error);
  return withTransaction(
    async (tx) => {
      const rows = await dbMayFail(
        () =>
          tx
            .select({ off: sessionSchema.pushRemindersOff })
            .from(sessionSchema)
            .where(eq(sessionSchema.id, member.sessionId))
            .for("share"),
        "pushSubscriptionService:query",
      );
      if (isError(rows)) return rows;
      // No session: it has just ended, and its devices with it.
      if (rows[0]?.off !== false) return false;
      const saved = await saveReminderDevice(tx, member, parsed.data);
      return isError(saved) ? saved : true;
    },
    { tx: ctx.tx },
  );
};

/** Member: whether event reminders are on for the caller's device at `key`. */
export const reminderStatus = async (
  ctx: ServiceContext,
  key: PushDeviceKey,
): Promise<boolean | AppError> => {
  const member = memberOf(ctx);
  if (isError(member)) return member;
  const parsed = pushDeviceKeyZSchema.safeParse(key);
  if (!parsed.success) return invalid("pushSubscriptionService:invalid", parsed.error);
  const rows = await dbMayFail(
    () =>
      txOrDb(ctx.tx)
        .select({ id: device.id })
        .from(device)
        .where(and(ownDevice(member.userId, parsed.data), eq(device.reminders, true))),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : rows.length > 0;
};

/** Member: turn event reminders off for the caller's device at `key`. Null when done, or when they have none there. */
export const turnOffReminders = async (ctx: ServiceContext, key: PushDeviceKey): Promise<null | AppError> => {
  const member = memberOf(ctx);
  if (isError(member)) return member;
  const parsed = pushDeviceKeyZSchema.safeParse(key);
  if (!parsed.success) return invalid("pushSubscriptionService:invalid", parsed.error);
  return withTransaction(
    async (tx) => {
      const marked = await markRemindersOff(tx, member.sessionId, true);
      return isError(marked) ? marked : turnFlagOff({ ...ctx, tx }, member.userId, parsed.data, "reminders");
    },
    { tx: ctx.tx },
  );
};

/** A device a reminder goes to: how to reach it. For the server only. */
export type ReminderDevice = Pick<
  PushSubscriptionRow,
  "id" | "kind" | "endpoint" | "p256dh" | "auth" | "token" | "apnsEnvironment"
>;

/** The system: `userId`'s devices with event reminders on. For the server only: they hold addresses and tokens. */
export const reminderDevicesOf = (userId: string) =>
  dbMayFail(
    (): Promise<ReminderDevice[]> =>
      getDb()
        .select({
          id: device.id,
          kind: device.kind,
          endpoint: device.endpoint,
          p256dh: device.p256dh,
          auth: device.auth,
          token: device.token,
          apnsEnvironment: device.apnsEnvironment,
        })
        .from(device)
        .where(and(eq(device.userId, userId), eq(device.reminders, true)))
        .orderBy(asc(device.id)),
    "pushSubscriptionService:query",
  );

/** The system: which of `userIds` have a device with event reminders on (in `tx`, for the sweep). */
export const withReminderDevices = async (
  userIds: readonly string[],
  tx?: ServiceContext["tx"],
): Promise<Set<string> | AppError> => {
  if (userIds.length === 0) return new Set();
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .selectDistinct({ userId: device.userId })
        .from(device)
        .where(and(inArray(device.userId, [...userIds]), eq(device.reminders, true))),
    "pushSubscriptionService:query",
  );
  return isError(rows) ? rows : new Set(rows.map((r) => r.userId));
};
