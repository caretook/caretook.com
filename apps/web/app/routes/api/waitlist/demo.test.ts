import type * as Data from "~/.server/data";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newError } from "@caretook/data/errors";

import * as route from "./demo";
import { action } from "./demo";

// The join itself is stubbed: its rules have their own integration tests.
const joinFromDemo = vi.hoisted(() => vi.fn());
vi.mock("~/.server/data", async (importOriginal) => {
  const real = await importOriginal<typeof Data>();
  return { ...real, waitlistService: { joinFromDemo } };
});

const SECRET = "fictional-demo-waitlist-secret-0123456789";

const call = (authorization?: string, body: unknown = { email: "visitor@example.com" }, method = "POST") =>
  action({
    request: new Request("http://localhost/api/waitlist/demo", {
      method,
      headers: authorization ? { authorization } : {},
      body: JSON.stringify(body),
    }),
  } as never);

beforeEach(() => {
  vi.stubEnv("DEMO_WAITLIST_SECRET", SECRET);
  vi.stubEnv("APP_ENV", "production");
  joinFromDemo.mockResolvedValue({ stored: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("/api/waitlist/demo", () => {
  it("exports no loader, so GET is 405", () => {
    expect("loader" in route).toBe(false);
  });

  it("answers 503 with no secret", async () => {
    vi.stubEnv("DEMO_WAITLIST_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    expect(joinFromDemo).not.toHaveBeenCalled();
  });

  it("answers 401 with no bearer and with a wrong one", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer not-the-secret")).status).toBe(401);
    expect(joinFromDemo).not.toHaveBeenCalled();
  });

  it("answers 404 on the demo itself", async () => {
    vi.stubEnv("APP_ENV", "demo");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(404);
    expect(joinFromDemo).not.toHaveBeenCalled();
  });

  it("answers 400 on a body with no email", async () => {
    expect((await call(`Bearer ${SECRET}`, { nope: 1 })).status).toBe(400);
    expect((await call(`Bearer ${SECRET}`, { email: 5 })).status).toBe(400);
    expect(joinFromDemo).not.toHaveBeenCalled();
  });

  it("answers 400 when the service says the address is invalid", async () => {
    joinFromDemo.mockResolvedValue(newError({ code: "publicForms:invalid", meta: { issues: [] } }));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(400);
  });

  it("answers 500 and logs on another error", async () => {
    joinFromDemo.mockResolvedValue(newError({ code: "waitlistEntryModel:upsertByEmail" }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(log).toHaveBeenCalled();
  });

  it("joins the address once and answers ok, no-store", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
    expect(joinFromDemo).toHaveBeenCalledTimes(1);
    expect(joinFromDemo).toHaveBeenCalledWith("visitor@example.com", undefined);
  });

  it("joins in the page's language, leaving out one we don't speak", async () => {
    await call(`Bearer ${SECRET}`, { email: "visitor@example.com", language: "es" });
    await call(`Bearer ${SECRET}`, { email: "visitor@example.com", language: "xx" });
    expect(joinFromDemo.mock.calls).toEqual([
      ["visitor@example.com", "es"],
      ["visitor@example.com", undefined],
    ]);
  });
});
