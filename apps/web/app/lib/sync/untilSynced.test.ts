import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { untilSynced } from "./untilSynced";

describe("untilSynced", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("looks again until the change is there", async () => {
    const synced = vi.fn<() => Promise<boolean>>().mockResolvedValue(true).mockResolvedValueOnce(false);
    const wait = untilSynced(synced, 5_000);
    await vi.runAllTimersAsync();
    expect(await wait).toBe(true);
    expect(synced).toHaveBeenCalledTimes(2);
  });

  it("gives up after its time, and looks once even with none", async () => {
    const never = vi.fn(() => Promise.resolve(false));
    const wait = untilSynced(never, 1_000);
    await vi.runAllTimersAsync();
    expect(await wait).toBe(false);
    expect(await untilSynced(() => Promise.resolve(true), 0)).toBe(true);
  });
});
