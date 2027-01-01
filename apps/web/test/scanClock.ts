import { onTestFinished } from "vitest";
import { READ_EVERY_MS } from "~/lib/scan/liveReading";
import { waitUntil } from "./found";

/** A read of the live scan comes this many times sooner than on a phone: about as often as a test looks at the page. */
const SOONER = 20;

/** How often the clock looks whether a read is due: as often as a browser lets an interval run. */
const TICK = 4;

/**
 * While a label is turned (`turnLabel`), a read moves the scan's clock on by this many reads' time, as on a phone
 * that slow: the scan is over in fewer reads. How it judges reads at a phone's own pace is its rules' own tests'.
 */
const SLOW_PHONE = 3;

let turning: (() => void) | null = null;
/** Calls `turn` before each read of the scan until `turned` is over, and lets the reads come one right after another. */
export const whileTurning = async (turn: () => void, turned: () => Promise<unknown>) => {
  turning = turn;
  try {
    await turned();
  } finally {
    turning = null;
  }
};

/**
 * The live scan's own clock, run ahead for the rest of this test: its reads come `SOONER` times as often, and each
 * moves the clock the scan judges by (`performance.now`) on by a whole `READ_EVERY_MS`. So a scan makes every
 * read it makes on a phone, as far apart by its own clock, and only the waiting between them goes: it still
 * stops because read after read brought nothing new, never because a clock jumped over them. Only while a label is
 * turned are the reads fewer and further apart (`SLOW_PHONE`). The harness's deadlines keep the real clock (`clock` in `packages/ui/test/found.ts`).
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
  window.setInterval = ((run: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== READ_EVERY_MS) return Reflect.apply(every, window, [run, ms, ...args]) as number;
    let last = now.call(performance);
    return every.call(
      window,
      () => {
        const at = now.call(performance);
        // A label being turned is shown anew before each read, so nothing is waited for between two.
        if (!turning && at - last < sooner) return;
        ahead += Math.max(0, READ_EVERY_MS * (turning ? SLOW_PHONE : 1) - (at - last));
        last = at;
        if (before?.(reads) === false) return;
        turning?.();
        reads++;
        run();
      },
      TICK,
    );
  }) as typeof setInterval;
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
