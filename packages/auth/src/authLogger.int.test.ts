import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@caretook/data";
import { createAuth } from ".";

// A failing database call through a Better Auth instance, by each way it can
// reach the log: thrown to the router, thrown before it (the rate limit), and
// given to Better Auth's logger.

const MARKER = "marker-3f9c";
const ORIGIN = "http://localhost:5173";

let printed: unknown[][];

beforeEach(() => {
  printed = [];
  for (const method of ["error", "warn", "log", "info", "debug"] as const)
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void printed.push(args));
  // "relation" and "column" in the message: Better Auth's router prints such a message as it is.
  const fail = (): unknown => Promise.reject(new Error(`relation column ${MARKER} does not exist`));
  vi.spyOn(getDb().$client, "query").mockImplementation(fail);
});
afterEach(() => vi.restoreAllMocks());

const post = (path: string, body: object) =>
  new Request(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": "10.9.8.7" },
    body: JSON.stringify(body),
  });

const text = () => {
  // Every line is one string: an object would be printed with its fields.
  for (const args of printed) expect(args.map((arg) => typeof arg)).toEqual(["string"]);
  const all = printed.map(String).join("\n");
  expect(all).not.toContain(MARKER);
  return all;
};

describe("a failing database call", () => {
  it.each(["handler", "fetch"] as const)("thrown to the router (%s) prints no value", async (way) => {
    const auth = createAuth();
    const res = await auth[way](
      post("/request-password-reset", { email: `${MARKER}@example.com`, redirectTo: "/reset-password" }),
    );
    expect([res.status, await res.text()]).toEqual([500, ""]);
    expect(text()).toContain("auth: request failed error=DrizzleQueryError");
  });

  it("in the rate limit, before the router, prints no value", async () => {
    const auth = createAuth({ rateLimitEnabled: true });
    const res = await auth.handler(
      post("/sign-in/email", { email: `${MARKER}@example.com`, password: "not-the-password" }),
    );
    expect(res.status).toBe(500);
    expect(text()).toContain("auth: request failed error=");
  });

  it("given to Better Auth's logger prints no value", async () => {
    const auth = createAuth();
    const context = await auth.$context;
    await context.runInBackgroundOrAwait(context.internalAdapter.findUserByEmail(`${MARKER}@example.com`));
    expect(text()).toContain("auth: Failed to run background task: error=DrizzleQueryError");
  });
});
