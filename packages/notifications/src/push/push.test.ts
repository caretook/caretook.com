import type { ApnsTransport } from "./apns";
import type { PushMessage } from "../webPush";

import { ANDROID_REMINDERS_CHANNEL } from "@caretook/data/push";
import { generateKeyPairSync, verify } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apnsAuthToken, apnsKey, forgetApnsAuthToken, sendApns } from "./apns";
import { fcmAccount, forgetFcmAccessToken, sendFcm } from "./fcm";
import { sendPushTo } from "./send";

// The phone senders: what goes to Apple and Google, and what their answers
// mean for the device. Every key, token and project here is made up on the
// spot, and nothing leaves the machine.

const message: PushMessage = {
  title: "Caretook reminder",
  body: "Event today at 9:00 AM",
  path: "/app",
  tag: "r1",
};
const APNS_TOKEN = "ab".repeat(32);
const FCM_TOKEN = `fictional:${"x".repeat(40)}`;

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const apns = {
  p8: ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  keyId: "KEY1234567",
  teamId: "TEAM123456",
};
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = {
  projectId: "fictional-project",
  clientEmail: "push@fictional-project.iam.gserviceaccount.com",
  privateKey: rsa.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};
const decode = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;

beforeEach(() => {
  forgetApnsAuthToken();
  forgetFcmAccessToken();
});

describe("APNs", () => {
  it("reads its key from env only when all three parts are set", () => {
    const env = {
      APNS_KEY_P8: Buffer.from(apns.p8).toString("base64"),
      APNS_KEY_ID: apns.keyId,
      APNS_TEAM_ID: apns.teamId,
    };
    expect(apnsKey(env)).toEqual(apns);
    expect(apnsKey({ ...env, APNS_TEAM_ID: " " })).toBeNull();
  });

  it("signs a token Apple can check with the team's public key, and reuses it under an hour", () => {
    const at = Date.parse("2026-12-01T12:00:00Z");
    const token = apnsAuthToken(apns, at);
    const [header, claims, signature] = token.split(".");
    expect(decode(header!)).toEqual({ alg: "ES256", kid: apns.keyId });
    expect(decode(claims!)).toEqual({ iss: apns.teamId, iat: at / 1000 });
    const valid = verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: ec.publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature!, "base64url"),
    );
    expect(valid).toBe(true);
    expect(apnsAuthToken(apns, at + 49 * 60_000)).toBe(token);
    expect(apnsAuthToken(apns, at + 51 * 60_000)).not.toBe(token);
  });

  it("sends to the device's own host, for our app, with only the message's words and path", async () => {
    const transport = vi.fn<ApnsTransport>().mockResolvedValue({ status: 200, body: "" });
    await expect(
      sendApns({ token: APNS_TOKEN, environment: "sandbox" }, message, { key: apns, transport }),
    ).resolves.toEqual({
      result: "sent",
    });
    const request = transport.mock.calls[0]![0];
    expect(request.origin).toBe("https://api.sandbox.push.apple.com");
    expect(request.path).toBe(`/3/device/${APNS_TOKEN}`);
    expect(request.headers).toMatchObject({
      "apns-topic": "com.caretook.app",
      "apns-push-type": "alert",
      "apns-collapse-id": "r1",
    });
    expect(JSON.parse(request.body)).toEqual({
      aps: { alert: { title: message.title, body: message.body }, sound: "default" },
      path: "/app",
    });
    await sendApns({ token: APNS_TOKEN, environment: "production" }, message, { key: apns, transport });
    expect(transport.mock.calls[1]![0].origin).toBe("https://api.push.apple.com");
  });

  it("calls a dead token gone, and anything else a failure that keeps the device", async () => {
    const answer = (status: number, body = "") =>
      sendApns({ token: APNS_TOKEN, environment: "sandbox" }, message, {
        key: apns,
        transport: () => Promise.resolve({ status, body }),
      });
    await expect(answer(410, '{"reason":"Unregistered"}')).resolves.toEqual({ result: "gone" });
    await expect(answer(400, '{"reason":"BadDeviceToken"}')).resolves.toEqual({ result: "gone" });
    await expect(answer(400, '{"reason":"PayloadTooLarge"}')).resolves.toEqual({
      result: "failed",
      status: 400,
    });
    await expect(answer(503, "not json")).resolves.toEqual({ result: "failed", status: 503 });
    await expect(
      sendApns({ token: APNS_TOKEN, environment: "sandbox" }, message, {
        key: apns,
        transport: () => Promise.reject(new Error("timeout")),
      }),
    ).resolves.toEqual({ result: "failed", reason: "timeout" });
    await expect(
      sendApns({ token: APNS_TOKEN, environment: "sandbox" }, message, {
        key: { ...apns, p8: "not a key" },
        transport: () => Promise.reject(new Error("never sent")),
      }),
    ).resolves.toEqual({ result: "failed", reason: "config" });
  });
});

