import type { PushDeviceInput } from "@caretook/data/domain";
import type { Unlisten } from "./platform";
import type { PushSpared } from "./pushMark";

import { isAppPath, pushPathIn } from "../app-shell/pushPath";
import { confirmedSessionId } from "../auth/signOutMarks";
import { isNativeApp, nativePlatform, onResume } from "./platform";
import { dropPushMark, endPushMark, markPush, pushMarked, readPushMark } from "./pushMark";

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

/** The plugin's module, never the plugin itself out of an async function: it would hang (./tokenStore.ts). */
const loadPlugin = () => import("@capacitor/push-notifications");

/** An error's name alone: a message could hold the token. */
const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown error");

/** Register with Apple or Google and wait for this install's token. */
const tokenOf = async (): Promise<string> => {
  const { PushNotifications: push } = await loadPlugin();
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
    const { PushNotifications: push } = await loadPlugin();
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
    const { receive } = await (await loadPlugin()).PushNotifications.checkPermissions();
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
    const { PushNotifications: push } = await loadPlugin();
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

/** The longest one token save may take, as the push senders' limit: the next one, and the switch, wait on it. */
export const TOKEN_SAVE_MS = 10_000;

/** `run` with a signal that ends it after `TOKEN_SAVE_MS`; rejects with a `TimeoutError` then, whatever `run` does. */
const inSaveTime = async (run: (signal: AbortSignal) => Promise<unknown>) => {
  const end = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new DOMException("The push token's save timed out", "TimeoutError");
      reject(error);
      end.abort(error);
    }, TOKEN_SAVE_MS);
  });
  try {
    await Promise.race([run(end.signal), late]);
  } finally {
    clearTimeout(timer);
  }
};

/** The token last saved by `keepPushToken`; null to save the next one whatever it is. */
let saved: string | null = null;
/** The sign-in it was saved under, null when `keepPushToken` saved none (the press did): the server's copy goes when that ends. */
let savedUnder: string | null = null;

/**
 * Tells of who is signed in on this phone: calls `fn` with their id now, if
 * anyone is, and each time a session check confirms someone.
 */
export type SignedIn = (fn: (userId: string) => void) => Unlisten;

/**
 * Keep the server's copy of this phone's token right while reminders are on
 * (in the app only): Apple and Google change it now and then, and the old one
 * then reaches nothing. `save` is called with the device when the app starts,
 * and later only when the token is a new one or the last save failed (tried
 * again each time the app comes back to the front). A save is given
 * `TOKEN_SAVE_MS`, then its `signal` ends it and it counts as failed. It is saved again too once
 * `signedIn` names its owner under another sign-in than it was saved under: a
 * password change replaces theirs, and the server's copy goes with the old one. Reminders paused as their
 * owner's sign-in lapsed come back on once `signedIn` names that person, and
 * end once it names anyone else. Never asks the person.
 */
export function keepPushToken(
  save: (device: PushDeviceInput, signal: AbortSignal) => Promise<unknown>,
  signedIn: SignedIn,
): Unlisten {
  if (!isNativeApp()) return () => {};
  saved = null;
  savedUnder = null;
  let removed = false;
  let handle: { remove(): Promise<void> } | undefined;
  const keep = (token: string) => {
    if (removed || !pushMarked() || token === saved) return;
    saved = token;
    savedUnder = confirmedSessionId();
    const device = deviceOf(token);
    const before = tokenSave;
    tokenSave = before.then(async (last) => {
      // Turned off, or signed out, while an earlier save was under way.
      if (!pushMarked()) {
        saved = null;
        return last;
      }
      try {
        await inSaveTime((signal) => save(device, signal));
        return device;
      } catch (e) {
        saved = null;
        const why = errorName(e);
        console.error("Couldn't save this phone's push token", why === "TimeoutError" ? "timed out" : why);
        // It may have reached the server all the same: turning off covers it.
        return device;
      }
    });
  };
  // `nativePushDevice` registers again; its token comes to the listener too.
  const check = async () => {
    if (pushMarked()) await nativePushDevice();
  };
  void loadPlugin()
    .then(({ PushNotifications }) =>
      PushNotifications.addListener("registration", ({ value }) => keep(value)),
    )
    .then((added) => {
      if (removed) return added.remove();
      handle = added;
      return check();
    })
    .catch((e: unknown) => console.error("Couldn't listen for this phone's push token", errorName(e)));
  const stops = [
    onResume(() => void check()),
    signedIn((userId) => {
      const mark = readPushMark();
      if (mark?.state === "on" && mark.owner === userId && savedUnder !== confirmedSessionId()) {
        saved = null;
        return void check();
      }
      if (mark?.state !== "paused") return;
      if (mark.owner !== userId) return dropPushMark();
      markPush(true, userId);
      void check();
    }),
  ];
  return () => {
    removed = true;
    stops.forEach((stop) => stop());
    void handle?.remove();
  };
}

/**
 * End this phone's pushes without the server (sign-out, a lapsed sign-in,
 * another person's; it may be offline): its token is given up, so nothing sent
 * to it shows. All but what `spared` says. Only where reminders were turned
 * on: an Android build without google-services.json can't be asked. Never throws.
 */
export async function endNativePush(spared?: PushSpared): Promise<void> {
  if (!isNativeApp() || !endPushMark(spared)) return;
  // The same token may come back with the next sign-in: it must be saved again.
  saved = null;
  try {
    await (await loadPlugin()).PushNotifications.unregister();
  } catch (e) {
    console.error("Couldn't end push on this phone", errorName(e));
  }
}

/** Call `fn` with the app path of each push tapped (in the app only). */
export function onPushTap(fn: (path: string) => void): Unlisten {
  if (!isNativeApp()) return () => {};
  let handle: { remove(): Promise<void> } | undefined;
  let removed = false;
  void loadPlugin()
    .then(({ PushNotifications }) =>
      PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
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
