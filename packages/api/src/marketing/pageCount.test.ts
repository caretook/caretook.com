import type { PageCountOptions } from "./pageCount";

import { newError } from "@caretook/data/errors";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pageAt } from "../../../../apps/web/app/routes/marketing/site/pages";
import { createRateLimiter } from "../rateLimit";
import { handlePageCount, PAGE_COUNT_LIMIT } from "./pageCount";

const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0";

const record = vi.fn<NonNullable<PageCountOptions["record"]>>();
beforeEach(() => {
  record.mockReset().mockResolvedValue(null);
});

type Call = {
  body?: unknown;
  headers?: Record<string, string | null>;
  env?: Record<string, string | undefined>;
  limiter?: PageCountOptions["limiter"];
};

/** One call, from a fresh limiter unless given; a header given as null is left off. */
const call = async ({
  body = { path: "/about", source: "example.com" },
  headers = {},
  env = {},
  limiter = createRateLimiter({ limit: PAGE_COUNT_LIMIT, windowMs: 60_000 }),
}: Call = {}) => {
  const sent = Object.entries({
    "user-agent": BROWSER,
    "sec-fetch-site": "same-origin",
    "x-forwarded-for": "203.0.113.7",
    ...headers,
  }).filter((entry): entry is [string, string] => entry[1] !== null);
  const response = await handlePageCount(
    new Request("https://www.example.com/api/page-count", {
      method: "POST",
      headers: sent,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { pageAt, record, limiter, env },
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
  return response.status;
};

describe("handlePageCount", () => {
  it("writes the page, its language and the source, and nothing else", async () => {
    expect(await call()).toBe(204);
    expect(await call({ body: { path: "/es/about", source: "none" } })).toBe(204);
    expect(await call({ body: { path: "/", source: "unknown" }, headers: { "sec-fetch-site": null } })).toBe(
      204,
    );
    expect(record.mock.calls).toEqual([
      [{ page: "about", language: "en", source: "example.com" }],
      [{ page: "about", language: "es", source: "none" }],
      [{ page: "home", language: "en", source: "unknown" }],
    ]);
  });

  it("is a 404 on the demo and a 403 from another site", async () => {
    expect(await call({ env: { APP_ENV: "demo" } })).toBe(404);
    for (const site of ["cross-site", "same-site", "none"]) {
      expect(await call({ headers: { "sec-fetch-site": site } })).toBe(403);
    }
    expect(record).not.toHaveBeenCalled();
  });

  it("is a 400 in production with no client address", async () => {
    expect(await call({ env: { NODE_ENV: "production" }, headers: { "x-forwarded-for": null } })).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a body that isn't exactly a path and a source", async () => {
    const bodies = [
      "not json",
      "null",
      ["/about", "none"],
      { path: "/about" },
      { path: "/about", source: 1 },
      { path: "/about", source: "none", language: "es" },
      JSON.stringify({ path: "/about", source: "none" }) + " ".repeat(1024),
    ];
    for (const body of bodies) expect(await call({ body }), JSON.stringify(body)).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a path that is no public page", async () => {
    for (const path of ["/app", "/sign-in", "/about?arrived=example.com"]) {
      expect(await call({ body: { path, source: "none" } }), path).toBe(400);
    }
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a source that is no host name, an IP address among them", async () => {
    const sources = [
      "",
      "other",
      "localhost",
      "Example.com",
      "https://example.com/page",
      "example.com:443",
      "example.com.",
      "a..example.com",
      `${"a.".repeat(122)}example.com`,
      "192.0.2.1",
      "127.1",
      "0x7f.0x1",
      "2001:db8::1",
      "[2001:db8::1]",
    ];
    for (const source of sources) {
      expect(await call({ body: { path: "/about", source } }), source).toBe(400);
    }
    expect(record).not.toHaveBeenCalled();
  });

  it("answers a bot or an unnamed browser without counting it", async () => {
    for (const browser of ["Googlebot/2.1", "HeadlessChrome/140.0", "Chrome-Lighthouse", null]) {
      expect(await call({ headers: { "user-agent": browser } }), String(browser)).toBe(204);
    }
    expect(record).not.toHaveBeenCalled();
  });

  it("is a 500 when the write fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    record.mockResolvedValue(newError({ code: "pageCountService:record" }));
    expect(await call()).toBe(500);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("203.0.113.7");
    logged.mockRestore();
  });

  it("is a 429 past the limit from one address, while another still counts", async () => {
    // The process's own limiter, at its real size.
    const send = async (address: string) =>
      (
        await handlePageCount(
          new Request("https://www.example.com/api/page-count", {
            method: "POST",
            headers: { "x-forwarded-for": address, "user-agent": BROWSER },
            body: JSON.stringify({ path: "/faq", source: "none" }),
          }),
          { pageAt, record, env: {} },
        )
      ).status;
    for (let i = 0; i < PAGE_COUNT_LIMIT; i++) expect(await send("198.51.100.1")).toBe(204);
    expect(await send("198.51.100.1")).toBe(429);
    expect(record).toHaveBeenCalledTimes(PAGE_COUNT_LIMIT);
    expect(await send("198.51.100.2")).toBe(204);
  });
});
