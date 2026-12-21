import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The secure storage plugin, mocked: a keychain of one app.
const keychain = vi.hoisted(() => {
  const items = new Map<string, string>();
  return {
    items,
    get: vi.fn(({ key }: { key: string }) =>
      items.has(key)
        ? Promise.resolve({ value: items.get(key)! })
        : Promise.reject(new Error("Item with given key does not exist")),
    ),
    set: vi.fn(({ key, value }: { key: string; value: string }) => {
      items.set(key, value);
      return Promise.resolve({ value: true });
    }),
    remove: vi.fn(({ key }: { key: string }) =>
      items.delete(key)
        ? Promise.resolve({ value: true })
        : Promise.reject(new Error("Item with given key does not exist")),
    ),
  };
});

// As Capacitor's proxy does, it answers any property, `then` too, with a call
// to the native side that rejects, so resolving a promise to it fails.
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: new Proxy(
    { get: keychain.get, set: keychain.set, remove: keychain.remove },
    {
      get: (target, name: string) =>
        name in target
          ? target[name as keyof typeof target]
          : () => Promise.reject(new Error(`"SecureStoragePlugin.${name}()" is not implemented on ios`)),
    },
  ),
}));

import { resetTokenCache, tokenStore } from "./tokenStore";

const runAs = (platform: "ios" | "web") => {
  vi.stubEnv("BUILD_TARGET", platform === "web" ? "web" : "native");
  vi.stubGlobal(
    "Capacitor",
    platform === "web" ? undefined : { isNativePlatform: () => true, getPlatform: () => platform },
  );
};

beforeEach(() => {
  keychain.items.clear();
  resetTokenCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("tokenStore", () => {
  it("keeps the token in the keychain, reads it back after a restart, and forgets it", async () => {
    runAs("ios");
    expect(await tokenStore.get()).toBeNull();
    expect(await tokenStore.header()).toEqual({});
    await tokenStore.set("signed.token");
    expect(keychain.items.get("caretook.session-token")).toBe("signed.token");
    // A new launch: nothing in memory, the keychain's copy.
    resetTokenCache();
    expect(await tokenStore.header()).toEqual({ authorization: "Bearer signed.token" });
    await tokenStore.clear();
    expect(keychain.items.size).toBe(0);
    resetTokenCache();
    expect(await tokenStore.get()).toBeNull();
  });

  it("asks the keychain once, then answers from memory", async () => {
    runAs("ios");
    await tokenStore.set("signed.token");
    resetTokenCache();
    await tokenStore.get();
    await tokenStore.get();
    expect(keychain.get).toHaveBeenCalledTimes(1);
  });

  it("holds nothing on the web, where the session is the cookie", async () => {
    runAs("web");
    await tokenStore.set("signed.token");
    expect(await tokenStore.get()).toBeNull();
    expect(await tokenStore.header()).toEqual({});
    await tokenStore.clear();
    expect(keychain.set).not.toHaveBeenCalled();
    expect(keychain.remove).not.toHaveBeenCalled();
  });
});
