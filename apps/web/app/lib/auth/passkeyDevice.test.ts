import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPasskeyHere, markPasskeyHere, passkeyHere } from "./passkeyDevice";

/** A localStorage stand-in. */
const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
  };
};

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));

describe("this device's passkey mark", () => {
  it("is per account: one account's mark says nothing of another's", () => {
    expect(passkeyHere("u-1")).toBe(false);
    markPasskeyHere("u-1");
    expect(passkeyHere("u-1")).toBe(true);
    expect(passkeyHere("u-2")).toBe(false);
  });

  it("clears for its own account alone", () => {
    markPasskeyHere("u-1");
    markPasskeyHere("u-2");
    clearPasskeyHere("u-1");
    expect(passkeyHere("u-1")).toBe(false);
    expect(passkeyHere("u-2")).toBe(true);
  });

  it("reads as none where storage refuses", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    });
    markPasskeyHere("u-1");
    expect(passkeyHere("u-1")).toBe(false);
  });
});
