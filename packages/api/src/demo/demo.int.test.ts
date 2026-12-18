import { emailKey, getDb, isError, userService } from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { DEMO_WAITLIST_URL } from "./demoWaitlist";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { createUserLimits, memoryStore } from "../rateLimit";
import { clientFor, rejection } from "../testing";

// The demo's procedures through the router: the start page's, as an anonymous
// visitor, and the app header's waitlist button, as a signed-in one.

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const visitor = () => clientFor(null, `203.0.113.${Math.floor(Math.random() * 250) + 1}`);
const unknownEmail = () => `visitor-${crypto.randomUUID().slice(0, 8)}@example.com`;
const accountsFor = (address: string) =>
  getDb().query.userSchema.findMany({ where: (t, { eq }) => eq(t.emailKey, emailKey(address)) });

describe("demo.start", () => {
  it("under the demo makes the account and answers the address", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const email = unknownEmail();
    expect(await visitor().demo.start({ email })).toEqual({ email });
    expect(await accountsFor(email)).toHaveLength(1);
    while (pending.length) await Promise.allSettled(pending.splice(0));
    expect(sharedMemorySender().sent.filter((m) => m.to === email)).toHaveLength(1);
  });

  it("outside the demo is not found and writes nothing", async () => {
    vi.stubEnv("APP_ENV", "staging");
    const email = unknownEmail();
    const error = await rejection(visitor().demo.start({ email }));
    expect(error.code).toBe("NOT_FOUND");
    expect(await accountsFor(email)).toEqual([]);
  });

  it("reads the address as the waitlist does: trimmed and lowercased", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const email = unknownEmail();
    expect(await visitor().demo.start({ email: ` ${email.toUpperCase()} ` })).toEqual({ email });
    expect(await accountsFor(email)).toHaveLength(1);
    while (pending.length) await Promise.allSettled(pending.splice(0));
  });

  it("emails the link in the start page's language: Spanish from /es, else English", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const htmlLang = (html: string) => /<html[^>]*\slang="([\w-]+)"/.exec(html)?.[1];
    const startFrom = async (language?: "en" | "es") => {
      const email = unknownEmail();
      await visitor().demo.start({ email, ...(language ? { language } : {}) });
      while (pending.length) await Promise.allSettled(pending.splice(0));
      const [mail, ...others] = sharedMemorySender().sent.filter((m) => m.to === email);
      expect(others).toEqual([]);
      return htmlLang(mail!.html);
    };
    expect(await startFrom("es")).toBe("es");
    expect(await startFrom("en")).toBe("en");
    expect(await startFrom()).toBe("en");
  });

  it("refuses a bad address at the input check", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const error = await rejection(visitor().demo.start({ email: "not-an-address" }));
    expect(error.code).toBe("BAD_REQUEST");
  });

  describe("joinWaitlist", () => {
    const drain = async () => {
      while (pending.length) await Promise.allSettled(pending.splice(0));
    };
    const setup = (answer: () => Promise<Response>, secret: string | null = "test-secret") => {
      vi.stubEnv("APP_ENV", "demo");
      vi.stubEnv("DEMO_WAITLIST_SECRET", secret ?? "");
      const fetchMock = vi.fn(answer);
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    };
    const ok = () => Promise.resolve(new Response(null, { status: 204 }));

    it("ticked sends one authorized post with the address", async () => {
      const fetchMock = setup(ok);
      const email = unknownEmail();
      expect(await visitor().demo.start({ email, joinWaitlist: true })).toEqual({ email });
      await drain();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
      expect(url).toBe(DEMO_WAITLIST_URL);
      expect(init.method).toBe("POST");
      expect(init.headers).toMatchObject({ authorization: "Bearer test-secret" });
      expect(JSON.parse(init.body as string)).toEqual({ email });
    });

    it("ticked from the Spanish page sends the page's language", async () => {
      const fetchMock = setup(ok);
      const email = unknownEmail();
      await visitor().demo.start({ email, joinWaitlist: true, language: "es" });
      await drain();
      const [, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toEqual({ email, language: "es" });
    });

    it("unticked or absent sends nothing", async () => {
      const fetchMock = setup(ok);
      await visitor().demo.start({ email: unknownEmail(), joinWaitlist: false });
      await visitor().demo.start({ email: unknownEmail() });
      await drain();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("ticked with no secret sends nothing", async () => {
      const fetchMock = setup(ok, null);
      await visitor().demo.start({ email: unknownEmail(), joinWaitlist: true });
      await drain();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      ["rejects", () => Promise.reject(new TypeError("offline"))],
      ["answers 500", () => Promise.resolve(new Response(null, { status: 500 }))],
    ])("still answers when the waitlist %s, logging without the address", async (_name, answer) => {
      const fetchMock = setup(answer);
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const email = unknownEmail();
      expect(await visitor().demo.start({ email, joinWaitlist: true })).toEqual({ email });
      await drain();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const lines = logged.mock.calls.map((c) => String(c[0]));
      expect(lines.some((l) => l.includes("waitlist"))).toBe(true);
      expect(lines.join("\n")).not.toContain(email);
    });

    it("ticked past the sign-up limits answers the address and sends nothing", async () => {
      const fetchMock = setup(ok);
      // In production a caller with no client IP is past the per-IP sign-up limit.
      vi.stubEnv("NODE_ENV", "production");
      vi.spyOn(console, "error").mockImplementation(() => {});
      const email = unknownEmail();
      expect(await clientFor(null).demo.start({ email, joinWaitlist: true })).toEqual({ email });
      await drain();
      expect(await accountsFor(email)).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("outside the demo sends nothing", async () => {
      const fetchMock = setup(ok);
      vi.stubEnv("APP_ENV", "staging");
      await rejection(visitor().demo.start({ email: unknownEmail(), joinWaitlist: true }));
      await drain();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

describe("demo.joinWaitlist", () => {
  const setup = (answer: () => Promise<Response>, appEnv = "demo") => {
    vi.stubEnv("APP_ENV", appEnv);
    vi.stubEnv("DEMO_WAITLIST_SECRET", "test-secret");
    const fetchMock = vi.fn(answer);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const ok = () => Promise.resolve(new Response(null, { status: 204 }));
  const sentAddress = (fetchMock: ReturnType<typeof setup>, call = 0) => {
    const [, init] = fetchMock.mock.calls[call]! as unknown as [string, RequestInit];
    return (JSON.parse(init.body as string) as { email: string }).email;
  };

  it("sends the session's own address and answers that it joined", async () => {
    const fetchMock = setup(ok);
    const { user, ctx } = await createUser("demo-joiner");
    // An address in the input is no part of the procedure: the session's is sent.
    const call = clientFor(ctx.authUser).demo.joinWaitlist as (input?: unknown) => Promise<unknown>;
    expect(await call({ email: "someone-else@example.com" })).toEqual({ joined: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentAddress(fetchMock)).toBe(user.email);
  });

  it("sends the app's language, else the account's saved one", async () => {
    const fetchMock = setup(ok);
    const sentLanguage = (call: number) => {
      const [, init] = fetchMock.mock.calls[call]! as unknown as [string, RequestInit];
      return (JSON.parse(init.body as string) as { language?: string }).language;
    };
    const { ctx } = await createUser("demo-language");
    const api = clientFor(ctx.authUser);
    await api.demo.joinWaitlist({ language: "es" });
    await api.demo.joinWaitlist();
    const saved = await userService.updateOwnPreferences(ctx, { language: "es" });
    if (isError(saved)) throw new Error(saved.code);
    await api.demo.joinWaitlist();
    expect([sentLanguage(0), sentLanguage(1), sentLanguage(2)]).toEqual(["es", undefined, "es"]);
  });

  it("answers that it didn't join when the waitlist refuses", async () => {
    setup(() => Promise.resolve(new Response(null, { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { ctx } = await createUser("demo-refused");
    expect(await clientFor(ctx.authUser).demo.joinWaitlist()).toEqual({ joined: false });
  });

  it("outside the demo is not found and sends nothing", async () => {
    const fetchMock = setup(ok, "staging");
    const { ctx } = await createUser("demo-outside");
    expect((await rejection(clientFor(ctx.authUser).demo.joinWaitlist())).code).toBe("NOT_FOUND");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signed out is refused and sends nothing", async () => {
    const fetchMock = setup(ok);
    expect((await rejection(clientFor(null).demo.joinWaitlist())).code).toBe("UNAUTHORIZED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is limited per person: past it TOO_MANY_REQUESTS, sending nothing more", async () => {
    const fetchMock = setup(ok);
    const userLimits = createUserLimits({
      enabled: true,
      limits: { demoWaitlist: { limit: 2 } },
      store: () => memoryStore(),
    });
    const { ctx } = await createUser("demo-limited");
    const api = clientFor(ctx.authUser, undefined, { userLimits });
    await api.demo.joinWaitlist();
    await api.demo.joinWaitlist();
    expect((await rejection(api.demo.joinWaitlist())).code).toBe("TOO_MANY_REQUESTS");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Its own count: the default still lets other calls through.
    expect((await api.me.get()).id).toBe(ctx.authUser.id);
  });
});
