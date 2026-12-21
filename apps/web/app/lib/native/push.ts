import type { PushDeviceInput } from "@caretook/data/domain";
import type { Unlisten } from "./platform";

import { isAppPath, pushPathIn } from "../app-shell/pushPath";
import { isNativeApp, nativePlatform, onResume } from "./platform";
import { markPush, pushMarked } from "./pushMark";

// Push on the phone: the token Apple or Google gives this install, and the
// tap on a reminder. Only the native build reaches the plugin (a dynamic
// import behind the build target), so the web bundle doesn't carry it. An
// iPhone's token is Apple's own (no Firebase on iOS); an Android phone's is
// FCM's, and needs the app built with google-services.json.

/**
 * Which of Apple's hosts this build's token is for: `production` for a
 * release (TestFlight, the store: `VITE_APNS_ENVIRONMENT`, set by the
 * release build), else `sandbox` (a build run from Xcode).
 */
const apnsEnvironment = () =>
  import.meta.env.VITE_APNS_ENVIRONMENT === "production" ? ("production" as const) : ("sandbox" as const);

/** The longest the phone is waited on for its token, once allowed. */
const TOKEN_MS = 20_000;

const plugin = async () => (await import("@capacitor/push-notifications")).PushNotifications;

/** An error's name alone: a message could hold the token. */
const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown error");

/** Register with Apple or Google and wait for this install's token. */
const tokenOf = async (): Promise<string> => {
  const push = await plugin();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const handles: { remove(): Promise<void> }[] = [];
  try {
    return await new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => reject(new DOMException("No token", "TimeoutError")), TOKEN_MS);
      void Promise.all([
        push.addListener("registration", ({ value }) => resolve(value)),
        push.addListener("registrationError", () => reject(new Error("registrationError"))),
      ]).then(async (added) => {
        handles.push(...added);
        await push.register();
      }, reject);
    });
  } finally {
    clearTimeout(timer);
    await Promise.all(handles.map((handle) => handle.remove()));
  }
};

/** The device as the server takes it, from this install's token. */
const deviceOf = (token: string): PushDeviceInput =>
  nativePlatform() === "ios"
    ? { kind: "apns", token: token.toLowerCase(), environment: apnsEnvironment() }
    : { kind: "fcm", token };

/** This phone's device when notifications are allowed, else null. Never asks, never throws. */
export async function nativePushDevice(): Promise<PushDeviceInput | null> {
  if (!isNativeApp()) return null;
  try {
    const push = await plugin();
    if ((await push.checkPermissions()).receive !== "granted") return null;
    return deviceOf(await tokenOf());
  } catch (e) {
    console.error("Couldn't read this phone's push token", errorName(e));
    return null;
  }
}

/**
 * What the phone says of notifications, without asking the person: allowed,
 * refused for good (only Settings can change it), not asked yet, or unknown
 * (it couldn't be read; logged).
 */
export async function nativePushPermission(): Promise<"allowed" | "blocked" | "notAsked" | "unknown"> {
  try {
    const { receive } = await (await plugin()).checkPermissions();
    return receive === "granted" ? "allowed" : receive === "denied" ? "blocked" : "notAsked";
  } catch (e) {
    console.error("Couldn't read this phone's notification permission", errorName(e));
    return "unknown";
  }
}

/** The new device, or why there's none: refused for good, not allowed this time, or a failure (logged). */
export type NativePushStart = { device: PushDeviceInput } | { refused: "blocked" | "dismissed" | "failed" };

/** Ask to notify (only now, on the press) and get this phone's token. Never throws. */
export async function startNativePush(): Promise<NativePushStart> {
  try {
    const push = await plugin();
    let { receive } = await push.checkPermissions();
    if (receive !== "granted" && receive !== "denied") ({ receive } = await push.requestPermissions());
    if (receive === "denied") return { refused: "blocked" };
    if (receive !== "granted") return { refused: "dismissed" };
    return { device: deviceOf(await tokenOf()) };
  } catch (e) {
    console.error("Couldn't start push on this phone", errorName(e));
    return { refused: "failed" };
  }
}

/** The app path a tapped push opens, or null: only /app and under it. */
export const pushTapPath = (data: unknown): string | null => pushPathIn(data, isAppPath);

/** The token save under way (`keepPushToken`): resolves, never rejects, with the last device saved, or null. */
let tokenSave: Promise<PushDeviceInput | null> = Promise.resolve(null);

/**
 * Wait out a token save already sent, so what is asked or changed next comes
 * after it on the server; resolves with the device it last saved (its token
 * may be newer than the one the caller holds), or null.
 */
export const pushTokenSettled = () => tokenSave;

/**
 * Keep the server's copy of this phone's token right while reminders are on
 * (in the app only): Apple and Google change it now and then, and the old one
 * then reaches nothing. `save` is called with the device when the app starts,
 * and later only when the token is a new one or the last save failed (tried
 * again each time the app comes back to the front). Never asks the person.
 */
export function keepPushToken(save: (device: PushDeviceInput) => Promise<unknown>): Unlisten {
  if (!isNativeApp()) return () => {};
  let saved: string | null = null;
  let removed = false;
  let handle: { remove(): Promise<void> } | undefined;
  const keep = (token: string) => {
    if (removed || !pushMarked() || token === saved) return;
    saved = token;
    const device = deviceOf(token);
    const before = tokenSave;
    tokenSave = before.then(async (last) => {
      // Turned off, or signed out, while an earlier save was under way.
      if (!pushMarked()) {
        saved = null;
        return last;
      }
      try {
        await save(device);
        return device;
      } catch (e) {
        saved = null;
        console.error("Couldn't save this phone's push token", errorName(e));
        // It may have reached the server all the same: turning off covers it.
        return device;
      }
    });
  };
  // `nativePushDevice` registers again; its token comes to the listener too.
  const check = async () => {
    if (pushMarked()) await nativePushDevice();
  };
  void plugin()
    .then((push) => push.addListener("registration", ({ value }) => keep(value)))
    .then((added) => {
      if (removed) return added.remove();
      handle = added;
      return check();
    })
    .catch((e: unknown) => console.error("Couldn't listen for this phone's push token", errorName(e)));
  const stop = onResume(() => void check());
  return () => {
    removed = true;
    stop();
    void handle?.remove();
  };
}

/**
 * End this phone's pushes without the server (sign-out, which may be offline):
 * its token is given up, so nothing sent to it shows. Only where reminders
 * were turned on: an Android build without google-services.json can't be
 * asked. Never throws.
 */
export async function endNativePush(): Promise<void> {
  if (!isNativeApp() || !pushMarked()) return;
  markPush(false);
  try {
    await (await plugin()).unregister();
  } catch (e) {
    console.error("Couldn't end push on this phone", errorName(e));
  }
}

/** Call `fn` with the app path of each push tapped (in the app only). */
export function onPushTap(fn: (path: string) => void): Unlisten {
  if (!isNativeApp()) return () => {};
  let handle: { remove(): Promise<void> } | undefined;
  let removed = false;
  void plugin()
    .then((push) =>
      push.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const path = pushTapPath(notification.data);
        if (path) fn(path);
      }),
    )
    .then((added) => {
      if (removed) void added.remove();
      else handle = added;
    })
    .catch((e: unknown) => console.error("Couldn't listen for push taps", errorName(e)));
  return () => {
    removed = true;
    void handle?.remove();
  };
}
