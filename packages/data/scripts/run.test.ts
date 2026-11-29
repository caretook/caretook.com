import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newError } from "../src/errors";
import { run } from "./run";

const MARKER = "marker-person@example.com";

class DatabaseError extends Error {}
class DrizzleQueryError extends Error {}

/** Where drivers put values. */
const VALUES = {
  detail: `Key (email)=(${MARKER}) already exists.`,
  hint: MARKER,
  query: `insert into "user" values ('${MARKER}')`,
  parameters: [MARKER],
  params: [MARKER],
};

/** A pg error; its message has a line that looks like a stack frame. */
const pgError = (over: object = {}) =>
  Object.assign(new DatabaseError(`duplicate: ${MARKER}\n    at ${MARKER}`), VALUES, {
    code: "23505",
    constraint: "user_email_unique",
    table: "user",
    ...over,
  });

/** The same, wrapped as drizzle does. */
const rawError = () =>
  Object.assign(new DrizzleQueryError(`Failed query, params: ${MARKER}`, { cause: pgError() }), VALUES);

const appError = () => newError({ code: "db:seed", cause: rawError(), meta: { email: MARKER } });

const PG_LINE = "error=DatabaseError(23505) constraint=user_email_unique table=user";
const APP_LINES = [
  "❌ Task failed: [db:seed] Failed to seed the database",
  "  caused by error=DrizzleQueryError",
  `  caused by ${PG_LINE}`,
];
const RAW_LINES = ["❌ Task failed: error=DrizzleQueryError", `  caused by ${PG_LINE}`];

describe("a failing task", () => {
  const EVENTS = ["uncaughtException", "unhandledRejection"] as const;
  let before: Map<string, unknown[]>;
  beforeEach(() => {
    before = new Map(EVENTS.map((event) => [event, process.listeners(event as "uncaughtException")]));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const event of EVENTS)
      for (const listener of process.listeners(event as "uncaughtException"))
        if (!before.get(event)?.includes(listener)) process.off(event, listener);
  });

  it.each<[string, () => Promise<unknown>, string[]]>([
    ["returns an AppError", () => Promise.resolve(appError()), APP_LINES],
    ["throws an AppError", () => Promise.reject(appError()), APP_LINES],
    ["throws a raw error", () => Promise.reject(rawError()), RAW_LINES],
    [
      "throws before it returns a promise",
      () => {
        throw rawError();
      },
      RAW_LINES,
    ],
    [
      "throws a string",
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      () => Promise.reject(MARKER),
      ["❌ Task failed: error=string"],
    ],
    [
      "throws an error whose code and names aren't constants",
      () => Promise.reject(pgError({ code: MARKER, constraint: MARKER, table: MARKER })),
      ["❌ Task failed: error=DatabaseError"],
    ],
  ])("that %s prints no value and exits 1", async (_, task, lines) => {
    const printed: unknown[] = [];
    for (const method of ["error", "log", "warn", "info"] as const)
      vi.spyOn(console, method).mockImplementation((...args) => void printed.push(...args));
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("exited");
    });

    await expect(run("Task", task)).rejects.toThrow("exited");

    expect(printed).toEqual([lines.join("\n")]);
    expect(printed.join("\n")).not.toContain(MARKER);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});

// Real processes: what nothing catches would reach Node's own printer.
describe("an error nothing catches", { timeout: 30_000 }, () => {
  const THROWN = `Object.assign(new TypeError("${MARKER}"), ${JSON.stringify(VALUES)})`;
  const script = (body: string) =>
    spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "--eval",
        `const { guardUncaught, run } = await import(${JSON.stringify(new URL("run.ts", import.meta.url).href)}); ${body}`,
      ],
      { cwd: new URL("..", import.meta.url), encoding: "utf8", env: { PATH: process.env.PATH } },
    );

  it.each([
    [
      "in a task's background work",
      `await run("Task", () => { void Promise.reject(${THROWN}); return new Promise((r) => setTimeout(r, 20_000)); });`,
    ],
    ["at a script's top level", `guardUncaught("Task"); throw ${THROWN};`],
  ])("%s prints no value and exits 1", (_, body) => {
    const res = script(body);
    expect(res.stdout + res.stderr).toBe("❌ Task failed: error=TypeError\n");
    expect(res.status).toBe(1);
  });
});
