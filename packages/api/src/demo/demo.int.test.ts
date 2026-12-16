import { emailKey, getDb } from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { DEMO_WAITLIST_URL } from "./demoWaitlist";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { clientFor, rejection } from "../testing";

// The demo's start procedure through the router, as an anonymous visitor.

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
