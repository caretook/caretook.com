import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FLAGS,
  FLAGS_KEY,
  clearFlagOverrides,
  flagOn,
  flagsTestable,
  parseOverrides,
  readOverrides,
  setFlagOverride as setFlagOverrideOf,
  subscribeFlags,
} from "./flags";

const REGISTRY = {
  newThing: { description: "An unready thing", production: false },
  shippedThing: { description: "A shipped thing", production: true },
};

const setFlagOverride = setFlagOverrideOf<typeof REGISTRY>;

const store = new Map<string, string>();
let throws = false;
const guard = <T>(fn: () => T): T => {
  if (throws) throw new Error("blocked");
  return fn();
};
vi.stubGlobal("localStorage", {
  getItem: (k: string) => guard(() => store.get(k) ?? null),
  setItem: (k: string, v: string) => guard(() => void store.set(k, v)),
  removeItem: (k: string) => guard(() => void store.delete(k)),
});

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  store.clear();
  throws = false;
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  warn.mockRestore();
});

describe("FLAGS", () => {
  const scans = (Object.keys(FLAGS) as (keyof typeof FLAGS)[]).filter((name) => name.endsWith("Scan"));

  it("has its scan switches named so", () => {
    expect(scans).toContain("labelScan");
  });

  it.each(scans)("keeps %s off in production until the user has answered B-4742", (name) => {
    expect(
      FLAGS[name].production,
      "Before a scan switch is on in production, ask the user whether it is time to retire the rule " +
        "'No data migration for rows that don't exist', as B-4742 says. Record their answer there, and only " +
        "then change this test.",
    ).toBe(false);
  });
});

describe("flagOn", () => {
  it.each([undefined, "staging", "dev"])("is on by default and follows an override in %s", (env) => {
    expect(flagOn(REGISTRY, "newThing", env, {})).toBe(true);
    expect(flagOn(REGISTRY, "newThing", env, { newThing: false })).toBe(false);
    expect(flagOn(REGISTRY, "newThing", env, { newThing: true })).toBe(true);
  });

  it.each(["production", "demo", " production "])("uses production and ignores overrides in %s", (env) => {
    expect(flagOn(REGISTRY, "newThing", env, { newThing: true })).toBe(false);
    expect(flagOn(REGISTRY, "shippedThing", env, { shippedThing: false })).toBe(true);
  });

  it("is off for an unknown name", () => {
    expect(flagOn(REGISTRY, "nope" as "newThing", undefined, {})).toBe(false);
  });

  it("is testable outside production and the demo only", () => {
    expect(flagsTestable(undefined)).toBe(true);
    expect(flagsTestable("staging")).toBe(true);
    expect(flagsTestable("production")).toBe(false);
    expect(flagsTestable(" demo ")).toBe(false);
  });

  it("counts an unset APP_ENV as production in a native release build only", () => {
    vi.stubEnv("BUILD_TARGET", "native");
    vi.stubEnv("DEV", false);
    expect(flagsTestable(undefined)).toBe(false);
    expect(flagOn(REGISTRY, "newThing", undefined, { newThing: true })).toBe(false);
    vi.stubEnv("DEV", true);
    expect(flagsTestable(undefined)).toBe(true);
    vi.stubEnv("BUILD_TARGET", "web");
    vi.stubEnv("DEV", false);
    expect(flagsTestable(undefined)).toBe(true);
  });
});

describe("overrides in storage", () => {
  it.each(["{nope", "[true]", "null"])("reads malformed or non-object %s as none, with a trace", (value) => {
    expect(parseOverrides(value)).toEqual({});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(FLAGS_KEY), expect.anything());
  });

  it("warns once per malformed stored value, again for a new one", () => {
    store.set(FLAGS_KEY, "{once");
    expect(readOverrides()).toEqual({});
    expect(readOverrides()).toEqual({});
    expect(warn).toHaveBeenCalledTimes(1);
    store.set(FLAGS_KEY, "{again");
    expect(readOverrides()).toEqual({});
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("reads nothing stored as none, quietly, and keeps only boolean entries", () => {
    expect(parseOverrides(null)).toEqual({});
    expect(parseOverrides('{"a":true,"b":"yes","c":1,"d":false}')).toEqual({ a: true, d: false });
    expect(warn).not.toHaveBeenCalled();
  });

  it("reads none when storage throws, with a trace", () => {
    store.set(FLAGS_KEY, '{"newThing":true}');
    throws = true;
    expect(readOverrides()).toEqual({});
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining(FLAGS_KEY), expect.any(Error));
  });

  it("keeps nothing when a write throws, with a trace, and still notifies", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFlags(listener);
    throws = true;
    expect(() => setFlagOverride("newThing", false)).not.toThrow();
    expect(() => clearFlagOverrides()).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("couldn't write"), expect.any(Error));
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it("sets, drops and removes the key with the last one", () => {
    setFlagOverride("newThing", false);
    setFlagOverride("shippedThing", true);
    expect(readOverrides()).toEqual({ newThing: false, shippedThing: true });
    setFlagOverride("newThing", undefined);
    expect(readOverrides()).toEqual({ shippedThing: true });
    setFlagOverride("shippedThing", undefined);
    expect(store.has(FLAGS_KEY)).toBe(false);
  });

  it("clears every override", () => {
    setFlagOverride("newThing", false);
    clearFlagOverrides();
    expect(store.has(FLAGS_KEY)).toBe(false);
  });

  it.each(["production", "demo"])("writes nothing in %s", (env) => {
    vi.stubEnv("APP_ENV", env);
    setFlagOverride("newThing", false);
    expect(store.has(FLAGS_KEY)).toBe(false);
    store.set(FLAGS_KEY, '{"newThing":false}');
    clearFlagOverrides();
    expect(store.get(FLAGS_KEY)).toBe('{"newThing":false}');
  });
});

describe("subscribeFlags", () => {
  it("calls the listener after a set and a clear, until unsubscribed", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFlags(listener);
    setFlagOverride("newThing", true);
    expect(listener).toHaveBeenCalledTimes(1);
    clearFlagOverrides();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    setFlagOverride("newThing", true);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
