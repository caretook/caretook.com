import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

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
    keys: vi.fn(() => Promise.resolve({ value: [...items.keys()] })),
  };
});

// As Capacitor's proxy does, it answers any property, `then` too, with a call
// to the native side that rejects, so resolving a promise to it fails.
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: new Proxy(
    { get: keychain.get, set: keychain.set, remove: keychain.remove, keys: keychain.keys },
    {
      get: (target, name: string) =>
        name in target
          ? target[name as keyof typeof target]
          : () => Promise.reject(new Error(`"SecureStoragePlugin.${name}()" is not implemented on ios`)),
    },
  ),
}));

import { resetTokenCache, tokenStore } from "./tokenStore";

/** The app's own storage, which goes with a deleted app as the keychain doesn't. */
let stored: Map<string, string>;

const runAs = (platform: "ios" | "android" | "web") => {
  vi.stubEnv("BUILD_TARGET", platform === "web" ? "web" : "native");
  vi.stubGlobal(
    "Capacitor",
    platform === "web" ? undefined : { isNativePlatform: () => true, getPlatform: () => platform },
  );
};

beforeEach(() => {
  keychain.items.clear();
  resetTokenCache();
  // An app opened before, unless a test installs it anew.
  stored = new Map([["caretook:token-looked", "1"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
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

  it("reports a keychain that fails, and reads it again next time instead of staying signed out", async () => {
    runAs("ios");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    keychain.items.set("caretook.session-token", "signed.token");
    keychain.get.mockRejectedValueOnce(new Error("errSecInteractionNotAllowed"));
    expect(await tokenStore.get()).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
    expect(await tokenStore.get()).toBe("signed.token");

    keychain.remove.mockRejectedValueOnce(new Error("errSecInteractionNotAllowed"));
    await tokenStore.clear();
    expect(logged).toHaveBeenCalledTimes(2);
    // Nothing stored isn't a failure.
    keychain.items.clear();
    await tokenStore.clear();
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("is readable with a token or none, and not while the keychain refuses, after which the same token is sent", async () => {
    runAs("ios");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await tokenStore.readable()).toBe(true);
    resetTokenCache();
    keychain.items.set("caretook.session-token", "signed.token");
    keychain.get.mockRejectedValueOnce(new Error("errSecInteractionNotAllowed"));
    expect(await tokenStore.readable()).toBe(false);
    expect(await tokenStore.readable()).toBe(true);
    // Kept from that read: the request after it needn't ask again.
    keychain.get.mockClear();
    expect(await tokenStore.header()).toEqual({ authorization: "Bearer signed.token" });
    expect(keychain.get).not.toHaveBeenCalled();
  });

  describe("installed again on an iPhone whose keychain kept the last install's token", () => {
    beforeEach(() => {
      runAs("ios");
      stored.clear();
      keychain.items.set("caretook.session-token", "earlier.token");
    });

    it("drops that token, saying so without it, and keeps the one of whoever signs in next", async () => {
      const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
      onTestFinished(() => warned.mockRestore());
      expect(await tokenStore.header()).toEqual({});
      expect(keychain.items.size).toBe(0);
      await tokenStore.set("signed.token");
      resetTokenCache();
      expect(await tokenStore.get()).toBe("signed.token");
      expect(warned).toHaveBeenCalledOnce();
      expect(JSON.stringify(warned.mock.calls)).not.toContain("earlier.token");
    });

    it("never sends it while it can't be removed, and drops it at a later try", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      keychain.remove.mockRejectedValueOnce(new Error("errSecInteractionNotAllowed"));
      expect(await tokenStore.readable()).toBe(false);
      resetTokenCache();
      expect(await tokenStore.get()).toBeNull();
      expect(keychain.items.size).toBe(0);
    });

    it("keeps a sign-in made while it couldn't be removed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      keychain.remove.mockRejectedValueOnce(new Error("errSecInteractionNotAllowed"));
      expect(await tokenStore.readable()).toBe(false);
      await tokenStore.set("signed.token");
      resetTokenCache();
      expect(await tokenStore.get()).toBe("signed.token");
    });

    it.each([
      ["someone signed in", "caretook:session-user", '{"id":"u1"}'],
      ["a sign-out still owed", "caretook:sign-out-pending", '{"session":"s1","user":"u1"}'],
    ])("keeps the token of an app updated from before the mark, with %s", async (_, key, value) => {
      stored.set(key, value);
      expect(await tokenStore.get()).toBe("earlier.token");
      // Known from then on, with the user gone too.
      stored.delete(key);
      resetTokenCache();
      expect(await tokenStore.get()).toBe("earlier.token");
    });

    it("keeps the token where the app's own storage keeps nothing, so can't tell", async () => {
      vi.stubGlobal("localStorage", undefined);
      expect(await tokenStore.get()).toBe("earlier.token");
    });
  });

  it("tells Android's failing keystore, which answers as if nothing were stored, from an empty one", async () => {
    runAs("android");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await tokenStore.readable()).toBe(true);
    resetTokenCache();
    keychain.items.set("caretook.session-token", "signed.token");
    keychain.get.mockRejectedValueOnce(new Error("Item with given key does not exist"));
    expect(await tokenStore.readable()).toBe(false);
    expect(await tokenStore.get()).toBe("signed.token");
  });

  it("holds nothing on the web, where the session is the cookie", async () => {
    runAs("web");
    await tokenStore.set("signed.token");
    expect(await tokenStore.get()).toBeNull();
    expect(await tokenStore.header()).toEqual({});
    expect(await tokenStore.readable()).toBe(true);
    await tokenStore.clear();
    expect(keychain.set).not.toHaveBeenCalled();
    expect(keychain.remove).not.toHaveBeenCalled();
  });
});
