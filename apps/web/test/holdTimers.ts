import { onTestFinished, vi } from "vitest";
import { tapGuard } from "~/lib/scan/tapGuard";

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

/** For the rest of this test, the page's timers of exactly each `ms` last what `length` makes of it. */
const retime = (ms: readonly number[], length: (ms: number) => number) => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with `window`, and put back as it was
  const start = window.setTimeout;
  const retimed = ((run: TimerHandler, wait?: number, ...args: unknown[]) =>
    Reflect.apply(start, window, [
      run,
      wait !== undefined && ms.includes(wait) ? length(wait) : wait,
      ...args,
    ]) as number) as typeof setTimeout;
  window.setTimeout = retimed;
  // Not if `vi.useRealTimers()` has put the real one back already.
  onTestFinished(() => {
    if (window.setTimeout === retimed) window.setTimeout = start;
  });
};

/** How many times shorter `shortHold` makes a timer. */
export const SHORT_BY = 10;

/**
 * The timers of exactly each `ms` at a tenth of their length for the rest of this test: for one that only
 * waits a hold out (a ticked todo leaving its list, then its fold) and says nothing of the time it lasts. As `fastMotion` is to
 * the motion. A test of the hold itself takes `holdTimers`.
 */
export const shortHold = (...ms: number[]) => retime(ms, (wait) => wait / SHORT_BY);

/** The timers of exactly `ms` come at once: a limit the test is about the end of, never waited out. */
export const timerSoon = (ms: number) => retime([ms], () => 0);

/** The guard's own length, as the app has it. */
const GUARD = tapGuard.ms;

/**
 * The moment a scan's review takes no tap after an answer (`tapGuard`), at a tenth of its length: `test/setup.ts`
 * has it so in every test, as a test's next click waits for the guard to end. Only the guard: a todo's leave and
 * arrival last as long, and keep their time.
 */
export const shortGuard = () => void (tapGuard.ms = GUARD / 10);

/** The guard at its own length for the rest of this test: one of what a tap does meanwhile. */
export const realGuard = () => void (tapGuard.ms = GUARD);
