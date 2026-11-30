import { createLogger } from "better-auth";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authLogger, withLoggedFailures } from "./authLogger";

// Values never reach the log through Better Auth's logger or handler.

const MARKER = "marker-3f9c";

const queryError = () =>
  new DrizzleQueryError(
    `select '${MARKER}'`,
    [`${MARKER}@example.com`],
    new Error(`Key (email)=(${MARKER}) already exists`),
  );

const METHODS = ["error", "warn", "log", "info", "debug"] as const;
let printed: unknown[][];

beforeEach(() => {
  printed = [];
  for (const method of METHODS)
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void printed.push(args));
});
afterEach(() => vi.restoreAllMocks());

/** The one line printed, as text: a second argument would be printed raw. */
const line = () => {
  expect(printed).toHaveLength(1);
  expect(printed[0]).toHaveLength(1);
  const text = String(printed[0]![0]);
  expect(text).not.toContain(MARKER);
  return text;
};

// Better Auth's own wrapper around the option, so levels are its.
const logger = () => createLogger(authLogger);

describe("authLogger", () => {
  it("prints an error's class and its causes', not its message, query or params", () => {
    logger().error("Failed to create user", queryError());
    const text = line();
    expect(text).toContain("[caretook] auth: Failed to create user error=DrizzleQueryError");
    expect(text).toContain("caused by error=Error");
  });

  it("prints none of a message it doesn't know, nor of other arguments", () => {
    logger().error(`Invalid origin: https://${MARKER}.example`, MARKER, { email: MARKER });
    expect(line()).toContain("[caretook] auth: Better Auth error");
  });

  it("prints no message that only starts with a fixed one", () => {
    logger().error(`User not found ${MARKER}`);
    expect(line()).toContain("auth: Better Auth error");
  });

  it("describes an error passed as the message", () => {
    logger().error(queryError() as unknown as string);
    expect(line()).toContain("auth: Better Auth error error=DrizzleQueryError");
  });

  it("keeps warnings warnings", () => {
    logger().warn("User not found", { email: MARKER });
    expect(line()).toContain("auth: User not found");
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("keeps info, success and debug silent", () => {
    logger().info(MARKER);
    logger().success(MARKER);
    logger().debug(MARKER, queryError());
    expect(printed).toEqual([]);
  });
});

describe("withLoggedFailures", () => {
  const request = () => new Request("http://localhost:5173/api/auth/ok");

  it("answers a thrown error with an empty 500 and logs its class", async () => {
    const res = await withLoggedFailures(() => Promise.reject(queryError()))(request());
    expect([res.status, await res.text()]).toEqual([500, ""]);
    expect(line()).toContain("[caretook] auth: request failed error=DrizzleQueryError");
  });

  it("passes an answer through", async () => {
    const answer = new Response("ok");
    expect(await withLoggedFailures(() => Promise.resolve(answer))(request())).toBe(answer);
    expect(printed).toEqual([]);
  });
});
