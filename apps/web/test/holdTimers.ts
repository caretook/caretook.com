import { onTestFinished, vi } from "vitest";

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

/**
 * The timers of exactly each `ms` at a tenth of their length for the rest of this test: for one that only
 * waits a hold out (a ticked todo leaving its list, then its fold) and says nothing of the time it lasts. As `fastMotion` is to
 * the motion. A test of the hold itself takes `holdTimers`.
 */
export function shortHold(...ms: number[]) {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with `window`, and put back as it was
  const start = window.setTimeout;
  const short = ((run: () => void, wait?: number, ...args: unknown[]) =>
    Reflect.apply(start, window, [
      run,
      wait !== undefined && ms.includes(wait) ? wait / 10 : wait,
      ...args,
    ]) as number) as typeof setTimeout;
  window.setTimeout = short;
  // Not if `vi.useRealTimers()` has put the real one back already.
  onTestFinished(() => {
    if (window.setTimeout === short) window.setTimeout = start;
  });
}
