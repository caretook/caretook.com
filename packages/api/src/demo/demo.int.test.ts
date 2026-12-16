import { emailKey, getDb } from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { clientFor, rejection } from "../testing";

// The demo's start procedure through the router, as an anonymous visitor.

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));
afterEach(() => vi.unstubAllEnvs());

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
});
