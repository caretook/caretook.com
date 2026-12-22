import type { PushDeviceInput } from "@caretook/data/domain";

import { currentDevice, startPushOnDevice } from "../admin/pushDevice";
import { rpc } from "../core/rpc";
import { isNativeApp } from "../native/platform";
import { dropPushMark, markPush, readPushMark } from "../native/pushMark";

// A browser's event reminders: its subscription as a device, and turning them
// back on after a lapsed sign-in. A phone's are lib/native/push.ts.

/** Can this browser be notified at all? */
export const browserCanPush = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/** This browser as a device, by its subscription; null with none. */
export const webDevice = async (): Promise<PushDeviceInput | null> => {
  const found = await currentDevice();
  return found && { kind: "web", ...found };
};

/** Are `userId`'s reminders on this browser paused by a lapsed sign-in? */
const pausedFor = (userId: string) => {
  const mark = readPushMark();
  return mark?.state === "paused" && mark.owner === userId;
};

const resume = async (userId: string) => {
  // Permission taken back since: nothing to turn on, and never asked for here.
  if (!browserCanPush() || Notification.permission !== "granted") return dropPushMark();
  let device = await webDevice();
  if (!device) {
    // The browser dropped its subscription meanwhile: a new one, as permission is still given.
    const { publicKey } = await rpc.push.device.setup();
    const started = publicKey ? await startPushOnDevice(publicKey) : null;
    if (!started || !("device" in started)) return;
    device = { kind: "web", ...started.device };
  }
  const { on } = await rpc.push.device.keep(device);
  // Signed out, or switched, meanwhile: the mark is no longer this pause's.
  if (pausedFor(userId)) markPush(on, userId);
};

let resuming: Promise<void> | null = null;

/**
 * In a browser whose reminders were paused as a sign-in lapsed (`endPushMark`):
 * on again if it was `userId`'s, who is signed in now; ended if anyone else's.
 * Nothing in the app (`keepPushToken`) or without a pause. Never rejects: a
 * failure is logged, and leaves them paused for the next load. One at a time,
 * so whoever asks whether they are on can wait for it.
 */
export const resumeBrowserReminders = (userId: string): Promise<void> => {
  if (isNativeApp() || readPushMark()?.state !== "paused") return resuming ?? Promise.resolve();
  if (!pausedFor(userId)) {
    dropPushMark();
    return Promise.resolve();
  }
  return (resuming ??= resume(userId)
    // The name alone: a message could hold the push address.
    .catch((e: unknown) =>
      console.error(
        "Couldn't turn this browser's reminders back on",
        e instanceof Error ? e.name : "unknown error",
      ),
    )
    .finally(() => (resuming = null)));
};
