import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The push plugin, mocked: what the phone allows, the token it gives, and the
// taps it reports. Every token is made up.
const plugin = vi.hoisted(() => ({
  receive: "prompt",
  afterAsking: "granted",
  token: null as string | null,
  listeners: new Map<string, (event: unknown) => void>(),
  removed: [] as string[],
}));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: () => Promise.resolve({ receive: plugin.receive }),
    requestPermissions: () => {
      plugin.receive = plugin.afterAsking;
      return Promise.resolve({ receive: plugin.receive });
    },
    addListener: (event: string, fn: (event: unknown) => void) => {
      plugin.listeners.set(event, fn);
      return Promise.resolve({ remove: () => Promise.resolve(void plugin.removed.push(event)) });
    },
    register: () => {
      const answer = plugin.token
        ? () => plugin.listeners.get("registration")?.({ value: plugin.token })
        : () => plugin.listeners.get("registrationError")?.({ error: "no Firebase" });
      setTimeout(answer, 0);
      return Promise.resolve();
    },
  },
}));

import { nativePushDevice, onPushTap, pushTapPath, startNativePush } from "./push";

const APNS_TOKEN = "AB12".repeat(16);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const asPhone = (platform: "ios" | "android") => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => platform });
};

beforeEach(() => {
  Object.assign(plugin, { receive: "prompt", afterAsking: "granted", token: APNS_TOKEN, removed: [] });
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
    plugin.listeners.get("pushNotificationActionPerformed")?.({
      notification: { data: { path: "/app/groups/g1" } },
    });
    expect(opened).toEqual(["/app/groups/g1"]);
    stop();
    await settle();
    expect(plugin.removed).toEqual(["pushNotificationActionPerformed"]);
  });
});
