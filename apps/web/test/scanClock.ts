import { onTestFinished } from "vitest";
import { READ_EVERY_MS } from "~/lib/scan/liveReading";
import { waitUntil } from "./found";

/** A read of the live scan comes this many times sooner than on a phone: about as often as a test looks at the page. */
const SOONER = 20;

/**
 * The live scan's own clock, run ahead for the rest of this test: its reads come `SOONER` times as often, and each
 * moves the clock the scan judges by (`performance.now`) on by a whole `READ_EVERY_MS`. So a scan makes every
 * read it makes on a phone, as far apart by its own clock, and only the waiting between them goes: it still
 * stops because read after read brought nothing new, never because a clock jumped over them. The harness's
 * deadlines keep the real clock (`clock` in `packages/ui/test/found.ts`).
 *
 * `passes(ms)` waits that long by the scan's clock, reads and all: for a test that nothing happens meanwhile.
 * `eachRead(show)` is called before every read, told which it is (0, 1, 2…), to change what is in view; `false` skips
 * that read, so a test can hold the scan at what it has read. What it shows counts from then on: a read says what
 * has been in view longest, so a new face is read only once it has stood longer than the one before it.
 */
export const scanClock = () => {
  /* eslint-disable @typescript-eslint/unbound-method -- called with their owners, and put back as they were */
  const now = performance.now;
  const every = window.setInterval;
  /* eslint-enable @typescript-eslint/unbound-method */
  let ahead = 0;
  let reads = 0;
  let before: ((read: number) => false | void) | null = null;
  performance.now = () => now.call(performance) + ahead;
  const sooner = READ_EVERY_MS / SOONER;
  window.setInterval = ((run: () => void, ms?: number, ...args: unknown[]) =>
    ms === READ_EVERY_MS
      ? every.call(
          window,
          () => {
            ahead += READ_EVERY_MS - sooner;
            if (before?.(reads) === false) return;
            reads++;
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
    eachRead: (show: (read: number) => false | void) => {
      reads = 0;
      before = show;
    },
    passes: (ms: number) => {
      const until = performance.now() + ms;
      return waitUntil(() => performance.now() >= until, `${ms} ms of the scan's clock`);
    },
  };
};