describe("FCM", () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  /** A stand-in for Google: the URL and body as text, the answer from `send`. */
  const google = (send: (url: string, init: RequestInit & { body: string }) => Response) =>
    vi.fn((url: string, init: RequestInit & { body: string }) => Promise.resolve(send(url, init)));
  const tokenOk = () => json(200, { access_token: "fictional-access", expires_in: 3600 });

  it("reads the service account from env, and nothing from a broken one", () => {
    const file = {
      project_id: account.projectId,
      client_email: account.clientEmail,
      private_key: account.privateKey,
    };
    expect(fcmAccount({ FCM_SERVICE_ACCOUNT: Buffer.from(JSON.stringify(file)).toString("base64") })).toEqual(
      account,
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(fcmAccount({ FCM_SERVICE_ACCOUNT: "bm90IGpzb24=" })).toBeNull();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    expect(fcmAccount({})).toBeNull();
  });

  it("trades a signed assertion for a token once, then sends the message with it", async () => {
    const send = google((url, init) => {
      if (url === "https://oauth2.googleapis.com/token") {
        const assertion = new URLSearchParams(init.body).get("assertion")!;
        const [header, claims, signature] = assertion.split(".");
        expect(decode(claims!)).toMatchObject({
          iss: account.clientEmail,
          scope: "https://www.googleapis.com/auth/firebase.messaging",
        });
        expect(
          verify(
            "sha256",
            Buffer.from(`${header}.${claims}`),
            rsa.publicKey,
            Buffer.from(signature!, "base64url"),
          ),
        ).toBe(true);
        return tokenOk();
      }
      expect(url).toBe("https://fcm.googleapis.com/v1/projects/fictional-project/messages:send");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer fictional-access");
      expect(JSON.parse(init.body)).toMatchObject({
        message: {
          token: FCM_TOKEN,
          notification: { title: message.title, body: message.body },
          data: { path: "/app" },
        },
      });
      return json(200, { name: "projects/fictional-project/messages/1" });
    });
    await expect(sendFcm(FCM_TOKEN, message, { account, send })).resolves.toEqual({ result: "sent" });
    await expect(sendFcm(FCM_TOKEN, message, { account, send })).resolves.toEqual({ result: "sent" });
    expect(send.mock.calls.filter(([url]) => url.includes("oauth2"))).toHaveLength(1);
  });

  it("calls an unregistered token gone, a refused token a config failure, and keeps the device on any other", async () => {
    const answer = (response: () => Response) => {
      forgetFcmAccessToken();
      return sendFcm(FCM_TOKEN, message, {
        account,
        send: google((url) => (url.includes("oauth2") ? tokenOk() : response())),
      });
    };
    await expect(answer(() => json(404, { error: { status: "NOT_FOUND" } }))).resolves.toEqual({
      result: "gone",
    });
    await expect(
      answer(() =>
        json(400, {
          error: {
            details: [
              { "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" },
            ],
          },
        }),
      ),
    ).resolves.toEqual({ result: "gone" });
    await expect(answer(() => json(429, { error: {} }))).resolves.toEqual({ result: "failed", status: 429 });
    forgetFcmAccessToken();
    await expect(
      sendFcm(FCM_TOKEN, message, { account, send: google(() => json(401, { error: "invalid_grant" })) }),
    ).resolves.toEqual({ result: "failed", reason: "config" });
  });

  it("calls only a key no retry mends a config failure, not Google busy or out of reach", async () => {
    const tokenAnswer = (answer: () => Response, key = account) =>
      sendFcm(FCM_TOKEN, message, { account: key, send: () => Promise.resolve().then(answer) });
    const config = { result: "failed", reason: "config" };
    await expect(tokenAnswer(() => json(503, {}))).resolves.toEqual({ result: "failed", status: 503 });
    await expect(tokenAnswer(() => json(429, {}))).resolves.toEqual({ result: "failed", status: 429 });
    await expect(
      tokenAnswer(() => {
        throw new TypeError("fetch failed");
      }),
    ).resolves.toEqual({ result: "failed", reason: "network" });
    await expect(tokenAnswer(() => json(400, { error: "invalid_grant" }))).resolves.toEqual(config);
    await expect(tokenAnswer(() => json(200, {}), { ...account, privateKey: "not a key" })).resolves.toEqual(
      config,
    );
  });
});

