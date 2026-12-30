import { vi } from "vitest";

// The kit's waits, and the app's test clock.
export { clock, WAIT_TIMEOUT, found, stopsMoving, waitUntil } from "@caretook/ui/test/found";

/**
 * The test clock's start: 2027-06-09 (a Wednesday, away from daylight-saving changes and month ends) at
 * 12:00 in the browser's zone, or at `VITE_TEST_CLOCK=HH:MM`. `test/setup.ts` sets the clock here before
 * each test file's imports and again before each test, and it ticks from there.
 */
export const TEST_NOW: number = (() => {
  const [hour = 12, minute = 0] = (import.meta.env.VITE_TEST_CLOCK ?? "12:00").split(":").map(Number);
  return new Date(2027, 5, 9, hour, minute, 0, 0).getTime();
})();

/**
 * Fake `Date` and the timers at `now` (the test clock's start by default), still advancing. The setup's
 * `afterEach` restores the test clock (`vi.useRealTimers()`), as a test may do itself earlier.
 */
export const fixClock = (now: Date | number = TEST_NOW) => {
  vi.useFakeTimers({
    toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
    now,
  });
};
