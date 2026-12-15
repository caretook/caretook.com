import { afterEach, describe, expect, it, vi } from "vitest";
import { newError } from "./errors";
import { formatErrorLog, logConfigWarning, logError } from "./logging";

const TITLE = "Mom fell in the bathroom at 3am";
const ACTOR = "11111111-1111-4111-8111-111111111111";
const GROUP = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001";

/** A pg-style error: the message carries the failing value. */
class DatabaseError extends Error {
  code = "23505";
  detail = `Key (title)=(${TITLE}) already exists.`;
}

afterEach(() => vi.restoreAllMocks());

describe("logError", () => {
  it("never logs an AppError's meta, message or cause's message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = newError({
      code: "baseModel:create",
      message: `Couldn't save "${TITLE}"`,
      meta: { title: TITLE, issues: [{ path: ["title"], message: TITLE }] },
      cause: new DatabaseError(`duplicate key: ${TITLE}`),
    });

    logError("rpc: procedure failed", error, {
      procedure: "timeline.create",
      actorId: ACTOR,
      groupId: GROUP,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0]!.map(String).join(" ");
    expect(logged).not.toContain(TITLE);
    expect(logged).not.toContain("issues");
    expect(logged).toContain("[caretook] rpc: procedure failed");
    expect(logged).toContain("code=baseModel:create");
    expect(logged).toContain("procedure=timeline.create");
    expect(logged).toContain(`actor=${ACTOR}`);
    expect(logged).toContain(`group=${GROUP}`);
    expect(logged).toContain("caused by error=DatabaseError(23505)");
  });

  it("logs a thrown error's class and frames, not its message", () => {
    const line = formatErrorLog("mail: background delivery failed", new TypeError(`bad ${TITLE}`));
    expect(line).not.toContain(TITLE);
    expect(line).toContain("error=TypeError");
    expect(
      line
        .split("\n")
        .slice(1)
        .every((frame) => frame.trim().startsWith("at ")),
    ).toBe(true);
  });

  it("keeps only constant-looking codes from other errors", () => {
    expect(formatErrorLog("x", Object.assign(new Error("no"), { code: "ECONNREFUSED" }))).toContain(
      "error=Error(ECONNREFUSED)",
    );
    expect(formatErrorLog("x", Object.assign(new Error("no"), { code: TITLE }))).not.toContain(TITLE);
    expect(formatErrorLog("x", TITLE)).not.toContain(TITLE);
    expect(formatErrorLog("x", { title: TITLE })).toBe("[caretook] x error=Object");
  });

  it("leaves out empty fields", () => {
    expect(formatErrorLog("x", "boom", { actorId: null, groupId: undefined })).toBe(
      "[caretook] x error=string",
    );
  });
});

describe("logError's stack frames", () => {
  const MARKER = "12 Oak Street";
  const FAKE_FRAME = `    at ${MARKER.replaceAll(" ", "")} (/a/b.ts:1:2)`;
  const framesIn = (line: string) => line.split("\n").filter((each) => /^\s+at /.test(each));

  it.each([
    ["a line starting with at", `no\n  at ${MARKER}`, MARKER],
    ["a line in a frame's shape", `no\n${FAKE_FRAME}`, "12OakStreet"],
    ["only a frame-shaped line", FAKE_FRAME, "12OakStreet"],
    ["frame-shaped lines after a blank one", `no\n\n${FAKE_FRAME}\n${FAKE_FRAME}`, "12OakStreet"],
  ])("prints no line of a message with %s, and still prints the real frames", (_, message, marker) => {
    for (const error of [new Error(message), new DatabaseError(message), new TypeError(message)]) {
      const line = formatErrorLog("x", error);
      expect(line).not.toContain(marker);
      expect(framesIn(line)[0]).toContain("logging.test.ts");

      const caused = formatErrorLog("x", new Error("outer", { cause: error }));
      expect(caused).not.toContain(marker);
      expect(framesIn(caused).filter((frame) => frame.includes("logging.test.ts"))).toHaveLength(2);
    }
  });

  it.each([
    ["another message", "redacted"],
    ["an empty message", ""],
    ["its first words", "no"],
    ["the message and more", `no and more\n${FAKE_FRAME}`],
    ["a message holding the old one", `outer: no and more\n${FAKE_FRAME}`],
  ])("prints no line of a message changed after construction to %s", (_, changed) => {
    const error = new Error(`no and more\n  at ${MARKER}\n${FAKE_FRAME}`);
    void error.stack; // made with the first message, as at a throw
    error.message = changed;
    for (const line of [formatErrorLog("x", error), formatErrorLog("x", new Error("o", { cause: error }))]) {
      expect(line).not.toContain(MARKER);
      expect(line).not.toContain("12OakStreet");
    }
  });

  it("prints no frame when a message is cut to its first line and a later one isn't a frame", () => {
    const error = new Error(`no\n  at ${MARKER}\n${FAKE_FRAME}`);
    void error.stack; // made with the first message, as at a throw
    error.message = "no";
    expect(formatErrorLog("x", error)).toBe("[caretook] x error=Error");
  });

  it("prints no frame from a stack that doesn't start with the error's own header", () => {
    const error = new Error("no");
    error.stack = `Something else\n${FAKE_FRAME}`;
    expect(framesIn(formatErrorLog("x", error))).toEqual([]);
  });

  it("drops the whole stack when a line after the header has no frame's shape", () => {
    const error = new Error("no");
    for (const line of [`    at ${MARKER}`, `    at ${MARKER}:1:2`, `    at x (${MARKER}:1:2)`, MARKER]) {
      error.stack = `Error: no\n    at real (/a/b.ts:1:2)\n${line}`;
      expect(framesIn(formatErrorLog("x", error))).toEqual([]);
    }
  });

  it("keeps every shape of frame V8 prints", () => {
    const frames = [
      "    at /a/b.ts:1:2",
      "    at async file:///a/b%20c.ts:1:2",
      "    at Object.save [as run] (/a/(group)/b c.ts:1:2)",
      "    at new Promise (<anonymous>)",
      "    at async Promise.all (index 0)",
      "    at Array.map (native)",
      "    at eval (eval at run (/a/b.ts:1:2), <anonymous>:3:4)",
      "    at process.run (node:internal/process/task_queues:105:5)",
    ];
    const error = new Error("no");
    error.stack = `Error: no\n${frames.join("\n")}`;
    expect(framesIn(formatErrorLog("x", error))).toEqual(frames);
  });

  it("keeps the frames of errors whose header isn't their class and message", () => {
    const renamed = new Error("no");
    renamed.name = "error";
    const recaptured = new DatabaseError("no");
    recaptured.name = "error";
    Error.captureStackTrace(recaptured);
    const filledIn = new Error();
    filledIn.message = `set later\n${FAKE_FRAME}`;
    const node = (() => {
      try {
        Buffer.from(1 as never);
      } catch (error) {
        return error;
      }
    })();
    const app = newError({ code: "baseModel:create", message: `no\n${FAKE_FRAME}` });
    const aborted = new DOMException(`no\n${FAKE_FRAME}`, "AbortError");
    for (const error of [renamed, recaptured, filledIn, node, app, aborted]) {
      const line = formatErrorLog("x", error);
      expect(line).not.toContain("12OakStreet");
      expect(line).toContain("logging.test.ts");
    }
  });
});

describe("logConfigWarning", () => {
  it("warns with the caretook prefix and the fixed event only", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    logConfigWarning("files: SETTING is malformed");
    expect(warn).toHaveBeenCalledExactlyOnceWith("[caretook] files: SETTING is malformed");
    warn.mockRestore();
  });
});
