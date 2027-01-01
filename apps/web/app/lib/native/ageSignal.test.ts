import type * as AgeSignal from "./ageSignal";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({
  canAsk: vi.fn((): Promise<{ can: boolean }> => Promise.resolve({ can: true })),
  ask: vi.fn((): Promise<object> => Promise.resolve({ lower: 18 })),
}));
// As Capacitor's proxy does, the plugin answers any property, `then` too, so resolving a promise to it hangs.
vi.mock("@capacitor/core", () => ({
  registerPlugin: () =>
    new Proxy(plugin, {
      get: (target, name: string) =>
        name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
    }),
}));

let age: typeof AgeSignal;
beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
  age = await import("./ageSignal");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("which side of 13 the phone's bounds are", () => {
  it.each([
    [{ lower: 0, upper: 12 }, "under13"],
    [{ upper: 12 }, "under13"],
    [{ upper: 13 }, "under13"],
    [{ lower: null, upper: 12 }, "under13"],
    [{ lower: 13, upper: 15 }, "oldEnough"],
    [{ lower: 13, upper: 17 }, "oldEnough"],
    [{ lower: 16, upper: 17 }, "oldEnough"],
    [{ lower: 18 }, "oldEnough"],
    [{ lower: 13 }, "oldEnough"],
    [{ lower: 12, upper: 15 }, "noAnswer"],
    [{ upper: 17 }, "noAnswer"],
    [{ lower: 5 }, "noAnswer"],
    [{}, "declined"],
  ] as const)("%o is %s", (bounds, answer) => {
    expect(age.groupOf(bounds)).toBe(answer);
  });
});

describe("asking the phone", () => {
  it("gives each of the plugin's answers its meaning", async () => {
    expect(await age.askAge()).toBe("oldEnough");
    for (const [said, answer] of [
      [{ upper: 12 }, "under13"],
      [{ declined: true }, "declined"],
      [{ failed: true }, "noAnswer"],
      [{}, "declined"],
    ] as const) {
      plugin.ask.mockResolvedValueOnce(said);
      expect(await age.askAge()).toBe(answer);
    }
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    plugin.ask.mockResolvedValueOnce({ failed: true, why: "-9" });
    expect(await age.askAge()).toBe("noAnswer");
    expect(warned.mock.lastCall).toContain("-9");
    plugin.ask.mockRejectedValueOnce(new Error("gone"));
    expect(await age.askAge()).toBe("noAnswer");
    expect(warned).toHaveBeenCalledTimes(2);
  });

  it("can't on the web, on a phone that says so, nor in an app without the plugin", async () => {
    expect(await age.canAskAge()).toBe(true);
    plugin.canAsk.mockResolvedValueOnce({ can: false });
    expect(await age.canAskAge()).toBe(false);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    plugin.canAsk.mockRejectedValueOnce(new Error("not implemented"));
    expect(await age.canAskAge()).toBe(false);
    expect(warned).toHaveBeenCalledOnce();
    plugin.canAsk.mockClear();
    vi.stubEnv("BUILD_TARGET", "web");
    expect(await age.canAskAge()).toBe(false);
    expect(await age.askAge()).toBe("noAnswer");
    expect(plugin.canAsk).not.toHaveBeenCalled();
  });
});
