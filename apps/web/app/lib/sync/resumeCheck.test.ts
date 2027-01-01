import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ANSWER_WITHIN_MS,
  CODE_GUARD_MS,
  RELOAD_GUARD_MS,
  watchResume,
  type ResumePage,
} from "./resumeCheck";
import { stuckDatabase } from "./stuckDatabase";

/** A page whose visibility the test flips, firing `visibilitychange`. */
function fakePage() {
  const visibility: { visibilityState: DocumentVisibilityState } = { visibilityState: "visible" };
  const page = Object.assign(new EventTarget(), visibility);
  const turn = (to: DocumentVisibilityState) => () => {
    page.visibilityState = to;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  return Object.assign(page, { show: turn("visible"), hide: turn("hidden") }) satisfies ResumePage;
}

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const never = () => new Promise<unknown>(() => undefined);

describe("watchResume", () => {
  let stop: (() => void) | undefined;
  /** What the check leaves in the console: the only trace of why a phone's database stuck. */
  const logged = vi.fn();
  beforeEach(() => {
    logged.mockReset();
    vi.spyOn(console, "error").mockImplementation(logged);
    vi.useFakeTimers();
    stuckDatabase.set(null);
  });
  afterEach(() => {
    stop?.();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A page watched from the background: `resume` brings it back, as the phone's wake does. */
  const start = (options: Partial<Parameters<typeof watchResume>[0]> = {}) => {
    const page = fakePage();
    const reload = vi.fn();
    const read = vi.fn<() => Promise<unknown>>(never);
    stop = watchResume({
      read,
      page,
      storage: memoryStorage(),
      build: "web",
      reload,
      busy: () => false,
      codeMissing: () => false,
      ...options,
    });
    const resume = () => {
      page.hide();
      page.show();
    };
    return { page, reload, read, resume };
  };
  const passAnswerTime = () => vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS);

  it("does nothing when the database answers", async () => {
    const { read, reload, resume } = start();
    read.mockResolvedValue(null);
    resume();
    await passAnswerTime();
    expect(read).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).toBeNull();
  });

  it("reloads a page waiting for missing code as it comes back, not over what's typed, once in a long while", async () => {
    let typed = true;
    const { read, reload, resume } = start({ codeMissing: () => true, busy: () => typed });
    read.mockResolvedValue(null);
    resume();
    expect(reload).not.toHaveBeenCalled();
    typed = false;
    resume();
    resume();
    expect(reload).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(CODE_GUARD_MS);
    resume();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("reloads once when nothing answers in time", async () => {
    const { reload, resume } = start();
    resume();
    await vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS - 1);
    expect(reload).not.toHaveBeenCalled();
    reload.mockImplementation(() => expect(logged).toHaveBeenCalledOnce());
    await vi.advanceTimersByTimeAsync(1);
    expect(reload).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledOnce();
    await passAnswerTime();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads when the read fails twice, not when the second try answers", async () => {
    const { read, reload, resume } = start();
    const lost = new Error("connection lost");
    read.mockRejectedValueOnce(lost).mockResolvedValueOnce(null);
    resume();
    await passAnswerTime();
    expect(read).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expect(logged.mock.calls).toEqual([[expect.any(String), lost]]);

    logged.mockClear();
    const lostAgain = new Error("connection lost again");
    read.mockRejectedValueOnce(lost).mockRejectedValueOnce(lostAgain);
    resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(4);
    expect(reload).toHaveBeenCalledOnce();
    // Each failure with its error, then the verdict.
    expect(logged.mock.calls).toEqual([
      [expect.any(String), lost],
      [expect.any(String), lostAgain],
      [expect.any(String)],
    ]);
    await passAnswerTime();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("says so instead of reloading while something is open or typed, until a late answer", async () => {
    const { read, reload, resume } = start({ busy: () => true });
    let answer = (_row: unknown) => {};
    read.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    resume();
    await passAnswerTime();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).not.toBeNull();
    answer(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(stuckDatabase.get()).toBeNull();
  });

  it("says so instead of reloading again within the guard", async () => {
    const { reload, resume } = start();
    resume();
    await passAnswerTime();
    expect(reload).toHaveBeenCalledOnce();
    expect(stuckDatabase.get()).toBeNull();
    resume();
    await passAnswerTime();
    expect(reload).toHaveBeenCalledOnce();
    expect(stuckDatabase.get()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(RELOAD_GUARD_MS);
    resume();
    await passAnswerTime();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["on native", { build: "native" }],
    ["without session storage", { storage: null }],
  ] as const)("says so instead of reloading %s", async (_where, options) => {
    const { reload, resume } = start(options);
    resume();
    await passAnswerTime();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).not.toBeNull();
  });

  it("says so afresh on each stuck resume, so a dismissed notice comes back", async () => {
    const { resume } = start({ busy: () => true });
    const told = vi.fn();
    const unsubscribe = stuckDatabase.subscribe(told);
    resume();
    await passAnswerTime();
    const first = stuckDatabase.get();
    resume();
    await passAnswerTime();
    unsubscribe();
    expect(stuckDatabase.get()).not.toBe(first);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it.each(["hidden again", "stopped"])("drops the check when %s before the time is up", async (how) => {
    const { page, reload, resume } = start();
    resume();
    await vi.advanceTimersByTimeAsync(ANSWER_WITHIN_MS - 1);
    if (how === "stopped") stop?.();
    else page.hide();
    expect(vi.getTimerCount()).toBe(0);
    await passAnswerTime();
    expect(reload).not.toHaveBeenCalled();
    expect(stuckDatabase.get()).toBeNull();
  });
});
