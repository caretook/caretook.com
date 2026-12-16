import { afterEach, describe, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { HOLD_MS, LEAVE_MS, TICK_HOLD_MS, useHold } from "./useHold";

// What a press holds stays held until `HOLD_MS` after the last write out ends
// (fake timers): a second press's slow write keeps it, and a write that throws
// still lets go. A todo list's (`holdMs`, `leaveMs`) is `leaving` past its hold before it lets go.

const GROUP = "group-1";

const holding = async (live: string) => {
  const hook = await renderHook((props?: { live: string }) => useHold(GROUP, props?.live ?? live), {
    initialProps: { live },
  });
  return hook;
};

/** Run the fake clock forward and let React commit what a fired timer set. */
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
};

afterEach(() => {
  vi.useRealTimers();
});

describe("useHold", () => {
  test("two quick presses: held until HOLD_MS after the second, slower write ends", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const hook = await holding("before");
    let endSecond!: () => void;
    const second = new Promise<void>((resolve) => (endSecond = resolve));

    const firstPress = hook.result.current.holdFor(() => Promise.resolve());
    const secondPress = hook.result.current.holdFor(() => second);
    await firstPress;
    await hook.rerender({ live: "after" });
    await expect.poll(() => hook.result.current.held).toBe("before");

    // The first write ended long ago; the second is still out.
    await advance(HOLD_MS * 2);
    expect(hook.result.current.held).toBe("before");

    endSecond();
    await secondPress;
    await advance(HOLD_MS - 1);
    expect(hook.result.current.held).toBe("before");
    await advance(1);
    await expect.poll(() => hook.result.current.held).toBeNull();
  });

  test("a write that throws still lets go HOLD_MS after it ends", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const hook = await holding("before");

    await expect(hook.result.current.holdFor(() => Promise.reject(new Error("refused")))).rejects.toThrow();
    await hook.rerender({ live: "after" });
    expect(hook.result.current.held).toBe("before");
    await advance(HOLD_MS);
    await expect.poll(() => hook.result.current.held).toBeNull();
  });

  test("holdMs and leaveMs: held for holdMs, then leaving for leaveMs, then let go; a press while leaving holds again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const hook = await renderHook(
      (props?: { live: string }) =>
        useHold(GROUP, props?.live ?? "before", { holdMs: TICK_HOLD_MS, leaveMs: LEAVE_MS }),
      { initialProps: { live: "before" } },
    );

    await hook.result.current.holdFor(() => Promise.resolve());
    await hook.rerender({ live: "after" });
    await advance(TICK_HOLD_MS - 1);
    expect(hook.result.current.leaving).toBe(false);
    await advance(1);
    await expect.poll(() => hook.result.current.leaving).toBe(true);
    expect(hook.result.current.held).toBe("before");

    await hook.result.current.holdFor(() => Promise.resolve());
    await expect.poll(() => hook.result.current.leaving).toBe(false);
    expect(hook.result.current.held).toBe("before");

    await advance(TICK_HOLD_MS);
    await expect.poll(() => hook.result.current.leaving).toBe(true);
    await advance(LEAVE_MS);
    await expect.poll(() => hook.result.current.held).toBeNull();
    expect(hook.result.current.leaving).toBe(false);
  });
});
