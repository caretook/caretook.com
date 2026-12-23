import { afterEach, describe, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useHistoryCutoff } from "./useHistoryCutoff";

// The history's cutoff moves on at each minute's turn (fake clock), counted
// from the cutoff in use: a minute that turned between the loader and the
// mount moves it at once, not a minute later (B-3098).

/** Run the fake clock forward and give React a frame; on a busy machine it commits later, so a change is polled for. */
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
};

afterEach(() => {
  vi.useRealTimers();
});

describe("useHistoryCutoff", () => {
  test("moves on as the minute turns", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-03-02T10:15:30.000Z"));
    const hook = await renderHook(() => useHistoryCutoff("2026-03-02T10:16:00.000Z"));
    expect(hook.result.current).toBe("2026-03-02T10:16:00.000Z");

    await advance(29_000);
    expect(hook.result.current).toBe("2026-03-02T10:16:00.000Z");
    await advance(1_100);
    await expect.poll(() => hook.result.current).toBe("2026-03-02T10:17:00.000Z");
    await advance(60_000);
    await expect.poll(() => hook.result.current).toBe("2026-03-02T10:18:00.000Z");
  });

  test("a minute that turned between the loader and the mount moves it at once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    // Loaded at 10:15:59.9, mounted at 10:16:00.02.
    vi.setSystemTime(new Date("2026-03-02T10:16:00.020Z"));
    const hook = await renderHook(() => useHistoryCutoff("2026-03-02T10:16:00.000Z"));

    await advance(100);
    await expect.poll(() => hook.result.current).toBe("2026-03-02T10:17:00.000Z");
  });
});
