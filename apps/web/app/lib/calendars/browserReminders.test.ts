import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A browser's reminders after its member's sign-in lapsed. The browser's push
// parts and the server are stand-ins; the address and keys are made up.

const server = vi.hoisted(() => ({ setup: vi.fn(), keep: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { push: { device: server } } }));

import { endPushMark, markPush, readPushMark } from "../native/pushMark";
import { rememberSessionId } from "../auth/signOutMarks";
import { resumeBrowserReminders } from "./browserReminders";

const SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/fictional-device",
  keys: { p256dh: "B".repeat(87), auth: "B".repeat(22) },
};
const DEVICE = { kind: "web", ...SUBSCRIPTION };
const FOR_U1 = { context: { forUser: "u1" } };
let subscribed: boolean;
let ask: ReturnType<typeof vi.fn>;

beforeEach(() => {
  const kept = new Map<string, string>();
  subscribed = true;
  ask = vi.fn(() => Promise.resolve("granted"));
  const subscription = { toJSON: () => SUBSCRIPTION, unsubscribe: () => Promise.resolve(true) };
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(subscribed ? subscription : null),
      subscribe: () => Promise.resolve(subscription),
    },
  };
  const Notification = { permission: "granted", requestPermission: ask };
  vi.stubGlobal("window", { PushManager: {}, Notification });
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("navigator", {
    serviceWorker: {
      getRegistration: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  server.keep.mockReset().mockResolvedValue({ on: true });
  server.setup.mockReset().mockResolvedValue({ publicKey: "AAAA" });
  rememberSessionId("s2");
  markPush(true, "u1", "s1");
  endPushMark({ pauseFor: "u1" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a browser's reminders, paused as a sign-in lapsed", () => {
  it("come back once at the same person's next sign-in, asking nothing", async () => {
    await Promise.all([resumeBrowserReminders("u1"), resumeBrowserReminders("u1")]);
    await resumeBrowserReminders("u1");
    expect(server.keep).toHaveBeenCalledExactlyOnceWith(DEVICE, FOR_U1);
    expect(readPushMark()).toEqual({ state: "on", owner: "u1", session: "s2" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("are saved again under a new sign-in though nothing saw the old one end, and once only", async () => {
    // Signed in again at /sign-in itself, or a password change: the mark still says on.
    markPush(true, "u1", "s1");
    await resumeBrowserReminders("u1");
    await resumeBrowserReminders("u1");
    expect(server.keep).toHaveBeenCalledExactlyOnceWith(DEVICE, FOR_U1);
    expect(readPushMark()).toEqual({ state: "on", owner: "u1", session: "s2" });
  });

  it("come back on a new subscription when the browser dropped the old one", async () => {
    subscribed = false;
    await resumeBrowserReminders("u1");
    expect(server.keep).toHaveBeenCalledExactlyOnceWith(DEVICE, FOR_U1);
    expect(readPushMark()?.state).toBe("on");
  });

  it("stay paused when the server can't be reached, and come back at the next try", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.keep.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await resumeBrowserReminders("u1");
    expect(readPushMark()).toEqual({ state: "paused", owner: "u1" });
    await resumeBrowserReminders("u1");
    expect(readPushMark()?.state).toBe("on");
  });

  it("end when anyone else signs in, or with permission taken back", async () => {
    await resumeBrowserReminders("u2");
    expect(readPushMark()).toBeNull();
    markPush(true, "u1", "s1");
    (window.Notification as { permission: string }).permission = "default";
    await resumeBrowserReminders("u1");
    expect(readPushMark()).toBeNull();
    expect(server.keep).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("aren't marked on again when the person signs out while the server is told", async () => {
    let answer = () => undefined as void;
    server.keep.mockReturnValue(new Promise((resolve) => (answer = () => resolve({ on: true }))));
    const resuming = resumeBrowserReminders("u1");
    await vi.waitFor(() => expect(server.keep).toHaveBeenCalled());
    endPushMark();
    answer();
    await resuming;
    expect(readPushMark()).toBeNull();
  });
});
