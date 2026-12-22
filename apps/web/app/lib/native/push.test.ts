import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The push plugin, mocked: what the phone allows, the token it gives, and the
// taps it reports. Every token is made up.
const plugin = vi.hoisted(() => ({
  receive: "prompt",
  afterAsking: "granted",
  token: null as string | null,
  listeners: new Map<string, Set<(event: unknown) => void>>(),
  unregistered: 0,
  removed: [] as string[],
}));
const appResume = vi.hoisted(() => ({ fn: null as (() => void) | null }));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (_event: string, fn: () => void) => {
      appResume.fn = fn;
      return Promise.resolve({ remove: () => Promise.resolve() });
    },
  },
}));
vi.mock("@capacitor/push-notifications", () => {
  const PushNotifications = {
    checkPermissions: () => Promise.resolve({ receive: plugin.receive }),
    requestPermissions: () => {
      plugin.receive = plugin.afterAsking;
      return Promise.resolve({ receive: plugin.receive });
    },
    addListener: (event: string, fn: (event: unknown) => void) => {
      const fns = plugin.listeners.get(event) ?? new Set();
      plugin.listeners.set(event, fns.add(fn));
      return Promise.resolve({
        remove: () => {
          fns.delete(fn);
          plugin.removed.push(event);
          return Promise.resolve();
        },
      });
    },
    unregister: () => Promise.resolve(void plugin.unregistered++),
    register: () => {
      const answer = plugin.token
        ? () => tell("registration", { value: plugin.token })
        : () => tell("registrationError", { error: "no Firebase" });
      setTimeout(answer, 0);
      return Promise.resolve();
    },
  };
  // As Capacitor's proxy does, it answers any property, `then` too, with a call: a promise resolved to it hangs.
  return {
    PushNotifications: new Proxy(PushNotifications, {
      get: (target, name: string) =>
        name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
    }),
  };
});

import {
  endNativePush,
  keepPushToken,
  nativePushDevice,
  onPushTap,
  pushTapPath,
  pushTokenSettled,
  startNativePush,
  TOKEN_SAVE_MS,
} from "./push";
import { rememberSessionId } from "../auth/signOutMarks";
import { markPush, pushMarked, readPushMark } from "./pushMark";

const APNS_TOKEN = "AB12".repeat(16);
/** What ends a save that takes too long. */
const SIGNAL = expect.any(AbortSignal) as AbortSignal;
/** The phone tells the app's listeners of `event`. */
function tell(event: string, value: unknown) {
  for (const fn of plugin.listeners.get(event) ?? []) fn(value);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const asPhone = (platform: "ios" | "android") => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
};

