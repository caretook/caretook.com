import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isNetworkError } from "../sync/networkError";
import { ANSWER_MS, inTime, uploadMs } from "./inTime";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("a call that never ends is called off at its limit, as one with no connection", async () => {
  let signal: AbortSignal | undefined;
  const call = inTime((given) => {
    signal = given;
    return new Promise(() => {});
  }).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(ANSWER_MS - 1);
  expect(signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(signal?.aborted).toBe(true);
  expect(isNetworkError(await call)).toBe(true);
});

test("one that ends in time gives its answer, or its own error, and leaves no timer", async () => {
  expect(await inTime(() => Promise.resolve("here"))).toBe("here");
  await expect(inTime(() => Promise.reject(new Error("refused")))).rejects.toThrow("refused");
  expect(vi.getTimerCount()).toBe(0);
});

test("a large file gets longer than a small one", () => {
  expect(uploadMs(20 * 1024 * 1024)).toBeGreaterThan(40 * 60_000);
  expect(uploadMs(0)).toBe(ANSWER_MS);
});
