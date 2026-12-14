import { describe, expect, test, vi } from "vitest";

// The last five error codes: what is noted and what is left out.

const load = async () => {
  vi.resetModules();
  return import("./recentErrors");
};

describe("recent error codes", () => {
  test("keep the last five, the sixth pushing out the first", async () => {
    const { noteError, recentErrorCodes } = await load();
    for (const code of ["A", "B", "C", "D", "E", "F"]) noteError({ code });
    expect(recentErrorCodes()).toEqual(["B", "C", "D", "E", "F"]);
  });

  test("take an oRPC error's data code, else its code, else the error's name", async () => {
    const { noteError, recentErrorCodes } = await load();
    noteError({ code: "BAD_REQUEST", data: { code: "timelineEntryService:invalid" } });
    noteError({ code: "UNAUTHORIZED", data: {} });
    noteError(new TypeError("a made-up message"));
    expect(recentErrorCodes()).toEqual(["timelineEntryService:invalid", "UNAUTHORIZED", "TypeError"]);
  });

  test("hold an error once, though both the failed call and the error screen note it", async () => {
    const { noteError, recentErrorCodes } = await load();
    const failed = { code: "NOT_FOUND" };
    noteError(failed);
    noteError({ code: "CONFLICT" });
    noteError(failed);
    expect(recentErrorCodes()).toEqual(["NOT_FOUND", "CONFLICT"]);
  });

  test("leave out an abort, a code the details refuse and what has no code", async () => {
    const { noteError, recentErrorCodes } = await load();
    noteError(new DOMException("stopped", "AbortError"));
    noteError({ code: "has a space" });
    noteError({ code: "x".repeat(81) });
    noteError("a thrown string");
    noteError(null);
    expect(recentErrorCodes()).toEqual([]);
  });
});
