// The path reference carries the types into every package that imports this file.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./web-push.d.ts" />
import { sendNotification } from "web-push";

import { getMailConfig } from "./config";

/** The key pair a push service knows us by (VAPID). */
export type PushKeys = { publicKey: string; privateKey: string };

/** One device's push address and message keys, as its browser gave them. */
export type PushDevice = { endpoint: string; p256dh: string; auth: string };

/** What the service worker shows. `tag` also tells the push service which kind to keep the newest of. */
export type PushMessage = { title: string; body: string; path: string; tag: string };

export type PushResult = { result: "sent" } | { result: "gone" } | { result: "failed"; status?: number };

/** The push keys from env; null unless both are set, which means push is off. */
export const pushKeys = (env: NodeJS.ProcessEnv = process.env): PushKeys | null => {
  const publicKey = env.PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.PUSH_VAPID_PRIVATE_KEY?.trim();
  return publicKey && privateKey ? { publicKey, privateKey } : null;
};

/** How long the push service holds a message for a device it can't reach. */
const TTL_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 10_000;
// web-push throws on an http subject, which every local build's APP_URL is.
const FALLBACK_SUBJECT = "mailto:support@example.com";

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : undefined;

/**
 * Send one message to one device. Never throws and never logs: a failure's
 * error holds the device's push address. `gone` means the address is dead.
 */
export const sendPush = async (
  device: PushDevice,
  message: PushMessage,
  { keys, send = sendNotification }: { keys: PushKeys; send?: typeof sendNotification },
): Promise<PushResult> => {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const { appUrl } = getMailConfig();
    const sending = send(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        TTL: TTL_SECONDS,
        urgency: "high",
        topic: message.tag,
        timeout: TIMEOUT_MS,
        vapidDetails: {
          subject: appUrl.startsWith("https://") ? appUrl : FALLBACK_SUBJECT,
          ...keys,
        },
      },
    );
    // web-push's own timeout only sees an idle socket: an answer cut partway, or trickling, never settles.
    const late = new Promise<"late">((resolve) => {
      deadline = setTimeout(() => {
        resolve("late");
      }, TIMEOUT_MS);
    });
    // The race also handles a send that rejects after the deadline.
    return (await Promise.race([sending, late])) === "late" ? { result: "failed" } : { result: "sent" };
  } catch (error) {
    const status = statusOf(error);
    if (status === 404 || status === 410) return { result: "gone" };
    return status === undefined ? { result: "failed" } : { result: "failed", status };
  } finally {
    clearTimeout(deadline);
  }
};
