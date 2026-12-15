// The smoke check against a stub fetch: a healthy deploy
// passes, each check fails by name, a timeout is a failure, noindex is
// staging's only, and a failing check is retried (no real waiting).
import { describe, expect, it } from "vitest";

import {
  formatSmokeTable,
  POWERSYNC_HEALTH_PATH,
  retryDelays,
  smoke,
  SMOKE_CHECKS,
  SMOKE_RETRY_TOTAL_MS,
} from "./smoke-checks.mjs";

const APP = "https://staging.caretook.com";
const POWERSYNC = "https://fictional.powersync.journeyapps.com";

const SECURE = {
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "content-security-policy": "frame-ancestors 'none'",
  "x-frame-options": "DENY",
};

/** A healthy deploy's answers, by URL; `overrides` replaces one. */
const healthy = {
  [`${APP}/`]: () => new Response("<html></html>", { headers: { ...SECURE, "x-robots-tag": "noindex" } }),
  [`${APP}/api/auth/jwks`]: () => Response.json({ keys: [{ kid: "k1", kty: "OKP" }] }),
  [`${APP}/rpc/me/get`]: () =>
    Response.json({ json: { defined: false, code: "UNAUTHORIZED", status: 401 } }, { status: 401 }),
  [`${APP}/api/cron/outbox`]: () => new Response("Unauthorized", { status: 401 }),
  [`${APP}/api/cron/calendar`]: () => new Response("Unauthorized", { status: 401 }),
  [`${APP}/api/cron/files`]: () => new Response("Unauthorized", { status: 401 }),
  [`${APP}/mcp`]: () =>
    new Response("", {
      status: 401,
      headers: {
        "www-authenticate": `Bearer resource_metadata="${APP}/.well-known/oauth-protected-resource/mcp"`,
      },
    }),
  [`${POWERSYNC}${POWERSYNC_HEALTH_PATH}`]: () => Response.json({ ready: true }),
};

const stubFetch =
  (overrides = {}) =>
  async (url, init) => {
    const answer = { ...healthy, ...overrides }[url];
    if (!answer) return new Response("not found", { status: 404 });
    return answer(init);
  };

/** The waits the run asked for, instead of waiting them. */
let slept = [];
const sleep = async (ms) => {
  slept.push(ms);
};

const run = (overrides, options = {}) => {
  slept = [];
  return smoke({
    appUrl: APP,
    powersyncUrl: POWERSYNC,
    fetch: stubFetch(overrides),
    staging: true,
    sleep,
    ...options,
  });
};

const failures = (results) => results.filter((r) => !r.ok).map((r) => r.name);

