import type { PushDeviceInput } from "@caretook/data/domain";

import { pushDeviceKeyOf } from "@caretook/data/domain";
import { useCallback, useEffect, useState } from "react";
import { currentDevice, startPushOnDevice } from "~/lib/admin/pushDevice";
import { rpc } from "~/lib/core/rpc";
import { isNativeApp } from "~/lib/native/platform";
import { nativePushBlocked, nativePushDevice, startNativePush } from "~/lib/native/push";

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

/** The device in hand and whether it's on, without asking anything of the person. */
const look = async (): Promise<{ state: ReminderPushState; publicKey: string | null }> => {
  if (isNativeApp()) {
    if (await nativePushBlocked()) return { state: "blocked", publicKey: null };
    const device = await nativePushDevice();
    if (!device) return { state: "off", publicKey: null };
    const { on } = await rpc.push.device.status(pushDeviceKeyOf(device));
    return { state: on ? "on" : "off", publicKey: null };
  }
  if (!browserCanPush()) return { state: "hidden", publicKey: null };
  const { publicKey } = await rpc.push.device.setup();
  if (!publicKey) return { state: "hidden", publicKey };
  if (Notification.permission === "denied") return { state: "blocked", publicKey };
  const subscribed = await currentDevice();
  if (!subscribed) return { state: "off", publicKey };
  const { on } = await rpc.push.device.status({ kind: "web", endpoint: subscribed.endpoint });
  return { state: on ? "on" : "off", publicKey };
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

export function useReminderPush() {
  const [state, setState] = useState<ReminderPushState>("checking");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [device, setDevice] = useState<PushDeviceInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReminderPushProblem | null>(null);

  useEffect(() => {
    let live = true;
    look().then(
      (found) => {
        if (!live) return;
        setPublicKey(found.publicKey);
        setState(found.state);
      },
      () => live && setState("hidden"),
    );
    return () => {
      live = false;
    };
  }, []);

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
      setDevice(started.device);
      setState("on");
    } catch {
      setProblem("notSaved");
    } finally {
      setBusy(false);
    }
  }, [publicKey]);

  const turnOff = useCallback(async () => {
    setProblem(null);
    setBusy(true);
    try {
      const held =
        device ??
        (isNativeApp()
          ? await nativePushDevice()
          : await currentDevice().then((found) => found && webDevice(found)));
      if (held) await rpc.push.device.turnOff(pushDeviceKeyOf(held));
      setState("off");
    } catch {
      setProblem("notSaved");
    } finally {
      setBusy(false);
    }
  }, [device]);

  return {
    state,
    busy,
    problem,
    turnOn: () => void turnOn(),
    turnOff: () => void turnOff(),
  };
}
