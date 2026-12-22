import type { PushDeviceInput } from "@caretook/data/domain";

import { pushDeviceKeyOf } from "@caretook/data/domain";
import { useCallback, useEffect, useState } from "react";
import { startPushOnDevice } from "~/lib/admin/pushDevice";
import { browserCanPush, resumeBrowserReminders, webDevice } from "~/lib/calendars/browserReminders";
import { confirmedSessionId } from "~/lib/auth/signOutMarks";
import { rpc } from "~/lib/core/rpc";
import { isNativeApp, nativePlatform } from "~/lib/native/platform";
import { markPush, pushMarkDue, pushMarked } from "~/lib/native/pushMark";
import { nativePushDevice, nativePushPermission, pushTokenSettled, startNativePush } from "~/lib/native/push";

// Reminders pushed to the device in hand: the phone (Apple's or
// Google's token) in the app, the browser (a web push subscription) on the
// web. Whether it is on is the server's to say; the device only says whether
// it can. Permission is asked only on the press that turns it on. Turning it
// off leaves the device's subscription alone: a staff member's browser may
// use the same one for /admin's notifications.

/**
 * `unsupported`: this browser has no web push, now or later.
 * `hidden`: nothing to say (push not set up on the server for this kind of device, or offline when read).
 */
export type ReminderPushState = "hidden" | "unsupported" | "checking" | "blocked" | "off" | "on";

export type ReminderPushProblem = "dismissed" | "failed" | "notSaved";

type Look = { state: ReminderPushState; publicKey: string | null; device?: PushDeviceInput };

/** `userId`'s mark, from an answer asked for under `session`: not once they have signed out meanwhile. */
const markIfStill = (session: string | null, ...mark: Parameters<typeof markPush>) => {
  if (confirmedSessionId() === session) markPush(...mark);
};

/** The device in hand and whether it's on, without asking anything of the person. */
const look = async (userId: string): Promise<Look> => {
  const session = confirmedSessionId();
  if (isNativeApp()) {
    // A switch that turns on where the server can't reach this kind of phone would promise nothing.
    const reach = await rpc.push.device.setup();
    if (!(nativePlatform() === "ios" ? reach.apns : reach.fcm)) return { state: "hidden", publicKey: null };
    const permission = await nativePushPermission();
    if (permission === "blocked") return { state: "blocked", publicKey: null };
    if (permission === "notAsked") return { state: "off", publicKey: null };
    const device = await nativePushDevice();
    // A token that can't be read just now leaves reminders as they were.
    if (!device) return { state: pushMarked() ? "on" : "off", publicKey: null };
    // Reading the token may have started its save: ask once that is done.
    await pushTokenSettled();
    const { on } = await rpc.push.device.status(pushDeviceKeyOf(device));
    markIfStill(session, on, userId);
    return { state: on ? "on" : "off", publicKey: null, device };
  }
  // Asked first, so offline nothing is said of any browser.
  const { publicKey } = await rpc.push.device.setup();
  if (!browserCanPush()) return { state: "unsupported", publicKey: null };
  if (!publicKey) return { state: "hidden", publicKey };
  if (Notification.permission === "denied") return { state: "blocked", publicKey };
  // Back from a lapsed sign-in, they may be on their way on again: ask once that is done.
  await resumeBrowserReminders(userId);
  const device = await webDevice();
  if (!device) return { state: "off", publicKey };
  const { on } = await rpc.push.device.status(pushDeviceKeyOf(device));
  // On with no mark yet: saved under this sign-in or an older one, so named by none, and saved
  // again at the next check. Off only once nothing is due: a save that failed is tried again.
  if (on && !pushMarked()) markIfStill(session, true, userId);
  if (!on && !pushMarkDue(userId)) markIfStill(session, false, userId);
  return { state: on ? "on" : "off", publicKey, device };
};

/** Ask (on the press) and get the device: the browser's existing subscription is kept. */
const start = async (
  publicKey: string | null,
): Promise<{ device: PushDeviceInput } | { refused: "blocked" | "dismissed" | "failed" }> => {
  if (isNativeApp()) return startNativePush();
  if (!publicKey) return { refused: "failed" };
  const existing = Notification.permission === "granted" ? await webDevice() : null;
  if (existing) return { device: existing };
  const started = await startPushOnDevice(publicKey);
  return "device" in started ? { device: { kind: "web", ...started.device } } : started;
};

/** `userId`: the member whose reminders they are, for this device's mark (`pushMark.ts`). */
export function useReminderPush(userId: string) {
  const [state, setState] = useState<ReminderPushState>("checking");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [device, setDevice] = useState<PushDeviceInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReminderPushProblem | null>(null);

  useEffect(() => {
    let live = true;
    look(userId).then(
      (found) => {
        if (!live) return;
        setPublicKey(found.publicKey);
        setDevice(found.device ?? null);
        setState(found.state);
      },
      () => live && setState("hidden"),
    );
    return () => {
      live = false;
    };
  }, [userId]);

  const turnOn = useCallback(async () => {
    setProblem(null);
    setBusy(true);
    const session = confirmedSessionId();
    try {
      const started = await start(publicKey);
      if ("refused" in started) {
        if (started.refused === "blocked") setState("blocked");
        else setProblem(started.refused);
        return;
      }
      await rpc.push.device.turnOn(started.device);
      markIfStill(session, true, userId, session);
      setDevice(started.device);
      setState("on");
    } catch {
      setProblem("notSaved");
    } finally {
      setBusy(false);
    }
  }, [publicKey, userId]);

  const turnOff = useCallback(async () => {
    setProblem(null);
    setBusy(true);
    const session = confirmedSessionId();
    try {
      const held = device ?? (await (isNativeApp() ? nativePushDevice() : webDevice()));
      // The server still sends to a device we can't name: it stays on, and the person can try again.
      if (!held) return setProblem("notSaved");
      // The mark first, so no token is saved from here on; then one already
      // on its way (`keepPushToken`), which must not turn reminders back on.
      markPush(false, userId);
      const last = isNativeApp() ? await pushTokenSettled() : null;
      await rpc.push.device.turnOff(pushDeviceKeyOf(held));
      if (last && last.kind !== "web" && held.kind !== "web" && last.token !== held.token)
        await rpc.push.device.turnOff(pushDeviceKeyOf(last));
      setState("off");
    } catch {
      markIfStill(session, true, userId, session);
      setProblem("notSaved");
    } finally {
      setBusy(false);
    }
  }, [device, userId]);

  return {
    state,
    busy,
    problem,
    turnOn: () => void turnOn(),
    turnOff: () => void turnOff(),
  };
}
