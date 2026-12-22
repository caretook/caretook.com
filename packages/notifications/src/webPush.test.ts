import { createECDH, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { holdSeconds, pushKeys, sendWebPush } from "./webPush";

const keys = { publicKey: "test-public", privateKey: "test-private" };
const device = { endpoint: "https://push.example.com/device-1", p256dh: "test-p256dh", auth: "test-auth" };
const message = { title: "Caretook", body: "A test", path: "/admin", tag: "test" };

/** A made-up device on this machine, with keys web-push accepts. */
const localDevice = (port: number) => ({
  endpoint: `https://127.0.0.1:${port}/device-1`,
  p256dh: createECDH("prime256v1").generateKeys("base64url"),
  auth: randomBytes(16).toString("base64url"),
});

/** A server that takes connections and never says a word. */
const silentServer = async () => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, port: (server.address() as AddressInfo).port };
};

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

describe("holdSeconds", () => {
  it("holds a message until it expires, a day at most and with no expiry", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(holdSeconds("2026-12-01T13:00:00Z", now)).toBe(3600);
    expect(holdSeconds("2026-12-05T12:00:00Z", now)).toBe(86400);
    expect(holdSeconds("2026-12-01T11:00:00Z", now)).toBe(0);
    expect(holdSeconds(null, now)).toBe(86400);
  });
});

describe("sendWebPush", () => {
  it("sends the message as JSON with the delivery options", async () => {
    vi.stubEnv("APP_URL", "https://app.example.com");
    const send = sends();

    await expect(sendWebPush(device, message, { keys, send })).resolves.toEqual({ result: "sent" });

    expect(send).toHaveBeenCalledWith(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        TTL: 86400,
        urgency: "high",
        topic: "test",
        agent: expect.anything() as unknown,
        vapidDetails: { subject: "https://app.example.com", ...keys },
      },
    );
  });

  it("names a mailto subject when APP_URL is http", async () => {
    vi.stubEnv("APP_URL", "http://localhost:5173");
    const send = sends();

    await sendWebPush(device, message, { keys, send });

    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ vapidDetails: { subject: "mailto:support@example.com", ...keys } }),
    );
  });

  it("fails, without sending, when the config throws", async () => {
    vi.stubEnv("MAIL_SENDER", "carrier-pigeon");
    const send = sends();

    await expect(sendWebPush(device, message, { keys, send })).resolves.toEqual({
      result: "failed",
      reason: "config",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([404, 410])("calls a device gone on %i", async (statusCode) => {
    const send = failsWith(Object.assign(new Error("refused"), { statusCode }));

    await expect(sendWebPush(device, message, { keys, send })).resolves.toEqual({ result: "gone" });
  });

  it.each([403, 500])("fails with the status on %i", async (statusCode) => {
    const send = failsWith(Object.assign(new Error("refused"), { statusCode }));

    await expect(sendWebPush(device, message, { keys, send })).resolves.toEqual({
      result: "failed",
      status: statusCode,
    });
  });

  it("calls a malformed push key config", async () => {
    const { server, port } = await silentServer();
    const connected = vi.fn();
    server.on("connection", connected);

    await expect(sendWebPush(localDevice(port), message, { keys })).resolves.toStrictEqual({
      result: "failed",
      reason: "config",
    });
    expect(connected).not.toHaveBeenCalled();
    server.close();
  });

  it("calls a refused connection network", async () => {
    const { server, port } = await silentServer();
    server.close();
    await once(server, "close");

    await expect(
      sendWebPush(localDevice(port), message, { keys: generateVAPIDKeys() }),
    ).resolves.toStrictEqual({
      result: "failed",
      reason: "network",
    });
  });

  it("closes the connection of a send past the deadline, and calls it timeout", async () => {
    const { server, port } = await silentServer();
    const connection = once(server, "connection") as Promise<[Socket]>;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const sending = sendWebPush(localDevice(port), message, { keys: generateVAPIDKeys() });
    const [socket] = await connection;
    socket.on("error", () => {});
    socket.resume();
    const closed = once(socket, "close");

    await vi.advanceTimersByTimeAsync(10_000);

    await expect(sending).resolves.toStrictEqual({ result: "failed", reason: "timeout" });
    await closed;
    server.close();
  });

  it("fails at ten seconds when the send never settles", async () => {
    vi.useFakeTimers();
    const settled = vi.fn();
    void sendWebPush(device, message, { keys, send: () => new Promise(() => {}) }).then(settled);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith({ result: "failed", reason: "timeout" });
  });
});