describe("sendPushTo", () => {
  const row = { endpoint: null, p256dh: null, auth: null, token: null, apnsEnvironment: null };

  it("sends each kind of device through its own service", async () => {
    const webPush = vi.fn().mockResolvedValue({});
    const apnsTransport = vi.fn<ApnsTransport>().mockResolvedValue({ status: 200, body: "" });
    const fetch = vi
      .fn()
      .mockImplementation((url: string) =>
        Promise.resolve(
          url.includes("oauth2")
            ? new Response(JSON.stringify({ access_token: "a", expires_in: 3600 }))
            : new Response("{}"),
        ),
      );
    const services = {
      web: { publicKey: "fictional-public", privateKey: "fictional-private" },
      apns,
      fcm: account,
      transports: { webPush, apns: apnsTransport, fetch },
    };
    const web = {
      ...row,
      kind: "web" as const,
      endpoint: "https://fcm.googleapis.com/fcm/send/fictional",
      p256dh: "p",
      auth: "a",
    };
    for (const device of [
      web,
      { ...row, kind: "apns" as const, token: APNS_TOKEN, apnsEnvironment: "production" as const },
      { ...row, kind: "fcm" as const, token: FCM_TOKEN },
    ])
      await expect(sendPushTo(device, message, services)).resolves.toEqual({ result: "sent" });
    expect(webPush).toHaveBeenCalledOnce();
    expect(apnsTransport).toHaveBeenCalledOnce();
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("messages:send"))).toHaveLength(1);
  });

  it("asks each service to hold the message no longer than it is true", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-01T12:00:00Z") });
    try {
      const webPush = vi.fn().mockResolvedValue({});
      const apnsTransport = vi.fn<ApnsTransport>().mockResolvedValue({ status: 200, body: "" });
      const bodies: string[] = [];
      const fetch = (url: string, init: { body: string }) => {
        bodies.push(init.body);
        return Promise.resolve(
          new Response(url.includes("oauth2") ? '{"access_token":"a","expires_in":3600}' : "{}"),
        );
      };
      const services = {
        web: { publicKey: "fictional-public", privateKey: "fictional-private" },
        apns,
        fcm: account,
        transports: { webPush, apns: apnsTransport, fetch },
      };
      const expiresAt = "2026-12-01T12:30:00Z";
      const web = { endpoint: "https://fcm.googleapis.com/fcm/send/fictional", p256dh: "p", auth: "a" };
      await sendPushTo({ ...row, ...web, kind: "web" }, message, services, { expiresAt });
      await sendPushTo(
        { ...row, kind: "apns", token: APNS_TOKEN, apnsEnvironment: "production" },
        message,
        services,
        { expiresAt },
      );
      await sendPushTo({ ...row, kind: "fcm", token: FCM_TOKEN }, message, services, { expiresAt });
      expect(webPush.mock.calls[0]![2]).toMatchObject({ TTL: 1800 });
      expect(apnsTransport.mock.calls[0]![0].headers["apns-expiration"]).toBe(
        String(Date.parse(expiresAt) / 1000),
      );
      expect(JSON.parse(bodies.at(-1)!)).toMatchObject({
        message: { android: { ttl: "1800s", notification: { channel_id: ANDROID_REMINDERS_CHANNEL } } },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails, keeping the device, where its service has no keys", async () => {
    const none = { web: null, apns: null, fcm: null };
    for (const device of [
      {
        ...row,
        kind: "web" as const,
        endpoint: "https://fcm.googleapis.com/fcm/send/fictional",
        p256dh: "p",
        auth: "a",
      },
      { ...row, kind: "apns" as const, token: APNS_TOKEN, apnsEnvironment: "sandbox" as const },
      { ...row, kind: "fcm" as const, token: FCM_TOKEN },
    ])
      await expect(sendPushTo(device, message, none)).resolves.toEqual({
        result: "failed",
        reason: "config",
      });
  });
});
