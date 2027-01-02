import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A sign-out owed to the server on a phone whose keychain can't give the old
// session's token back. The keychain and the server are stand-ins.

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signOut: vi.fn() }));
vi.mock("./auth-client", () => ({ authClient: auth }));
const keychain = vi.hoisted(() => ({ get: vi.fn(), remove: vi.fn(), set: vi.fn(), keys: vi.fn() }));
vi.mock("capacitor-secure-storage-plugin", () => ({ SecureStoragePlugin: keychain }));

import { resetTokenCache, tokenStore } from "../native/tokenStore";
import { finishForSignIn, finishPendingSignOut, oweSignOut } from "./pendingSignOut";

const PENDING = "caretook:sign-out-pending";
const REFUSED = new Error("Keychain error -26275: Unable to decode the provided data.");
let items: Map<string, string>;

beforeEach(() => {
  items = new Map([[PENDING, JSON.stringify({ at: 1, session: "s-old", user: "u1" })]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  resetTokenCache();
  keychain.get.mockReset().mockRejectedValue(REFUSED);
  keychain.remove.mockReset().mockResolvedValue({ value: true });
  auth.getSession.mockReset();
  auth.signOut.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a sign-out owed on a phone whose keychain refuses the token", () => {
  it("no longer stops a sign-in: the token is given up, and nothing is owed", async () => {
    expect(await finishPendingSignOut()).toBe("pending");
    expect(await finishForSignIn()).toBe("signedOut");
    expect(keychain.remove).toHaveBeenCalledOnce();
    expect(items.has(PENDING)).toBe(false);
    expect(await tokenStore.get()).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("stays owed, token and all, when the refusal has passed by the second read", async () => {
    keychain.get.mockRejectedValueOnce(REFUSED).mockResolvedValue({ value: "signed.token" });
    expect(await finishForSignIn()).toBe("pending");
    expect(keychain.remove).not.toHaveBeenCalled();
    expect(items.has(PENDING)).toBe(true);
  });

  it("stays owed, token and all, while the device isn't wiped", async () => {
    vi.doMock("./session", () => ({ finishOwedWipe: () => Promise.resolve(false) }));
    items.set(PENDING, JSON.stringify({ at: 1, session: "s-old", user: "u1", wipe: true }));
    expect(await finishForSignIn()).toBe("pending");
    expect(keychain.remove).not.toHaveBeenCalled();
    expect(items.has(PENDING)).toBe(true);
  });

  it("stays owed, at every try, while the token can't be removed either", async () => {
    keychain.remove.mockRejectedValue(REFUSED);
    expect(await finishForSignIn()).toBe("pending");
    expect(await finishForSignIn()).toBe("pending");
    expect(items.has(PENDING)).toBe(true);
  });
});

it("a sign-out that names nobody owes nothing, and takes back no earlier one's mark", () => {
  const earlier = items.get(PENDING);
  oweSignOut(null, null)();
  expect(items.get(PENDING)).toBe(earlier);
  const takeBack = oweSignOut("s-new", null);
  expect(JSON.parse(items.get(PENDING)!)).toMatchObject({ session: "s-new", user: null });
  takeBack();
  expect(items.has(PENDING)).toBe(false);
});
