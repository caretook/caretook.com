import { vi } from "vitest";

/**
 * The timers of exactly `ms` (a hold's, `useHold`), kept for the test alone to run, so a slow machine
 * can't end a hold early. `size` is how many are waiting; `run` ends them. Needs `vi.restoreAllMocks()`
 * in the file's `afterEach` (before `vi.useRealTimers()`).
 */
export function holdTimers(ms: number) {
  const holds = new Map<number, () => void>();
  const start = window.setTimeout.bind(window);
  const stop = window.clearTimeout.bind(window);
  let last = 0;
  vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, wait?: number, ...args: unknown[]) => {
    if (wait !== ms) return start(run, wait, ...args);
    last -= 1;
    holds.set(last, run);
    return last;
  }) as typeof setTimeout);
  vi.spyOn(window, "clearTimeout").mockImplementation((id) => {
    if (!holds.delete(id as number)) stop(id);
  });
  return {
    size: () => holds.size,
    run: () => {
      const waiting = [...holds.values()];
      holds.clear();
      waiting.forEach((run) => run());
    },
  };
}
