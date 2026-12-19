import { afterEach, describe, expect, it, vi } from "vitest";
import { pushKeys, sendPush } from "./webPush";

const keys = { publicKey: "test-public", privateKey: "test-private" };
const device = { endpoint: "https://push.example.com/device-1", p256dh: "test-p256dh", auth: "test-auth" };
const message = { title: "Caretook", body: "A test", path: "/admin", tag: "test" };

const sends = () => vi.fn(() => Promise.resolve({ statusCode: 201 }));
const failsWith = (error: Error) => vi.fn(() => Promise.reject(error));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("pushKeys", () => {
  it("is null unless both keys are set", () => {
    expect(pushKeys({})).toBeNull();
    expect(pushKeys({ PUSH_VAPID_PUBLIC_KEY: "a" })).toBeNull();
    expect(pushKeys({ PUSH_VAPID_PRIVATE_KEY: "b" })).toBeNull();
    expect(pushKeys({ PUSH_VAPID_PUBLIC_KEY: "a", PUSH_VAPID_PRIVATE_KEY: "  " })).toBeNull();
    expect(pushKeys({ PUSH_VAPID_PUBLIC_KEY: " a\n", PUSH_VAPID_PRIVATE_KEY: "b " })).toEqual({
      publicKey: "a",
      privateKey: "b",
    });
  });
});

describe("sendPush", () => {
  it("sends the message as JSON with the delivery options", async () => {
    vi.stubEnv("APP_URL", "https://app.example.com");
    const send = sends();

    await expect(sendPush(device, message, { keys, send })).resolves.toEqual({ result: "sent" });

    expect(send).toHaveBeenCalledWith(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        TTL: 86400,
        urgency: "high",
        topic: "test",
        timeout: 10000,
        vapidDetails: { subject: "https://app.example.com", ...keys },
      },
    );
  });

  it("names a mailto subject when APP_URL is http", async () => {
    vi.stubEnv("APP_URL", "http://localhost:5173");
    const send = sends();

    await sendPush(device, message, { keys, send });

    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ vapidDetails: { subject: "mailto:support@example.com", ...keys } }),
    );
  });

  it("fails, without sending, when the config throws", async () => {
    vi.stubEnv("MAIL_SENDER", "carrier-pigeon");
    const send = sends();

    await expect(sendPush(device, message, { keys, send })).resolves.toEqual({ result: "failed" });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([404, 410])("calls a device gone on %i", async (statusCode) => {
    const send = failsWith(Object.assign(new Error("refused"), { statusCode }));

    await expect(sendPush(device, message, { keys, send })).resolves.toEqual({ result: "gone" });
  });

  it.each([403, 500])("fails with the status on %i", async (statusCode) => {
    const send = failsWith(Object.assign(new Error("refused"), { statusCode }));

    await expect(sendPush(device, message, { keys, send })).resolves.toEqual({
      result: "failed",
      status: statusCode,
    });
  });

  it("fails on a network error, which has no status", async () => {
    const send = failsWith(new Error("Socket timeout"));

    await expect(sendPush(device, message, { keys, send })).resolves.toStrictEqual({ result: "failed" });
  });

  it("fails at ten seconds when the send never settles", async () => {
    vi.useFakeTimers();
    const settled = vi.fn();
    void sendPush(device, message, { keys, send: () => new Promise(() => {}) }).then(settled);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith({ result: "failed" });
  });
});
