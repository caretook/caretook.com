import type { ApnsEnvironment } from "@caretook/data/push";
import type { PushMessage, PushResult } from "../webPush";

import { APP_BUNDLE_ID } from "@caretook/data/push";
import { createPrivateKey, sign } from "node:crypto";
import { connect } from "node:http2";
import { holdSeconds } from "../webPush";

// Apple's push service, straight (no Firebase in the iPhone's path): one
// HTTP/2 request per message to the host the device's token belongs to,
// authorised by a token we sign with the team's APNs key (ES256), which
// Apple accepts for up to an hour. One key serves both hosts.

/** The team's APNs key, from env: `APNS_KEY_P8` (the .p8 file, base64), `APNS_KEY_ID`, `APNS_TEAM_ID`. */
export type ApnsKey = { p8: string; keyId: string; teamId: string };

/** The APNs key from env; null unless all three are set, which means iPhone push is off. */
export const apnsKey = (env: NodeJS.ProcessEnv = process.env): ApnsKey | null => {
  const encoded = env.APNS_KEY_P8?.trim();
  const keyId = env.APNS_KEY_ID?.trim();
  const teamId = env.APNS_TEAM_ID?.trim();
  if (!encoded || !keyId || !teamId) return null;
  return { p8: Buffer.from(encoded, "base64").toString("utf8"), keyId, teamId };
};

export const APNS_HOSTS: Record<ApnsEnvironment, string> = {
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
};

/** A signed token is used this long: Apple refuses one older than an hour, and one renewed too often. */
const TOKEN_USE_MS = 50 * 60 * 1000;
const TIMEOUT_MS = 10_000;

const base64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

let signed: { token: string; key: ApnsKey; at: number } | null = null;

const sameKey = (a: ApnsKey, b: ApnsKey) => a.keyId === b.keyId && a.teamId === b.teamId && a.p8 === b.p8;

/** The provider token for `key` at `now`, signed again once it is 50 minutes old. */
export const apnsAuthToken = (key: ApnsKey, now = Date.now()): string => {
  if (signed && sameKey(signed.key, key) && now - signed.at < TOKEN_USE_MS) return signed.token;
  const header = base64url(JSON.stringify({ alg: "ES256", kid: key.keyId }));
  const claims = base64url(JSON.stringify({ iss: key.teamId, iat: Math.floor(now / 1000) }));
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), {
    key: createPrivateKey(key.p8),
    dsaEncoding: "ieee-p1363",
  });
  const token = `${header}.${claims}.${base64url(signature)}`;
  signed = { token, key, at: now };
  return token;
};

/** Tests only: forget the signed token. */
export const forgetApnsAuthToken = () => {
  signed = null;
};

/** One request to Apple: where, which headers, what body. */
export type ApnsRequest = { origin: string; path: string; headers: Record<string, string>; body: string };

/** The request for `message` to the device `token` on `environment`'s host, held for an unreachable phone until `expiresAt`. */
export const apnsRequest = (
  device: { token: string; environment: ApnsEnvironment },
  message: PushMessage,
  authToken: string,
  { expiresAt, now = Date.now() }: { expiresAt?: string | null; now?: number } = {},
): ApnsRequest => ({
  origin: APNS_HOSTS[device.environment],
  path: `/3/device/${device.token}`,
  headers: {
    authorization: `bearer ${authToken}`,
    "apns-topic": APP_BUNDLE_ID,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "apns-expiration": String(Math.floor(now / 1000) + holdSeconds(expiresAt, now)),
    // A newer message with the same tag replaces the shown one.
    "apns-collapse-id": message.tag.slice(0, 64),
    "content-type": "application/json",
  },
  body: JSON.stringify({
    aps: { alert: { title: message.title, body: message.body }, sound: "default" },
    path: message.path,
  }),
});

/** Apple's reasons that mean the token is dead: delete the device. */
const GONE_REASONS = new Set(["BadDeviceToken", "DeviceTokenNotForTopic", "Unregistered"]);

/** Apple's answer as a result: 200 sent; 410, or a dead token's 400, gone; anything else failed. */
export const apnsResult = (status: number, body: string): PushResult => {
  if (status === 200) return { result: "sent" };
  if (status === 410) return { result: "gone" };
  let reason: unknown;
  try {
    reason = (JSON.parse(body) as { reason?: unknown }).reason;
  } catch {
    reason = undefined;
  }
  if (typeof reason === "string" && GONE_REASONS.has(reason)) return { result: "gone" };
  return { result: "failed", status };
};

/** Send one request over HTTP/2: the status and body, or a thrown error past the deadline or on a dropped connection. */
export type ApnsTransport = (request: ApnsRequest) => Promise<{ status: number; body: string }>;

const http2Transport: ApnsTransport = (request) =>
  new Promise((resolve, reject) => {
    const session = connect(request.origin);
    const fail = (error: unknown) => {
      session.destroy();
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    session.on("error", fail);
    session.setTimeout(TIMEOUT_MS, () => fail(new Error("timeout")));
    const stream = session.request({ ":method": "POST", ":path": request.path, ...request.headers });
    let status = 0;
    let body = "";
    stream.setEncoding("utf8");
    stream.on("response", (headers) => {
      status = Number(headers[":status"]);
    });
    stream.on("data", (chunk: string) => {
      body += chunk;
    });
    stream.on("end", () => {
      session.close();
      resolve({ status, body });
    });
    stream.on("error", fail);
    stream.end(request.body);
  });

/**
 * Send one message to one iPhone. Never throws and never logs: the token
 * names the device. `gone` means the token is dead.
 */
export const sendApns = async (
  device: { token: string; environment: ApnsEnvironment },
  message: PushMessage,
  {
    key,
    transport = http2Transport,
    expiresAt,
  }: { key: ApnsKey; transport?: ApnsTransport; expiresAt?: string | null },
): Promise<PushResult> => {
  let authToken: string;
  try {
    authToken = apnsAuthToken(key);
  } catch {
    return { result: "failed", reason: "config" };
  }
  try {
    const { status, body } = await transport(apnsRequest(device, message, authToken, { expiresAt }));
    return apnsResult(status, body);
  } catch (error) {
    return {
      result: "failed",
      reason: error instanceof Error && error.message === "timeout" ? "timeout" : "network",
    };
  }
};
