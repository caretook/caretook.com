// The passkey handback: a passkey can't sign in on the app's own
// origin (capacitor://localhost isn't our domain), so the app opens the
// handback page on the web origin in the system browser, the person signs in
// with their passkey there, and the session comes back to the app.
//
// Only our app may get the code, since whoever lures a person to the page holds
// the verifier of their own challenge. So the page sends it where no other app
// can listen (apps/web lib/native/passkeyHandback): on iPhone an https address
// that Apple's sign-in window hands only to the app tied to our domain, on
// Android an intent link naming our package. The code is bound to the app the
// way OAuth's PKCE does it as well: the app makes a secret verifier and sends
// only its SHA-256 (the challenge) to the page; `mint` keeps the challenge with
// the code, and `redeem` hands the session over only to whoever shows the
// verifier. A code lives 3 minutes and is used once.
//
// The app's session is the one the page signed in (as Better Auth's
// one-time-token plugin does), so its passkey flags stay; the system browser's
// cookie jar is the app's own. `redeem` sets the session cookie, and the
// bearer plugin turns that into the `set-auth-token` the app keeps.

import type { BetterAuthPlugin } from "better-auth";

import { createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { USER_HEADER } from "./namedUser";
import { isPkce, sha256 } from "./pkce";

/** How long a handback code lives, in ms. */
export const HANDBACK_TTL_MS = 3 * 60 * 1000;

/** The string at `key` of a request body, if it is one. */
const field = (body: unknown, key: string) => {
  const value = body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" ? value : null;
};

const identifierOf = async (code: string) => `native-handback:${await sha256(code)}`;

/** Does `verifier` hash to `challenge`? */
export const verifierMatches = async (verifier: string, challenge: string) =>
  isPkce(verifier) && (await sha256(verifier)) === challenge;

export const nativeHandback = () =>
  ({
    id: "native-handback",
    endpoints: {
      /** The handback page, signed in: a code for this session, bound to the app's challenge. */
      mintNativeHandback: createAuthEndpoint(
        "/native-handback/mint",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const challenge = field(ctx.body, "challenge");
          if (!challenge || !isPkce(challenge))
            throw ctx.error("BAD_REQUEST", { message: "Invalid challenge" });
          const code = generateRandomString(32);
          await ctx.context.internalAdapter.createVerificationValue({
            identifier: await identifierOf(code),
            value: JSON.stringify({ session: ctx.context.session.session.token, challenge }),
            expiresAt: new Date(Date.now() + HANDBACK_TTL_MS),
          });
          return ctx.json({ code });
        },
      ),
      /**
       * The app: its code and verifier for the session. The code goes on the
       * first try either way, so a wrong verifier can't be tried again. Naming
       * its user (`USER_HEADER`: the app asked someone signed in for their
       * passkey), it's refused under any session but theirs (namedUser.ts), and
       * here when the browser signed in another account, so the app keeps the
       * session it has.
       */
      redeemNativeHandback: createAuthEndpoint("/native-handback/redeem", { method: "POST" }, async (ctx) => {
        const code = field(ctx.body, "code");
        const verifier = field(ctx.body, "verifier");
        if (!code || code.length > 128 || verifier === null)
          throw ctx.error("BAD_REQUEST", { message: "Invalid code" });
        const stored = await ctx.context.internalAdapter.consumeVerificationValue(await identifierOf(code));
        if (!stored || stored.expiresAt < new Date())
          throw ctx.error("BAD_REQUEST", { message: "Invalid code" });
        let binding: { session?: unknown; challenge?: unknown };
        try {
          binding = JSON.parse(stored.value) as typeof binding;
        } catch {
          throw ctx.error("BAD_REQUEST", { message: "Invalid code" });
        }
        if (
          typeof binding.session !== "string" ||
          typeof binding.challenge !== "string" ||
          !(await verifierMatches(verifier, binding.challenge))
        )
          throw ctx.error("BAD_REQUEST", { message: "Invalid code" });
        const session = await ctx.context.internalAdapter.findSession(binding.session);
        if (!session || session.session.expiresAt < new Date())
          throw ctx.error("BAD_REQUEST", { message: "Session not found" });
        const named = ctx.headers?.get(USER_HEADER);
        if (named && session.user.id !== named)
          throw ctx.error("BAD_REQUEST", { message: "Another account" });
        await setSessionCookie(ctx, session);
        return ctx.json({ user: { id: session.user.id } });
      }),
    },
  }) satisfies BetterAuthPlugin;
