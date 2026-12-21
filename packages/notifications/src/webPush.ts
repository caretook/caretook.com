// The path reference carries the types into every package that imports this file.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./web-push.d.ts" />
import { Agent } from "node:https";
import { sendNotification } from "web-push";

import { getMailConfig } from "./config";

/** The key pair a push service knows us by (VAPID). */
export type PushKeys = { publicKey: string; privateKey: string };

/** One device's push address and message keys, as its browser gave them. */
export type PushDevice = { endpoint: string; p256dh: string; auth: string };

/** A row's browser address and keys, or null for a phone (staff devices are always browsers). */
export const webDeviceOf = (row: {
  endpoint: string | null;
  p256dh: string | null;
  auth: string | null;
}): PushDevice | null =>
  row.endpoint && row.p256dh && row.auth
    ? { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth }
    : null;

/** What the service worker shows. `tag` also tells the push service which kind to keep the newest of. */
export type PushMessage = { title: string; body: string; path: string; tag: string };

/**
 * Why a send got no answer: `config` is the mail config or a key refused before
 * any request, `network` a connection that failed, `timeout` one past the deadline.
 */
export type PushFailReason = "config" | "network" | "timeout";

/** A failure is the push service's status, or the reason there is none. */
export type PushFailure = { result: "failed"; status: number } | { result: "failed"; reason: PushFailReason };

export type PushResult = { result: "sent" } | { result: "gone" } | PushFailure;

/** The status or reason, for a log line: it never holds the device's address. */
export const pushFailureCause = (failure: PushFailure) =>
  "status" in failure ? String(failure.status) : failure.reason;

/** The push keys from env; null unless both are set, which means push is off. */
export const pushKeys = (env: NodeJS.ProcessEnv = process.env): PushKeys | null => {
  const publicKey = env.PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.PUSH_VAPID_PRIVATE_KEY?.trim();
  return publicKey && privateKey ? { publicKey, privateKey } : null;
};

/** The longest any push service holds a message for a device it can't reach. */
const MAX_HOLD_SECONDS = 24 * 60 * 60;

/** How long a push service may hold a message: to `expiresAt` (ISO), when it stops being true, a day at most. */
export const holdSeconds = (expiresAt: string | null | undefined, now = Date.now()) =>
  expiresAt
    ? Math.min(MAX_HOLD_SECONDS, Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000)))
    : MAX_HOLD_SECONDS;

const TIMEOUT_MS = 10_000;
// web-push throws on an http subject, which every local build's APP_URL is.
const FALLBACK_SUBJECT = "mailto:support@example.com";

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : undefined;

/** One send's connection. `used` tells a failed request from one refused before it began. */
class SendAgent extends Agent {
  used = false;

  override createConnection(...args: Parameters<Agent["createConnection"]>) {
    this.used = true;
    return super.createConnection(...args);
  }
}

/**
 * Send one message to one device. Never throws and never logs: a failure's
 * error holds the device's push address. `gone` means the address is dead.
 */
export const sendWebPush = async (
  device: PushDevice,
  message: PushMessage,
  {
    keys,
    send = sendNotification,
    expiresAt,
  }: { keys: PushKeys; send?: typeof sendNotification; expiresAt?: string | null },
): Promise<PushResult> => {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const agent = new SendAgent();
  try {
    const { appUrl } = getMailConfig();
    const sending = send(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        TTL: holdSeconds(expiresAt),
        urgency: "high",
        topic: message.tag,
        agent,
        vapidDetails: {
          subject: appUrl.startsWith("https://") ? appUrl : FALLBACK_SUBJECT,
          ...keys,
        },
      },
    );
    // Not web-push's own timeout: it only sees an idle socket, and an answer cut partway never settles.
    const late = new Promise<"late">((resolve) => {
      deadline = setTimeout(() => {
        resolve("late");
      }, TIMEOUT_MS);
    });
    // The race also handles a send that rejects after the deadline.
    return (await Promise.race([sending, late])) === "late"
      ? { result: "failed", reason: "timeout" }
      : { result: "sent" };
  } catch (error) {
    const status = statusOf(error);
    if (status === 404 || status === 410) return { result: "gone" };
    if (status !== undefined) return { result: "failed", status };
    return { result: "failed", reason: agent.used ? "network" : "config" };
  } finally {
    clearTimeout(deadline);
    // Closes the connection of a send that ran out of time.
    agent.destroy();
  }
};
