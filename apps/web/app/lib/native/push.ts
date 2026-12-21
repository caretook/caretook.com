import type { PushDeviceInput } from "@caretook/data/domain";
import type { Unlisten } from "./platform";

import { isNativeApp, nativePlatform } from "./platform";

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

/** Whether the phone has refused notifications for good (only Settings can change it). */
export async function nativePushBlocked(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    return (await (await plugin()).checkPermissions()).receive === "denied";
  } catch {
    return false;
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
export const pushTapPath = (data: unknown): string | null => {
  const path = typeof data === "object" && data !== null ? (data as { path?: unknown }).path : undefined;
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const base = "https://caretook.invalid";
  try {
    const url = new URL(path, base);
    const inApp = url.pathname === "/app" || url.pathname.startsWith("/app/");
    return url.origin === base && inApp ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
};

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
