import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";
import { emailOTPClient, jwtClient, magicLinkClient, twoFactorClient } from "better-auth/client/plugins";

/**
 * Where the native app keeps its session: Better Auth's signed token, which
 * the bearer plugin sends as `set-auth-token` (cookies don't cross from the
 * app's origin to the API's).
 */
export type SessionTokens = {
  get: () => Promise<string | null>;
  set: (token: string) => Promise<void>;
};

/**
 * Browser auth client. On the web it uses same-origin cookies; the native app
 * passes `baseURL` (the web server's origin) and `tokens`: each request then
 * carries `Authorization: Bearer <token>`, and a token the server sends back
 * (a sign-in, a refreshed session) is kept.
 */
export const createCaretookAuthClient = (baseURL?: string, tokens?: SessionTokens) =>
  createAuthClient({
    ...(baseURL ? { baseURL } : {}),
    fetchOptions: {
      // The global fetch at each request, not at creation (Better Auth's
      // default), so a component test's stubbed network reaches it too.
      customFetchImpl: (input, init) => fetch(input, init),
      ...(tokens && {
        auth: { type: "Bearer" as const, token: async () => (await tokens.get()) ?? undefined },
        onSuccess: async ({ response }: { response: Response }) => {
          const token = response.headers.get("set-auth-token");
          if (token) await tokens.set(token);
        },
      }),
    },
    // No `onTwoFactorRedirect`: the sign-in page reads `twoFactorRedirect` itself.
    plugins: [jwtClient(), magicLinkClient(), emailOTPClient(), twoFactorClient(), passkeyClient()],
  });

export type CaretookAuthClient = ReturnType<typeof createCaretookAuthClient>;
