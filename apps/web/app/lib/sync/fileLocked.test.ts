import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LOCKED_AFTER_MS, watchFileLocked } from "./fileLocked";

const FILE = "db-lock-caretook.sqlite";

let holder: string | null;
let waiting: boolean;
let told: boolean[];
let stop: () => void;

const query = vi.fn<() => Promise<LockManagerSnapshot>>();
const isLocked = () => told.at(-1);
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  holder = "asleep";
  waiting = true;
  told = [];
  query.mockImplementation(() =>
    Promise.resolve({
      held: [{ name: "another", clientId: "this" }, ...(holder ? [{ name: FILE, clientId: holder }] : [])],
      pending: waiting ? [{ name: FILE, clientId: "this" }] : [],
    }),
  );
  stop = watchFileLocked({ locks: { query }, tell: (locked) => told.push(locked) });
  await wait();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

it("tells once one page has had the file for 10 s with another waiting, until the file is free", async () => {
  await wait(LOCKED_AFTER_MS - 1);
  expect(isLocked()).toBe(false);
  await wait(1);
  expect(isLocked()).toBe(true);
  holder = null;
  await wait(2_000);
  expect(isLocked()).toBe(false);
});

it.each<[string, () => void, () => void]>([
  ["another page has it", () => (holder = "other"), () => undefined],
  ["nothing waits for it", () => (waiting = false), () => (waiting = true)],
])("starts again once %s", async (_what, change, back) => {
  await wait(LOCKED_AFTER_MS - 2_000);
  change();
  await wait(2_000);
  back();
  await wait(LOCKED_AFTER_MS - 2_000);
  expect(told).not.toContain(true);
  await wait(4_000);
  expect(isLocked()).toBe(true);
});

it("tells nothing while the browser can't say", async () => {
  stop();
  told = [];
  query.mockRejectedValue(new Error("can't say"));
  stop = watchFileLocked({ locks: { query }, tell: (locked) => told.push(locked) });
  await wait(3 * LOCKED_AFTER_MS);
  expect(told).toEqual([]);
});

it("stopped, it tells that nothing is locked and leaves no timer, a look under way too", async () => {
  await wait(LOCKED_AFTER_MS);
  vi.advanceTimersByTime(2_000);
  stop();
  await wait();
  expect(isLocked()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
