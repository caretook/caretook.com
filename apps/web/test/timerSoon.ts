import { onTestFinished } from "vitest";

/**
 * For the rest of this test the page's timers of exactly `ms` come at once: a limit or a rest the test is about
 * the end of, never waited out. Every other timer keeps its time.
 */
export const timerSoon = (ms: number) => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its owner, and put back as it was
  const later = window.setTimeout;
  window.setTimeout = ((run: TimerHandler, after?: number, ...args: unknown[]) =>
    Reflect.apply(later, window, [run, after === ms ? 0 : after, ...args]) as number) as typeof setTimeout;
  onTestFinished(() => void (window.setTimeout = later));
};
