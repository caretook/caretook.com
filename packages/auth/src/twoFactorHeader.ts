/**
 * The native app's copy of a sign-in's two-factor challenge (`name=value`, the
 * plugin's signed cookie): the cookie itself can't cross from the app's origin
 * to the API's, so the answer carries it in this header and the app sends it
 * back (client.ts), and the request goes on with it as a cookie (host.ts
 * `withAuthCors`). An empty value clears it. Client-safe: no server import.
 */
export const TWO_FACTOR_HEADER = "x-caretook-two-factor";
