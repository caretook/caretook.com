import type { PushDeviceInput } from "@caretook/data/domain";

import { currentDevice, startPushOnDevice } from "../admin/pushDevice";
import { confirmedSessionId } from "../auth/signOutMarks";
import { rpc } from "../core/rpc";
import { isNativeApp } from "../native/platform";
import { dropPushMark, markPush, pushMarkDue, readPushMark } from "../native/pushMark";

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

const resume = async (userId: string) => {
  // Permission taken back since: nothing to turn on, and never asked for here.
  if (!browserCanPush() || Notification.permission !== "granted") return dropPushMark();
  const before = JSON.stringify(readPushMark());
  const session = confirmedSessionId();
  let device = await webDevice();
  if (!device) {
    // The browser dropped its subscription meanwhile: a new one, as permission is still given.
    const { publicKey } = await rpc.push.device.setup();
    const started = publicKey ? await startPushOnDevice(publicKey) : null;
    if (!started || !("device" in started)) return;
    device = { kind: "web", ...started.device };
  }
  // For this person alone: another tab may have signed someone else in by now.
  const { on } = await rpc.push.device.keep(device, { context: { forUser: userId } });
  // Signed out, or switched, meanwhile: the mark is no longer the one this began with.
  if (JSON.stringify(readPushMark()) === before) markPush(on, userId, session);
};

let resuming: Promise<void> | null = null;

/**
 * Settle this browser's reminders for `userId`, who is signed in now, when
 * their mark is due (`pushMarkDue`): saved again under this sign-in if they are
 * theirs, ended if anyone else's. Nothing in the app (`keepPushToken`). Never
 * rejects: a failure is logged, and the mark stays due for the next session
 * check. One at a time, so whoever asks whether they are on can wait for it.
 */
export const resumeBrowserReminders = (userId: string): Promise<void> => {
  if (isNativeApp()) return Promise.resolve();
  if (resuming) return resuming;
  if (!pushMarkDue(userId)) return Promise.resolve();
  if (readPushMark()?.owner !== userId) {
    dropPushMark();
    return Promise.resolve();
  }
  return (resuming = resume(userId)
    // The name alone: a message could hold the push address.
    .catch((e: unknown) =>
      console.error(
        "Couldn't turn this browser's reminders back on",
        e instanceof Error ? e.name : "unknown error",
      ),
    )
    .finally(() => (resuming = null)));
};
