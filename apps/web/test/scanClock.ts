import { onTestFinished } from "vitest";
import { READ_EVERY_MS } from "~/lib/scan/liveReading";
import { waitUntil } from "./found";

/** A read of the live scan comes this many times sooner than on a phone. */
const SOONER = 5;

/**
 * The live scan's own clock, run ahead for the rest of this test: its reads come five times as often, and each
 * moves the clock the scan judges by (`performance.now`) on by a whole `READ_EVERY_MS`. So a scan makes every
 * read it makes on a phone, as far apart by its own clock, and only the waiting between them goes: it still
 * stops because read after read brought nothing new, never because a clock jumped over them. The harness's
 * deadlines keep the real clock (`packages/ui/test/found.ts`).
 *
 * `passes(ms)` waits that long by the scan's clock, reads and all: for a test that nothing happens meanwhile.
 */
export const scanClock = () => {
  /* eslint-disable @typescript-eslint/unbound-method -- called with their owners, and put back as they were */
  const now = performance.now;
  const every = window.setInterval;
  /* eslint-enable @typescript-eslint/unbound-method */
  let ahead = 0;
  performance.now = () => now.call(performance) + ahead;
  const sooner = READ_EVERY_MS / SOONER;
  window.setInterval = ((run: () => void, ms?: number, ...args: unknown[]) =>
    ms === READ_EVERY_MS
      ? every.call(
          window,
          () => {
            ahead += READ_EVERY_MS - sooner;
            run();
          },
          sooner,
        )
      : (Reflect.apply(every, window, [run, ms, ...args]) as number)) as typeof setInterval;
  onTestFinished(() => {
    performance.now = now;
    window.setInterval = every;
  });
  return {
    passes: (ms: number) => {
      const until = performance.now() + ms;
      return waitUntil(() => performance.now() >= until, `${ms} ms of the scan's clock`);
    },
  };
};
