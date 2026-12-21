import type { AppError, OutboxPush, Tx } from "@caretook/data";
import type { PushServices } from "./send";
import type { Sender } from "../senders";

import {
  SYSTEM_USER,
  dbMayFail,
  isError,
  newError,
  notificationOutboxSchema as outbox,
  pushSubscriptionService,
  txOrDb,
} from "@caretook/data";
import { pushFailureCause } from "../webPush";
import { sendPushTo } from "./send";

// A push in the outbox: one row per message to a member, delivered to each of
// their devices with reminders on, by the same claim, retries and expiry as
// an email. Its `subject` is the title, `text` the body, `push` where a tap
// opens. Only reminders are pushed, and their words never name what is due.

/** The skip reason of a push whose member has no device to get it any more. */
export const NO_PUSH_DEVICES = "noPushDevices";

export type PushNotice = {
  /** The member it goes to. */
  userId: string;
  /** Its kind, for the outbox's `name` ("appointmentReminder"). */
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
 * Send a claimed push row to each of its member's reminder devices. Sent when
 * any device took it; a dead device is deleted; none left is a skip. Only
 * failures is an error, retried like an email's (to every device again).
 */
export const deliverPushRow = async (
  row: typeof outbox.$inferSelect,
  services: PushServices,
): Promise<Result> => {
  if (!row.recipientUserId || !row.push) return { status: "skipped", reason: NO_PUSH_DEVICES };
  const devices = await pushSubscriptionService.reminderDevicesOf(row.recipientUserId);
  if (isError(devices)) return { status: "error", error: "Couldn't read the push devices" };
  const message = { title: row.subject, body: row.text, path: row.push.path, tag: row.push.tag };
  const answers = await Promise.all(
    devices.map(async (device) => {
      const answer = await sendPushTo(device, message, services, { expiresAt: row.expiresAt });
      if (answer.result === "gone") {
        const dropped = await pushSubscriptionService.drop(device.id);
        if (isError(dropped)) return { result: "failed" as const, reason: "network" as const };
      }
      return answer;
    }),
  );
  if (answers.some((a) => a.result === "sent")) return { status: "sent" };
  const failures = answers.flatMap((a) => (a.result === "failed" ? [pushFailureCause(a)] : []));
  if (failures.length === 0) return { status: "skipped", reason: NO_PUSH_DEVICES };
  // The causes are statuses and reasons, never a device's address.
  return { status: "error", error: `push failed: ${failures.join(", ")}` };
};
