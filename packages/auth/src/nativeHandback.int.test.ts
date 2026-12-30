import type { Auth } from "./auth";

import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { accountSchema, getDb, userSchema } from "@caretook/data";
import { createUser } from "../../data/test/fixtures";
import { getAuth } from ".";

// The passkey handback (nativeHandback.ts), against Better Auth itself: the
// page's session mints a code bound to the app's challenge, and only the
// verifier redeems it, once, for that session's bearer token. The page's
// session comes from a password here: how it was made doesn't matter to the handback.

const PASSWORD = "correct horse battery staple";

/** A verified user with a password; their cookie headers after signing in. */
const signedIn = async (auth: Auth) => {
  const { user } = await createUser("handback");
  await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    });
  const res = await auth.api.signInEmail({
    body: { email: user.email, password: PASSWORD },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { userId: user.id, headers: new Headers({ cookie }) };
};

/** A PKCE pair, as the app makes it. */
const pkce = () => {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

const ORIGIN = process.env.BETTER_AUTH_URL ?? "http://localhost:5173";

/** A POST to the handback's endpoint, as the page (`headers`: its session) or the app sends it. */
const post = (auth: Auth, path: string, body: unknown, headers = new Headers()) => {
  headers.set("content-type", "application/json");
  headers.set("origin", ORIGIN);
  return auth.handler(
    new Request(`${ORIGIN}/api/auth/native-handback/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
};

const mint = (auth: Auth, headers: Headers, challenge: string) => post(auth, "mint", { challenge }, headers);

const redeem = (auth: Auth, code: string, verifier: string, app = new Headers()) =>
  post(auth, "redeem", { code, verifier }, app);

const codeOf = async (response: Response) => ((await response.json()) as { code: string }).code;

describe("the passkey handback", () => {
  it("hands the page's session to the app that holds the verifier, as a bearer token", async () => {
    const auth = getAuth();
    const { userId, headers } = await signedIn(auth);
    const { verifier, challenge } = pkce();
    const minted = await mint(auth, headers, challenge);
    expect(minted.status).toBe(200);
    const redeemed = await redeem(auth, await codeOf(minted), verifier);
    expect(redeemed.status).toBe(200);
    const token = redeemed.headers.get("set-auth-token");
    expect(token).toBeTruthy();
    const session = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
    expect(session?.user.id).toBe(userId);
  });

  it("refuses a wrong verifier, and the code is gone after it", async () => {
    const auth = getAuth();
    const { headers } = await signedIn(auth);
    const { verifier, challenge } = pkce();
    const code = await codeOf(await mint(auth, headers, challenge));
    const wrong = await redeem(auth, code, pkce().verifier);
    expect(wrong.status).toBe(400);
    expect(wrong.headers.get("set-auth-token")).toBeNull();
    expect((await redeem(auth, code, verifier)).status).toBe(400);
  });

  it("redeems a code once", async () => {
    const auth = getAuth();
    const { headers } = await signedIn(auth);
    const { verifier, challenge } = pkce();
    const code = await codeOf(await mint(auth, headers, challenge));
    expect((await redeem(auth, code, verifier)).status).toBe(200);
    expect((await redeem(auth, code, verifier)).status).toBe(400);
  });

  it("asked for one account's passkey, hands over that account's session and refuses another's", async () => {
    const auth = getAuth();
    const [asked, other] = [await signedIn(auth), await signedIn(auth)];
    /** The browser's session, redeemed by the app, asking for `asked`'s with the session it has now. */
    const from = async (browser: typeof asked, app: Headers | null) => {
      const { verifier, challenge } = pkce();
      const headers = new Headers(app ?? undefined);
      headers.set("x-caretook-user", asked.userId);
      return redeem(auth, await codeOf(await mint(auth, browser.headers, challenge)), verifier, headers);
    };
    for (const [refused, status] of [
      [await from(other, asked.headers), 400],
      // The app's own session is someone else's by now, or nobody's: a late way back changes nothing.
      [await from(asked, other.headers), 401],
      [await from(asked, null), 401],
    ] as const) {
      expect(refused.status).toBe(status);
      // Nothing for the app to keep in place of the session it has.
      expect(refused.headers.get("set-auth-token")).toBeNull();
      expect(refused.headers.getSetCookie()).toEqual([]);
    }
    const taken = await from(asked, asked.headers);
    expect(taken.status).toBe(200);
    expect(taken.headers.get("set-auth-token")).toBeTruthy();
  });

  it("mints nothing without a session or for a challenge not its shape", async () => {
    const auth = getAuth();
    const { challenge } = pkce();
    expect((await mint(auth, new Headers(), challenge)).status).toBe(401);
    const { headers } = await signedIn(auth);
    expect((await mint(auth, headers, "short")).status).toBe(400);
  });

  it("refuses a made-up code", async () => {
    const auth = getAuth();
    expect((await redeem(auth, "not-a-code", pkce().verifier)).status).toBe(400);
  });
});
