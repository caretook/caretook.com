import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FLAGS_KEY,
  clearFlagOverrides,
  flagOn,
  flagsTestable,
  isFlagOn,
  parseOverrides,
  readOverrides,
  setFlagOverride,
  subscribeFlags,
} from "./flags";

const REGISTRY = {
  newThing: { description: "An unready thing", production: false },
  shippedThing: { description: "A shipped thing", production: true },
};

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

beforeEach(() => {
  store.clear();
  throws = false;
});
afterEach(() => vi.unstubAllEnvs());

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
});

describe("overrides in storage", () => {
  it("reads malformed, non-object and non-boolean values as none", () => {
    expect(parseOverrides("{nope")).toEqual({});
    expect(parseOverrides("[true]")).toEqual({});
    expect(parseOverrides("null")).toEqual({});
    expect(parseOverrides(null)).toEqual({});
    expect(parseOverrides('{"a":true,"b":"yes","c":1,"d":false}')).toEqual({ a: true, d: false });
  });

  it("reads none when storage throws", () => {
    store.set(FLAGS_KEY, '{"a":true}');
    throws = true;
    expect(readOverrides()).toEqual({});
    expect(() => setFlagOverride("a", false)).not.toThrow();
    expect(() => clearFlagOverrides()).not.toThrow();
  });

  it("sets, drops and removes the key with the last one", () => {
    setFlagOverride("a", false);
    setFlagOverride("b", true);
    expect(readOverrides()).toEqual({ a: false, b: true });
    setFlagOverride("a", undefined);
    expect(readOverrides()).toEqual({ b: true });
    setFlagOverride("b", undefined);
    expect(store.has(FLAGS_KEY)).toBe(false);
  });

  it("clears every override", () => {
    setFlagOverride("a", false);
    clearFlagOverrides();
    expect(store.has(FLAGS_KEY)).toBe(false);
  });

  it.each(["production", "demo"])("writes nothing in %s", (env) => {
    vi.stubEnv("APP_ENV", env);
    setFlagOverride("a", false);
    expect(store.has(FLAGS_KEY)).toBe(false);
    store.set(FLAGS_KEY, '{"a":false}');
    clearFlagOverrides();
    expect(store.get(FLAGS_KEY)).toBe('{"a":false}');
  });
});

describe("subscribeFlags", () => {
  it("calls the listener after a set and a clear, until unsubscribed", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFlags(listener);
    setFlagOverride("a", true);
    expect(listener).toHaveBeenCalledTimes(1);
    clearFlagOverrides();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    setFlagOverride("a", true);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("isFlagOn", () => {
  it("is false for a name outside the empty registry", () => {
    expect(isFlagOn("nope" as never)).toBe(false);
  });
});
