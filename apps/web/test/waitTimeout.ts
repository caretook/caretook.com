/**
 * The one timeout for every harness wait (`found`, `waitUntil`, `stopsMoving`) and, in
 * `vitest.config.ts`, for `expect.poll` and `expect.element`. A slow machine is handled here, so tests
 * don't pass their own milliseconds.
 */
export const WAIT_TIMEOUT = 5000;