describe("smoke", () => {
  it("passes a healthy deploy, every check by name", async () => {
    const results = await run();
    expect(results.map((r) => r.name)).toEqual(SMOKE_CHECKS);
    expect(failures(results)).toEqual([]);
  });

  it("sends the unauthenticated call as an oRPC call with the CSRF header and no session", async () => {
    let seen;
    await run({
      [`${APP}/rpc/me/get`]: (init) => {
        seen = init;
        return healthy[`${APP}/rpc/me/get`]();
      },
    });
    expect(seen.method).toBe("POST");
    expect(seen.headers["x-csrf-token"]).toBe("orpc");
    expect(seen.headers.cookie).toBeUndefined();
    expect(seen.headers.authorization).toBeUndefined();
  });

  it.each([
    [
      "home",
      `${APP}/`,
      () => new Response("down", { status: 500, headers: { ...SECURE, "x-robots-tag": "noindex" } }),
    ],
    [
      "home",
      `${APP}/`,
      () => new Response("ok", { headers: { "x-frame-options": "DENY", "x-robots-tag": "noindex" } }),
    ],
    ["jwks", `${APP}/api/auth/jwks`, () => Response.json({ keys: [] })],
    ["jwks", `${APP}/api/auth/jwks`, () => new Response("<html>", { status: 200 })],
    ["rpc-unauthenticated", `${APP}/rpc/me/get`, () => Response.json({ json: { ok: true } })],
    [
      "rpc-unauthenticated",
      `${APP}/rpc/me/get`,
      () => Response.json({ json: { code: "FORBIDDEN" } }, { status: 401 }),
    ],
    ["cron-locked", `${APP}/api/cron/outbox`, () => Response.json({ delivered: 0 })],
    // CRON_SECRET unset: the route answers 503, which isn't locked.
    ["cron-locked", `${APP}/api/cron/outbox`, () => new Response("", { status: 503 })],
    ["cron-locked", `${APP}/api/cron/calendar`, () => Response.json({ steps: [] })],
    ["mcp-unauthenticated", `${APP}/mcp`, () => new Response("", { status: 404 })],
    ["mcp-unauthenticated", `${APP}/mcp`, () => new Response("", { status: 401 })],
    ["powersync", `${POWERSYNC}${POWERSYNC_HEALTH_PATH}`, () => new Response("", { status: 503 })],
  ])("fails %s alone when it's wrong", async (name, url, answer) => {
    const results = await run({ [url]: answer });
    expect(failures(results)).toEqual([name]);
  });

  it("names the missing security headers", async () => {
    const results = await run({
      [`${APP}/`]: () => new Response("ok", { headers: { "x-robots-tag": "noindex" } }),
    });
    expect(results.find((r) => r.name === "home")?.detail).toMatch(
      /strict-transport-security.*content-security-policy.*x-frame-options/,
    );
  });

  it("counts a network error as that check's failure", async () => {
    const results = await run({
      [`${APP}/api/auth/jwks`]: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(failures(results)).toEqual(["jwks"]);
    expect(results.find((r) => r.name === "jwks")?.detail).toBe("fetch failed");
  });

  it("counts a timeout as a failure, even when fetch ignores the abort", async () => {
    const results = await run(
      { [`${POWERSYNC}${POWERSYNC_HEALTH_PATH}`]: () => new Promise(() => {}) },
      { timeoutMs: 50 },
    );
    expect(failures(results)).toEqual(["powersync"]);
    expect(results.find((r) => r.name === "powersync")?.detail).toMatch(/timed out/);
  });

  it("aborts a timed-out request", async () => {
    let signal;
    await run(
      {
        [`${APP}/api/cron/outbox`]: (init) => {
          signal = init.signal;
          return new Promise(() => {});
        },
      },
      { timeoutMs: 50 },
    );
    expect(signal.aborted).toBe(true);
  });

  it("checks noindex on staging only", async () => {
    const indexed = { [`${APP}/`]: () => new Response("ok", { headers: SECURE }) };
    expect(failures(await run(indexed))).toEqual(["noindex"]);

    const production = await run(indexed, { staging: false });
    expect(production.map((r) => r.name)).not.toContain("noindex");
    expect(failures(production)).toEqual([]);
  });

  it("formats a table with a mark per check", async () => {
    const lines = formatSmokeTable(await run({ [`${APP}/api/cron/outbox`]: () => new Response("") }));
    expect(lines).toHaveLength(SMOKE_CHECKS.length);
    expect(lines.find((l) => l.includes("cron-locked"))).toMatch(/^✗ cron-locked/);
    expect(lines.find((l) => l.includes("jwks"))).toMatch(/^✓ jwks/);
  });

  describe("retries", () => {
    const FILES = `${APP}/api/cron/files`;
    /** A route that answers 404 (the old deployment) for its first `misses` calls, then 401. */
    const aliasSwap = (misses) => {
      const calls = { n: 0 };
      const answer = () => {
        calls.n += 1;
        return new Response("", { status: calls.n <= misses ? 404 : 401 });
      };
      return { calls, answer };
    };

    it("passes a route that answers 404 until the alias moves, on the third attempt", async () => {
      const files = aliasSwap(2);
      const results = await run({ [FILES]: files.answer });
      const cron = results.find((r) => r.name === "cron-locked");
      expect(cron).toMatchObject({ ok: true, attempts: 3 });
      expect(files.calls.n).toBe(3);
      expect(slept).toHaveLength(2);
      expect(formatSmokeTable(results).find((l) => l.includes("cron-locked"))).toMatch(/3 attempts/);
    });

    it("fails a route that stays 404 after the last attempt, having waited the whole window", async () => {
      const files = aliasSwap(Infinity);
      const results = await run({ [FILES]: files.answer });
      const cron = results.find((r) => r.name === "cron-locked");
      const tries = retryDelays(SMOKE_RETRY_TOTAL_MS).length + 1;
      expect(cron).toMatchObject({ ok: false, attempts: tries });
      expect(cron.detail).toMatch(/404/);
      expect(files.calls.n).toBe(tries);
      expect(slept.reduce((a, b) => a + b, 0)).toBe(SMOKE_RETRY_TOTAL_MS);
    });

    it("fetches a passing check once", async () => {
      const jwks = { n: 0 };
      const results = await run({
        [`${APP}/api/auth/jwks`]: () => {
          jwks.n += 1;
          return healthy[`${APP}/api/auth/jwks`]();
        },
      });
      expect(jwks.n).toBe(1);
      expect(slept).toEqual([]);
      expect(results.every((r) => r.attempts === 1)).toBe(true);
      expect(formatSmokeTable(results).join("\n")).not.toMatch(/attempts/);
    });

    it("tries once with no retry window", async () => {
      const files = aliasSwap(Infinity);
      const results = await run({ [FILES]: files.answer }, { retryTotalMs: 0 });
      expect(results.find((r) => r.name === "cron-locked")).toMatchObject({ ok: false, attempts: 1 });
      expect(files.calls.n).toBe(1);
    });
  });
});
