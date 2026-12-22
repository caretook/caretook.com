import type { AppError, OutboxPush, Tx } from "@caretook/data";
import type { PushServices } from "./send";
import type { Sender } from "../senders";

import {
  SYSTEM_USER,
  dbMayFail,
  getDb,
  isError,
  logError,
  newError,
  notificationOutboxSchema as outbox,
  pushSubscriptionService,
  txOrDb,
} from "@caretook/data";
import { eq } from "drizzle-orm";
import { pushFailureCause } from "../webPush";
import { DOSE_NOT_DUE, isPushStillDue } from "./dosePushDue";
import { sendPushTo } from "./send";

// A push in the outbox: one row per message to a member, delivered to each of
// their devices with reminders on, by the same claim, retries and expiry as
// an email. Its `subject` is the title, `text` the body, `push` where a tap
// opens. Only reminders and dose pings are pushed, and their words never name
// what is due.

/** The skip reason of a push whose member has no device to get it any more. */
export const NO_PUSH_DEVICES = "noPushDevices";

export type PushNotice = {
  /** The member it goes to. */
  userId: string;
  /** Its kind, for the outbox's `name` ("appointmentReminder", "doseDue"). */
  name: string;
  title: string;
  body: string;
  /** Where a tap opens, an app path. */
  path: string;
  /** What it replaces on the device: a newer push with the same tag. */
  tag: string;
  /** Unique per message: a second with the same key queues nothing. */
  idempotencyKey: string;
  /** ISO: from then it is skipped as expired, and a push service holds it no longer. */
  expiresAt?: string;
  tx?: Tx;
};

/** Queue a push for after the caller's transaction (deliverSoon its id then). */
export const notifyPush = async (
  notice: PushNotice,
): Promise<{ id: string; created: boolean } | AppError> => {
  if (!notice.idempotencyKey.trim() || !notice.title || !notice.body)
    return newError({ code: "notify:invalidData", meta: { name: notice.name, issues: [] } });
  const db = txOrDb(notice.tx);
  const push: OutboxPush = { path: notice.path, tag: notice.tag };
  return dbMayFail(async () => {
    const [row] = await db
      .insert(outbox)
      .values({
        name: notice.name,
        channel: "push",
        recipient: notice.userId,
        recipientUserId: notice.userId,
        push,
        subject: notice.title,
        html: "",
        text: notice.body,
        idempotencyKey: notice.idempotencyKey,
        expiresAt: notice.expiresAt,
        createdBy: SYSTEM_USER.id,
        updatedBy: SYSTEM_USER.id,
      })
      .onConflictDoNothing({ target: outbox.idempotencyKey })
      .returning({ id: outbox.id });
    return row ? { id: row.id, created: true } : { id: "", created: false };
  }, "notify:enqueue");
};

type Result = Awaited<ReturnType<Sender["send"]>>;

/**
 * An error `reached` says some device of the member's has the push already,
 * now or from an earlier try: with no try left, the row is sent, not failed.
 */
export type PushDelivery =
  Exclude<Result, { status: "error" }> | { status: "error"; error: string; reached: boolean };

/** Note on the row which devices have it, so no retry rings them again. A failure is logged and changes nothing. */
const noteTaken = async (id: string, taken: string[]) => {
  const noted = await dbMayFail(
    () => getDb().update(outbox).set({ pushedDeviceIds: taken }).where(eq(outbox.id, id)),
    "notify:deliver",
  );
  // A repeat replaces the first on the device (the push's tag).
  if (isError(noted)) logError("push: couldn't note the devices that took it", noted, { recordId: id });
};

/**
 * Send a claimed push row to each of its member's reminder devices that hasn't
 * taken it yet (`pushedDeviceIds`), and note those that do. A dead device is
 * deleted. While any fails in a way that may pass, the answer is an error, so
 * the row is retried for them alone. Else it is sent when any device took it,
 * now or before; an error when only a missing key is left; and a skip with no
 * device to get it. A dose ping sent late whose dose was answered meanwhile
 * goes to no more devices (`isPushStillDue`).
 */
export const deliverPushRow = async (
  row: typeof outbox.$inferSelect,
  services: PushServices,
): Promise<PushDelivery> => {
  if (!row.recipientUserId || !row.push) return { status: "skipped", reason: NO_PUSH_DEVICES };
  const before = row.pushedDeviceIds;
  const due = await isPushStillDue(row);
  if (isError(due)) {
    logError("push: couldn't read whether a dose is still due", due, { recordId: row.id });
    return {
      status: "error",
      error: "Couldn't read whether the dose is still due",
      reached: before.length > 0,
    };
  }
  if (!due) return before.length > 0 ? { status: "sent" } : { status: "skipped", reason: DOSE_NOT_DUE };
  const devices = await pushSubscriptionService.reminderDevicesOf(row.recipientUserId);
  if (isError(devices))
    return { status: "error", error: "Couldn't read the push devices", reached: before.length > 0 };
  const message = { title: row.subject, body: row.text, path: row.push.path, tag: row.push.tag };
  const answers = await Promise.all(
    devices
      .filter((device) => !before.includes(device.id))
      .map(async (device) => {
        const answer = await sendPushTo(device, message, services, { expiresAt: row.expiresAt });
        if (answer.result === "gone") {
          const dropped = await pushSubscriptionService.drop(device.id);
          if (isError(dropped))
            return { id: device.id, result: "failed" as const, reason: "network" as const };
        }
        return { id: device.id, ...answer };
      }),
  );
  const taken = [...before, ...answers.flatMap((a) => (a.result === "sent" ? [a.id] : []))];
  if (taken.length > before.length) await noteTaken(row.id, taken);
  const reached = taken.length > 0;
  const failures = answers.flatMap((a) => (a.result === "failed" ? [a] : []));
  // A missing key is the deploy's to fix: no retry of ours mends it.
  const mayPass = failures.some((f) => !("reason" in f && f.reason === "config"));
  if (mayPass || (failures.length > 0 && !reached))
    // The causes are statuses and reasons, never a device's address.
    return {
      status: "error",
      error: `push failed: ${failures.map(pushFailureCause).join(", ")}`,
      reached,
    };
  if (failures.length > 0)
    logError("push: a member's device can't be reached with this deploy's keys", "config", {
      recordId: row.id,
    });
  return reached ? { status: "sent" } : { status: "skipped", reason: NO_PUSH_DEVICES };
};
