// What the server trusts about where a request came from:
// the native app's origins, and the client's address. Server only (it reads
// env); both /rpc (apps/web/app/routes/rpc.ts) and Better Auth (auth.ts) use
// these, so they trust the same origins and key on the same address. Env is
// read on each call, like the rest of config, so importing needs none.

import { logError } from "@caretook/data";
import { getAuthConfig } from "./config";
import { USER_HEADER } from "./namedUser";
import { twoFactorPlugin } from "./twoFactorGate";
import { TWO_FACTOR_HEADER } from "./twoFactorHeader";

export { TWO_FACTOR_HEADER };

type Env = Record<string, string | undefined>;

/** Capacitor's WebView origins (iOS, Android). Trusted only with `NATIVE_APP_ORIGINS=1`. */
export const NATIVE_APP_ORIGINS: readonly string[] = ["capacitor://localhost", "https://localhost"];

/**
 * The native app's origins when `NATIVE_APP_ORIGINS=1`, else none. Off by
 * default (dev, tests, checks, and every deploy until the app ships): with
 * credentials allowed, `https://localhost` is any local server's origin.
 */
export const nativeAppOrigins = (env: Env = process.env): string[] =>
  env.NATIVE_APP_ORIGINS?.trim() === "1" ? [...NATIVE_APP_ORIGINS] : [];

/**
 * Every origin allowed to call /rpc and /api/auth cross-origin, with
 * credentials: the native app's (when on) and `AUTH_TRUSTED_ORIGINS`.
 */
export const allowedOrigins = (env: Env = process.env): string[] => [
  ...nativeAppOrigins(env),
  ...getAuthConfig(env).trustedOrigins,
];

/** The two-factor cookie's name (the plugin's, `twoFactorPlugin.cookie`), whatever prefix the deploy gives it (`better-auth.`, `__Secure-…`). */
const TWO_FACTOR_COOKIE = new RegExp(`^(?:__Secure-)?[\\w.-]*\\b${twoFactorPlugin.cookie}$`);

/** A `name=value` the app sent back: the two-factor cookie and nothing else (no `;`, no second cookie). */
const twoFactorPair = (value: string | null) => {
  const pair = value?.trim();
  if (!pair || /[;,\s]/.test(pair)) return null;
  const eq = pair.indexOf("=");
  return eq > 0 && TWO_FACTOR_COOKIE.test(pair.slice(0, eq)) ? pair : null;
};

/** The two-factor cookie a response sets, as `name=value` (an empty value when it clears it), or null. */
const twoFactorSet = (headers: Headers) => {
  for (const line of headers.getSetCookie()) {
    const pair = line.split(";")[0]?.trim() ?? "";
    const eq = pair.indexOf("=");
    if (eq > 0 && TWO_FACTOR_COOKIE.test(pair.slice(0, eq))) return pair;
  }
  return null;
};

/**
 * The headers a native app's request to /api/auth may send: Better Auth's
 * client, the bearer token, the user a call is for (`USER_HEADER`, as on
 * /rpc) and the two-factor challenge.
 */
const AUTH_REQUEST_HEADERS = `content-type, authorization, ${USER_HEADER}, ${TWO_FACTOR_HEADER}`;

/**
 * Cross-origin answers for /api/auth (the native app; `allowed`, from
 * `allowedOrigins`): a preflight from an allowed origin is answered here; any
 * other response to one gets its CORS headers, with `set-auth-token` exposed
 * so the app can keep its bearer token, and the two-factor challenge carried
 * both ways in `TWO_FACTOR_HEADER`. Another origin's request goes on
 * untouched, and the browser keeps the answer from it.
 */
export const withAuthCors =
  (handle: (request: Request) => Promise<Response>, allowed: () => readonly string[]) =>
  async (request: Request): Promise<Response> => {
    const origin = request.headers.get("origin");
    const ok = origin !== null && allowed().includes(origin);
    if (!ok) return handle(request);
    const cors = {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      vary: "Origin",
    };
    if (request.method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          "access-control-allow-methods": "GET, POST",
          "access-control-allow-headers": AUTH_REQUEST_HEADERS,
          "access-control-max-age": "600",
        },
      });
    const challenge = twoFactorPair(request.headers.get(TWO_FACTOR_HEADER));
    let forwarded = request;
    if (challenge) {
      const withCookie = new Headers(request.headers);
      const cookie = withCookie.get("cookie");
      withCookie.set("cookie", cookie ? `${cookie}; ${challenge}` : challenge);
      withCookie.delete(TWO_FACTOR_HEADER);
      forwarded = new Request(request, { headers: withCookie });
    }
    const response = await handle(forwarded);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);
    const issued = twoFactorSet(response.headers);
    if (issued !== null) headers.set(TWO_FACTOR_HEADER, issued);
    headers.set("access-control-expose-headers", `set-auth-token, ${TWO_FACTOR_HEADER}`);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };

/**
 * The one header the host sets to the client's address (`CLIENT_IP_HEADER`,
 * lower-cased; `x-vercel-forwarded-for` on Vercel, which a client can't
 * spoof), or undefined when unset.
 */
export const clientIpHeader = (env: Env = process.env): string | undefined =>
  env.CLIENT_IP_HEADER?.trim().toLowerCase() || undefined;

const firstEntry = (value: string | null | undefined) => value?.split(",")[0]?.trim() || null;

/**
 * The caller's address, for rate limits only (never stored). With
 * `CLIENT_IP_HEADER` set, that header's first entry and nothing else (null if
 * it's missing). Unset (dev, tests, checks): the first `x-forwarded-for`
 * entry, else `x-real-ip`; the browser checks give each page its own
 * `x-forwarded-for` (the check fixtures).
 */
export const clientIpOf = (headers: Headers, env: Env = process.env): string | null => {
  const header = clientIpHeader(env);
  if (header) return firstEntry(headers.get(header));
  return firstEntry(headers.get("x-forwarded-for")) || headers.get("x-real-ip")?.trim() || null;
};

/** Every request without a client IP keys on this outside production (dev, tests), so they share one count. */
export const DEV_CLIENT_IP_KEY = "dev:no-client-ip";

/**
 * The key every per-IP limiter counts `clientIp` under (the calendar feed,
 * the public forms, link sign-up, /mcp and /oauth2/register): the address,
 * trimmed. Without one, production refuses the request (null: the caller
 * answers 400) and logs it, rather than pooling every such request in one
 * shared bucket that a single caller could fill for everyone; the host always
 * sets `CLIENT_IP_HEADER` (checkDeployEnv requires it), so a missing address
 * is a misrouted request. Elsewhere (`NODE_ENV` not `production`: dev and
 * tests) it's the fixed `DEV_CLIENT_IP_KEY`. `procedure` names the caller in
 * the log.
 */
export const clientIpKey = (
  clientIp: string | null | undefined,
  procedure: string,
  env: Env = process.env,
): string | null => {
  const ip = clientIp?.trim();
  if (ip) return ip;
  if (env.NODE_ENV !== "production") return DEV_CLIENT_IP_KEY;
  logError(
    "rate limit: no client IP, refused",
    Object.assign(new Error("no client IP"), { code: "NO_CLIENT_IP" }),
    {
      procedure,
    },
  );
  return null;
};
