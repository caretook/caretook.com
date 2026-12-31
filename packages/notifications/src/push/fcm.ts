import type { PushMessage, PushResult } from "../webPush";

import { logError } from "@caretook/data";
import { ANDROID_REMINDERS_CHANNEL } from "@caretook/data/push";
import { createPrivateKey, sign } from "node:crypto";
import { holdSeconds } from "../webPush";

// Firebase Cloud Messaging's HTTP v1 API, for Android phones only (an iPhone
// goes to Apple straight). Authorised by an OAuth token for our Firebase
// project's service account: we sign its assertion (RS256) and trade it at
// Google's token endpoint, as google-auth-library would, and keep the token
// until five minutes before it ends. Firebase gets the message's title, body
// and path, never anything else; Analytics is off in the project.

/** The service account's fields we use, from the JSON key file Firebase gives. */
export type FcmAccount = { projectId: string; clientEmail: string; privateKey: string };

/** The service account from env: `FCM_SERVICE_ACCOUNT` (the JSON key file, base64). Null when unset, or unreadable (logged, never its text), which means Android push is off. */
export const fcmAccount = (env: NodeJS.ProcessEnv = process.env): FcmAccount | null => {
  const encoded = env.FCM_SERVICE_ACCOUNT?.trim();
  if (!encoded) return null;
  const unreadable = () => {
    logError("push: FCM_SERVICE_ACCOUNT is set but isn't a service account's JSON in base64", "config");
    return null;
  };
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")) as Record<string, unknown>;
    const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = parsed;
    if (typeof projectId !== "string" || typeof clientEmail !== "string" || typeof privateKey !== "string")
      return unreadable();
    return { projectId, clientEmail, privateKey };
  } catch {
    // The parser's message could hold part of the key.
    return unreadable();
  }
};

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const ASSERTION_SECONDS = 3600;
/** A token is renewed this long before Google says it ends. */
const RENEW_EARLY_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 10_000;

const base64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

/** The signed assertion Google trades for an access token. */
export const fcmAssertion = (account: FcmAccount, now = Date.now()) => {
  const iat = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: account.clientEmail,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + ASSERTION_SECONDS,
    }),
  );
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), createPrivateKey(account.privateKey));
  return `${header}.${claims}.${base64url(signature)}`;
};

/** The part of `fetch` used: a URL and a text body. */
type Fetch = (url: string, init: RequestInit & { body: string }) => Promise<Response>;

let held: { token: string; clientEmail: string; until: number } | null = null;

/** Google gave no access token: with its `status`, or null when our own key couldn't sign. */
class NoAccessToken extends Error {
  constructor(readonly status: number | null) {
    super(`no access token: ${status ?? "the key can't sign"}`);
  }
}

const assertionOf = (account: FcmAccount, now: number) => {
  try {
    return fcmAssertion(account, now);
  } catch {
    // The crypto error could hold part of the key.
    throw new NoAccessToken(null);
  }
};

/** An access token for `account`, traded again when near its end. Throws `NoAccessToken` when Google refuses. */
export const fcmAccessToken = async (account: FcmAccount, send: Fetch = fetch, now = Date.now()) => {
  if (held && held.clientEmail === account.clientEmail && now < held.until) return held.token;
  const response = await send(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: assertionOf(account, now),
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new NoAccessToken(response.status);
  const { access_token: token, expires_in: seconds } = (await response.json()) as {
    access_token?: unknown;
    expires_in?: unknown;
  };
  if (typeof token !== "string") throw new Error("token missing");
  const lasts = (typeof seconds === "number" ? seconds : ASSERTION_SECONDS) * 1000;
  held = { token, clientEmail: account.clientEmail, until: now + lasts - RENEW_EARLY_MS };
  return token;
};

/** Tests only: forget the access token. */
export const forgetFcmAccessToken = () => {
  held = null;
};

/** The v1 message for `message` to the phone `token`, held for one FCM can't reach until `expiresAt`. */
export const fcmBody = (token: string, message: PushMessage, expiresAt?: string | null) => ({
  message: {
    token,
    notification: { title: message.title, body: message.body },
    data: { path: message.path },
    android: {
      ttl: `${holdSeconds(expiresAt)}s`,
      priority: "high",
      // A newer message with the same tag replaces the shown one.
      collapse_key: message.tag,
      notification: { tag: message.tag, channel_id: ANDROID_REMINDERS_CHANNEL },
    },
  },
});

/** FCM's answer as a result: 200 sent; 404, or an UNREGISTERED error, gone; anything else failed. */
export const fcmResult = (status: number, body: string): PushResult => {
  if (status === 200) return { result: "sent" };
  if (status === 404) return { result: "gone" };
  let codes: unknown[];
  try {
    const details = (JSON.parse(body) as { error?: { details?: { errorCode?: unknown }[] } }).error?.details;
    codes = Array.isArray(details) ? details.map((d) => d.errorCode) : [];
  } catch {
    codes = [];
  }
  if (codes.includes("UNREGISTERED")) return { result: "gone" };
  return { result: "failed", status };
};

const isTimeout = (error: unknown) =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

/**
 * Why there's no access token: `config` only for a key that can't sign or that
 * Google refuses, which no retry mends. Google busy, or not reached, may pass.
 */
const tokenFailure = (error: unknown): PushResult => {
  if (error instanceof NoAccessToken) {
    const { status } = error;
    const passes = status !== null && (status >= 500 || status === 408 || status === 429);
    return passes ? { result: "failed", status } : { result: "failed", reason: "config" };
  }
  return { result: "failed", reason: isTimeout(error) ? "timeout" : "network" };
};

/**
 * Send one message to one Android phone. Never throws and never logs: the
 * token names the device. `gone` means the token is dead.
 */
export const sendFcm = async (
  token: string,
  message: PushMessage,
  { account, send = fetch, expiresAt }: { account: FcmAccount; send?: Fetch; expiresAt?: string | null },
): Promise<PushResult> => {
  let access: string;
  try {
    access = await fcmAccessToken(account, send);
  } catch (error) {
    return tokenFailure(error);
  }
  try {
    const response = await send(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify(fcmBody(token, message, expiresAt)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return fcmResult(response.status, await response.text());
  } catch (error) {
    return { result: "failed", reason: isTimeout(error) ? "timeout" : "network" };
  }
};
