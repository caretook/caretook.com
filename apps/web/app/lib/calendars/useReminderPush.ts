import type { PushDeviceInput } from "@caretook/data/domain";

import { pushDeviceKeyOf } from "@caretook/data/domain";
import { useCallback, useEffect, useState } from "react";
import { currentDevice, startPushOnDevice } from "~/lib/admin/pushDevice";
import { rpc } from "~/lib/core/rpc";
import { isNativeApp, nativePlatform } from "~/lib/native/platform";
import { markPush, pushMarked } from "~/lib/native/pushMark";
import { nativePushDevice, nativePushPermission, pushTokenSettled, startNativePush } from "~/lib/native/push";

// Event reminders pushed to the device in hand: the phone (Apple's or
// Google's token) in the app, the browser (a web push subscription) on the
// web. Whether it is on is the server's to say; the device only says whether
// it can. Permission is asked only on the press that turns it on. Turning it
// off leaves the device's subscription alone: a staff member's browser may
// use the same one for /admin's notifications.

/** `hidden`: this device can't (an old browser, push not set up, offline when read). */
export type ReminderPushState = "hidden" | "checking" | "blocked" | "off" | "on";

export type ReminderPushProblem = "dismissed" | "failed" | "notSaved";

const browserCanPush = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

const webDevice = (device: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}): PushDeviceInput => ({
  kind: "web",
  ...device,
});

type Look = { state: ReminderPushState; publicKey: string | null; device?: PushDeviceInput };

/** The device in hand and whether it's on, without asking anything of the person. */
const look = async (userId: string): Promise<Look> => {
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
    markPush(on, userId);
    return { state: on ? "on" : "off", publicKey: null, device };
  }
  if (!browserCanPush()) return { state: "hidden", publicKey: null };
  const { publicKey } = await rpc.push.device.setup();
  if (!publicKey) return { state: "hidden", publicKey };
  if (Notification.permission === "denied") return { state: "blocked", publicKey };
  const subscribed = await currentDevice();
  if (!subscribed) return { state: "off", publicKey };
  const device = webDevice(subscribed);
  const { on } = await rpc.push.device.status(pushDeviceKeyOf(device));
  return { state: on ? "on" : "off", publicKey, device };
};

/** Ask (on the press) and get the device: the browser's existing subscription is kept. */
const start = async (
  publicKey: string | null,
): Promise<{ device: PushDeviceInput } | { refused: "blocked" | "dismissed" | "failed" }> => {
  if (isNativeApp()) return startNativePush();
  if (!publicKey) return { refused: "failed" };
  const existing = Notification.permission === "granted" ? await currentDevice() : null;
  if (existing) return { device: webDevice(existing) };
  const started = await startPushOnDevice(publicKey);
  return "device" in started ? { device: webDevice(started.device) } : started;
};

/** `userId`: the member whose reminders they are, for the phone's mark (`pushMark.ts`). */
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
    try {
      const started = await start(publicKey);
      if ("refused" in started) {
        if (started.refused === "blocked") setState("blocked");
        else setProblem(started.refused);
        return;
      }
      await rpc.push.device.turnOn(started.device);
      if (isNativeApp()) markPush(true, userId);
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
    try {
      const held =
        device ??
        (isNativeApp()
          ? await nativePushDevice()
          : await currentDevice().then((found) => found && webDevice(found)));
      // The server still sends to a device we can't name: it stays on, and the person can try again.
      if (!held) return setProblem("notSaved");
      // The mark first, so no token is saved from here on; then one already
      // on its way (`keepPushToken`), which must not turn reminders back on.
      if (isNativeApp()) markPush(false, userId);
      const last = isNativeApp() ? await pushTokenSettled() : null;
      await rpc.push.device.turnOff(pushDeviceKeyOf(held));
      if (last && last.kind !== "web" && held.kind !== "web" && last.token !== held.token)
        await rpc.push.device.turnOff(pushDeviceKeyOf(last));
      setState("off");
    } catch {
      if (isNativeApp()) markPush(true, userId);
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
