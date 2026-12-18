// The apps' API's limits: the handler (http.ts) applies them, the
// description (endpoints.ts) states them, the limits manifest lists them.

const MINUTE_MS = 60_000;

/** Calls a person may make through one app in a minute. */
export const APP_API_RATE_LIMIT = { limit: 120, windowMs: MINUTE_MS } as const;

/** Calls from one address in a minute (an app's server is one address, for all its people). */
export const APP_API_IP_LIMIT = { limit: 6_000, windowMs: MINUTE_MS } as const;

/** A limit as the description words it ("120 calls a minute"). */
export const perMinute = ({ limit, windowMs }: { limit: number; windowMs: number }) =>
  `${limit.toLocaleString("en-US")} calls ${windowMs === MINUTE_MS ? "a minute" : `per ${windowMs / 1000} s`}`;
