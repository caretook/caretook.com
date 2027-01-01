// The test harness's waits, for any component test: one timeout, and reads that retry until
// what they wait for is there.

/**
 * The one timeout for every harness wait (`found`, `waitUntil`, `stopsMoving`) and, in
 * `vitest.config.ts`, for `expect.poll` and `expect.element`. A slow machine is handled here, so tests
 * don't pass their own milliseconds.
 */
export const WAIT_TIMEOUT = 5000;

/** Between two reads of a thing waited for, ms: `waitUntil`'s and `found`'s, and the same in `vitest.config.ts`. */
const POLL_INTERVAL = 10;

/** The real clock, read as this file loads: a test that moves the page's own on ends no wait early. */
export const clock = performance.now.bind(performance);

// eslint-disable-next-line caretook/no-fixed-sleep -- the harness's poll interval, between reads of the thing
const tick = (ms = POLL_INTERVAL) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wait until `read` returns something truthy (a throw counts as not yet), and return it. Times out after
 * `timeout` (`WAIT_TIMEOUT` unless the harness says otherwise), saying what was being waited for.
 * Deadlines use the real clock (`clock`), so a test that fakes `Date` can't hang it.
 */
export async function waitUntil<T>(
  read: () => T | null | undefined | false,
  message?: string,
  timeout = WAIT_TIMEOUT,
): Promise<T> {
  const deadline = clock() + timeout;
  for (;;) {
    try {
      const value = read();
      if (value) return value;
    } catch {
      // Not yet.
    }
    if (clock() >= deadline) {
      throw new Error(
        `waitUntil: not true within ${timeout} ms${message ? `: ${message}` : ""} (${read.toString()}).`,
      );
    }
    await tick();
  }
}

/**
 * Wait for an element to exist, then return it. Under load a render, a write or a sheet closing hasn't
 * reached the DOM yet when the next line runs, so a test reads through this instead of
 * `X()!.querySelector(…)!`:
 *
 *   await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
 *   await userEvent.click(await found(PREPARE)); // a getter that returns the element or null
 *
 * The read function may return null, undefined or false for "not there yet" (or throw, which also
 * counts as not there yet). It times out after `WAIT_TIMEOUT`, saying what was being waited for.
 */
export async function found<T extends Element>(
  read: () => T | null | undefined | false,
  options: { timeout?: number; message?: string } = {},
): Promise<T> {
  const { timeout = WAIT_TIMEOUT, message } = options;
  const deadline = clock() + timeout;
  for (;;) {
    try {
      const el = read();
      if (el) return el;
    } catch {
      // Not there yet.
    }
    if (clock() >= deadline) {
      throw new Error(
        `found: no element within ${timeout} ms${message ? `: ${message}` : ""} (${read.toString()}).`,
      );
    }
    await tick();
  }
}

/**
 * Wait until an element has stopped moving: its top edge is the same for about 400 ms. Late content
 * (quick-entry chips, a settling list) pushes the rows down, and a click or hover before that lands
 * on whatever moved into the spot. Resolves once the element has been still, rejects after `timeout`.
 */
export async function stopsMoving(
  read: () => Element | null | undefined,
  timeout = WAIT_TIMEOUT,
): Promise<void> {
  const deadline = clock() + timeout;
  let top = -1;
  let still = 0;
  for (;;) {
    let now = -1;
    try {
      now = read()?.getBoundingClientRect().top ?? -1;
    } catch {
      // Not there yet.
    }
    still = now === top ? still + 1 : 0;
    top = now;
    if (still >= 20) return;
    if (clock() >= deadline)
      throw new Error(`stopsMoving: still moving after ${timeout} ms (${read.toString()}).`);
    await tick(20);
  }
}