beforeEach(() => {
  Object.assign(plugin, {
    receive: "prompt",
    afterAsking: "granted",
    token: APNS_TOKEN,
    removed: [],
    unregistered: 0,
  });
  plugin.listeners.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("startNativePush", () => {
  it("asks on the press and gives an iPhone's token, lower case, for Apple's sandbox in a build from Xcode", async () => {
    asPhone("ios");
    await expect(startNativePush()).resolves.toEqual({
      device: { kind: "apns", token: APNS_TOKEN.toLowerCase(), environment: "sandbox" },
    });
    expect(plugin.removed.sort()).toEqual(["registration", "registrationError"]);
  });

  it("gives a release build's token for Apple's production host, and an Android phone's as FCM's", async () => {
    asPhone("ios");
    vi.stubEnv("VITE_APNS_ENVIRONMENT", "production");
    await expect(startNativePush()).resolves.toMatchObject({ device: { environment: "production" } });
    asPhone("android");
    plugin.token = "fictional:android-token";
    await expect(startNativePush()).resolves.toEqual({
      device: { kind: "fcm", token: "fictional:android-token" },
    });
  });

  it("says why there's no device: refused for good, not allowed, or no token", async () => {
    asPhone("android");
    plugin.receive = "denied";
    await expect(startNativePush()).resolves.toEqual({ refused: "blocked" });
    plugin.receive = "prompt";
    plugin.afterAsking = "prompt";
    await expect(startNativePush()).resolves.toEqual({ refused: "dismissed" });
    plugin.receive = "granted";
    plugin.token = null;
    await expect(startNativePush()).resolves.toEqual({ refused: "failed" });
  });
});

describe("nativePushDevice", () => {
  it("never asks: no device until notifications are allowed, and none on the web", async () => {
    asPhone("ios");
    await expect(nativePushDevice()).resolves.toBeNull();
    expect(plugin.receive).toBe("prompt");
    plugin.receive = "granted";
    await expect(nativePushDevice()).resolves.toMatchObject({ kind: "apns" });
    vi.stubEnv("BUILD_TARGET", "web");
    await expect(nativePushDevice()).resolves.toBeNull();
  });
});

/** Who is signed in on the phone: `tell` is a session check's answer. */
const signIns = {
  now: null as string | null,
  fn: null as ((userId: string) => void) | null,
  follow: (fn: (userId: string) => void) => {
    signIns.fn = fn;
    if (signIns.now) fn(signIns.now);
    return () => void (signIns.fn = null);
  },
  tell: (userId: string) => {
    signIns.now = userId;
    signIns.fn?.(userId);
  },
};

describe("a phone with reminders on", () => {
  // No page here: a stand-in for its storage.
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    asPhone("android");
    plugin.receive = "granted";
    signIns.now = null;
  });

  it("saves its token when the app starts, and again only when it changes or the save failed", async () => {
    markPush(true, "u1");
    const save = vi.fn().mockResolvedValue({ on: true });
    const stop = keepPushToken(save, signIns.follow);
    await vi.waitFor(() =>
      expect(save).toHaveBeenCalledExactlyOnceWith({ kind: "fcm", token: APNS_TOKEN }, SIGNAL),
    );
    save.mockRejectedValueOnce(new Error("offline"));
    tell("registration", { value: "fictional:new-token" });
    await settle();
    tell("registration", { value: "fictional:new-token" });
    await settle();
    tell("registration", { value: "fictional:new-token" });
    await settle();
    expect(save).toHaveBeenCalledTimes(3);
    expect(save).toHaveBeenLastCalledWith({ kind: "fcm", token: "fictional:new-token" }, SIGNAL);
    // Back from the background, the phone is asked for its token again.
    plugin.token = "fictional:newer-token";
    appResume.fn?.();
    await vi.waitFor(() =>
      expect(save).toHaveBeenLastCalledWith({ kind: "fcm", token: "fictional:newer-token" }, SIGNAL),
    );
    stop();
  });

  it("saves the same token again once a password change has replaced its owner's sign-in", async () => {
    markPush(true, "u1");
    rememberSessionId("s1");
    const save = vi.fn().mockResolvedValue(true);
    const stop = keepPushToken(save, signIns.follow);
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    // A check of the same sign-in changes nothing, nor does someone else's.
    signIns.tell("u1");
    await settle();
    rememberSessionId("s2");
    signIns.tell("u2");
    await settle();
    expect(save).toHaveBeenCalledOnce();
    signIns.tell("u1");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]![0]).toEqual(save.mock.calls[0]![0]);
    signIns.tell("u1");
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    stop();
  });

  it("saves it after a password change too when reminders were turned on since the app started", async () => {
    rememberSessionId("s1");
    const save = vi.fn().mockResolvedValue(true);
    const stop = keepPushToken(save, signIns.follow);
    signIns.tell("u1");
    await settle();
    // The press saves the device itself, then marks it.
    markPush(true, "u1");
    rememberSessionId("s2");
    signIns.tell("u1");
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    stop();
  });

  it("lets turning off wait for a save already sent, and starts none after", async () => {
    markPush(true, "u1");
    let answer = () => {};
    const save = vi.fn(() => new Promise<void>((resolve) => (answer = resolve)));
    const stop = keepPushToken(save, signIns.follow);
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    // Another token comes, then the person turns reminders off, the first save still out.
    tell("registration", { value: "fictional:later-token" });
    markPush(false, "u1");
    let settled = false;
    const waiting = pushTokenSettled().then((last) => ((settled = true), last));
    await settle();
    expect(settled).toBe(false);
    answer();
    await expect(waiting).resolves.toEqual({ kind: "fcm", token: APNS_TOKEN });
    expect(save).toHaveBeenCalledOnce();
    stop();
  });

  it("gives up a save that never answers, so the switch isn't held and the next save runs", async () => {
    markPush(true, "u1");
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const save = vi.fn((_device: unknown, ends: AbortSignal) => {
        signal = ends;
        return new Promise<void>(() => undefined);
      });
      const stop = keepPushToken(save, signIns.follow);
      await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
      const settled = pushTokenSettled();
      await vi.advanceTimersByTimeAsync(TOKEN_SAVE_MS);
      // It may have reached the server: turning off is told of it.
      await expect(settled).resolves.toEqual({ kind: "fcm", token: APNS_TOKEN });
      expect(signal?.aborted).toBe(true);
      save.mockResolvedValue(undefined);
      tell("registration", { value: APNS_TOKEN });
      await pushTokenSettled();
      expect(save).toHaveBeenCalledTimes(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("registers nothing where reminders are off, and gives its token up when the person signs out", async () => {
    const save = vi.fn();
    const stop = keepPushToken(save, signIns.follow);
    await settle();
    tell("registration", { value: "fictional:other" });
    expect(save).not.toHaveBeenCalled();
    await endNativePush();
    expect(plugin.unregistered).toBe(0);
    markPush(true, "u1");
    await endNativePush();
    expect(plugin.unregistered).toBe(1);
    expect(pushMarked()).toBe(false);
    stop();
  });
});

describe("a phone whose member's sign-in lapses", () => {
  let save: ReturnType<typeof vi.fn<(device: unknown) => Promise<unknown>>>;
  let stop: () => void;
  /** An iPhone, whose token is the same after the lapse, with `u1`'s reminders on and saved. */
  beforeEach(async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    asPhone("ios");
    plugin.receive = "granted";
    signIns.now = null;
    markPush(true, "u1");
    save = vi.fn((_device: unknown) => Promise.resolve({ on: true }));
    stop = keepPushToken(save, signIns.follow);
    signIns.tell("u1");
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    await endNativePush({ pauseFor: "u1" });
  });
  afterEach(() => stop());

  it("pauses them, the token given up and nothing saved until someone signs in", async () => {
    expect(readPushMark()).toEqual({ state: "paused", owner: "u1" });
    expect(pushMarked()).toBe(false);
    expect(plugin.unregistered).toBe(1);
    appResume.fn?.();
    await settle();
    expect(save).toHaveBeenCalledOnce();
  });

  it("turns them on again at the same person's next sign-in, the same token saved again, and the open of their file leaves it so", async () => {
    signIns.tell("u1");
    // The file had no owner after the wipe, so its open runs the forget list for the opener.
    await endNativePush({ keepFor: "u1" });
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]![0]).toEqual(save.mock.calls[0]![0]);
    expect(readPushMark()).toEqual({ state: "on", owner: "u1" });
    expect(plugin.unregistered).toBe(1);
    expect(plugin.receive).toBe("granted");
  });

  it("ends them when anyone else signs in, or at a sign-out", async () => {
    signIns.tell("u2");
    await settle();
    expect(readPushMark()).toBeNull();
    markPush(true, "u1");
    await endNativePush({ pauseFor: "u1" });
    await endNativePush();
    expect(readPushMark()).toBeNull();
    signIns.tell("u1");
    await settle();
    expect(save).toHaveBeenCalledOnce();
  });

  it("keeps the pause through the kept copy's end for its owner, and drops anyone else's", async () => {
    await endNativePush({ keepFor: "u1" });
    expect(readPushMark()).toEqual({ state: "paused", owner: "u1" });
    await endNativePush({ keepFor: "u2" });
    expect(readPushMark()).toBeNull();
  });

  it("ends a mark from a build that named no owner", async () => {
    localStorage.setItem("caretook:push-reminders", "on");
    expect(pushMarked()).toBe(true);
    await endNativePush({ pauseFor: "u1" });
    expect(readPushMark()).toBeNull();
  });
});

describe("a tapped push", () => {
  it.each([
    ["/app/groups/g1/entries/e1", "/app/groups/g1/entries/e1"],
    ["/app", "/app"],
    ["/app/../sign-out", null],
    ["/admin", null],
    ["https://example.com/app", null],
    ["//example.com/app", null],
    [7, null],
  ])("opens %s as %s", (path, opened) => {
    expect(pushTapPath({ path })).toBe(opened);
  });

  it("opens the push's screen in the app, and stops listening when asked", async () => {
    asPhone("ios");
    const opened: string[] = [];
    const stop = onPushTap((path) => opened.push(path));
    await settle();
    tell("pushNotificationActionPerformed", { notification: { data: { path: "/app/groups/g1" } } });
    expect(opened).toEqual(["/app/groups/g1"]);
    stop();
    await settle();
    expect(plugin.removed).toEqual(["pushNotificationActionPerformed"]);
  });
});
