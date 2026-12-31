import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, userSchema } from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { createAuth, getAuth } from ".";
import { TWO_FACTOR_HEADER, withAuthCors } from "./host";

// What Better Auth trusts about a request's source: the
// native app's Origin only with NATIVE_APP_ORIGINS=1, and its limits keyed on
// CLIENT_IP_HEADER when set. Env is read when an instance is made.

const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;

const signIn = (headers: Record<string, string>) =>
  new Request("http://localhost:5173/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": randomIp(), ...headers },
    body: JSON.stringify({
      email: `nobody-${crypto.randomUUID()}@example.com`,
      password: "not-the-password",
    }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the native app's Origin", () => {
  it("is refused with NATIVE_APP_ORIGINS unset", async () => {
    vi.stubEnv("NATIVE_APP_ORIGINS", "");
    const auth = createAuth({ originCheck: true });
    const response = await auth.handler(signIn({ origin: "capacitor://localhost" }));
    expect(response.status).toBe(403);
    expect(await response.text()).toContain("INVALID_ORIGIN");
  });

  it("is accepted with NATIVE_APP_ORIGINS=1 (the sign-in itself then fails as a wrong password)", async () => {
    vi.stubEnv("NATIVE_APP_ORIGINS", "1");
    const auth = createAuth({ originCheck: true });
    for (const origin of ["capacitor://localhost", "https://localhost"]) {
      const response = await auth.handler(signIn({ origin }));
      expect(response.status, origin).toBe(401);
    }
    // Any other origin still isn't.
    expect((await auth.handler(signIn({ origin: "https://evil.example" }))).status).toBe(403);
  });
});

describe("the client IP Better Auth's limits key on", () => {
  it("is CLIENT_IP_HEADER's when set: a fresh x-forwarded-for per request doesn't escape the limit", async () => {
    vi.stubEnv("CLIENT_IP_HEADER", "X-Vercel-Forwarded-For");
    const auth = createAuth({ rateLimitEnabled: true });
    const ip = randomIp();
    // Sign-in allows 3 per 10 s per address; each request spoofs its own x-forwarded-for.
    const statuses = [];
    for (let i = 0; i < 4; i++)
      statuses.push((await auth.handler(signIn({ "x-vercel-forwarded-for": `${ip}, 10.0.0.1` }))).status);
    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});

// The app's page for the sign-in email's link (apps/web lib/auth/signInWithLink)
// relies on these answers, asked from the app's origin with no `callbackURL`.
describe("the emailed link's verify, asked by the native app", () => {
  const APP = "capacitor://localhost";

  /** One request as the deployed route answers it. */
  const ask = (path: string, headers: Record<string, string> = {}, body?: unknown) =>
    withAuthCors(
      (request) => getAuth().handler(request),
      () => [APP],
    )(
      new Request(`http://localhost:5173/api/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          origin: APP,
          "x-forwarded-for": randomIp(),
          "content-type": "application/json",
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  const verify = (token: string, headers?: Record<string, string>) =>
    ask(`/magic-link/verify?${new URLSearchParams({ token }).toString()}`, headers);
  const nobody = { "x-caretook-user": "nobody" };

  /** A verified account, and a way to email it a link. */
  const createLogin = async (twoFactorEnabled = false) => {
    const { user } = await createUser("app-link");
    await getDb()
      .update(userSchema)
      .set({ emailVerified: true, twoFactorEnabled })
      .where(eq(userSchema.id, user.id));
    return user;
  };
  const pending: Promise<unknown>[] = [];
  beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
  afterAll(() => setBackgroundRunner(null));
  const emailedToken = async (email: string) => {
    expect((await ask("/sign-in/magic-link", {}, { email, callbackURL: "/app" })).status).toBe(200);
    while (pending.length) await Promise.allSettled(pending.splice(0));
    const mail = sharedMemorySender().sent.filter((m) => m.to === email && m.name === "signInEmail");
    const link = mail.at(-1)?.text.match(/https?:\/\/\S+\/sign-in-link\?\S+/)?.[0];
    return new URL(link ?? "").searchParams.get("token") ?? "";
  };
  const whoHas = async (bearer: string) => {
    const response = await ask("/get-session", { authorization: `Bearer ${bearer}` });
    return ((await response.json()) as { user?: { id: string } } | null)?.user?.id ?? null;
  };

  it("signs in with JSON and a bearer token the app may read and use; used, it's a redirect the app may read", async () => {
    const user = await createLogin();
    const token = await emailedToken(user.email);
    const good = await verify(token, nobody);
    expect(good.status).toBe(200);
    expect(await good.json()).toMatchObject({ user: { id: user.id } });
    expect(good.headers.get("access-control-expose-headers")).toContain("set-auth-token");
    expect(await whoHas(good.headers.get("set-auth-token") ?? "")).toBe(user.id);

    const used = await verify(token, nobody);
    expect(used.status).toBe(302);
    expect(used.headers.get("access-control-allow-origin")).toBe(APP);
    expect(used.headers.get("set-auth-token")).toBeNull();
  });

  it("asks an account with two-factor for its code, with the challenge and no session", async () => {
    const user = await createLogin(true);
    const response = await verify(await emailedToken(user.email), nobody);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ twoFactorRedirect: true });
    expect(response.headers.get(TWO_FACTOR_HEADER)).toMatch(/=./);
    expect(response.headers.get("set-auth-token")).toBeNull();
  });

  it("refuses a link asked for nobody under a live session, and leaves it unused", async () => {
    const [holder, other] = [await createLogin(), await createLogin()];
    const first = await verify(await emailedToken(holder.email), nobody);
    const bearer = first.headers.get("set-auth-token") ?? "";
    const token = await emailedToken(other.email);
    expect((await verify(token, { ...nobody, authorization: `Bearer ${bearer}` })).status).toBe(401);
    expect(await whoHas(bearer)).toBe(holder.id);
    expect((await verify(token, nobody)).status).toBe(200);
  });
});
