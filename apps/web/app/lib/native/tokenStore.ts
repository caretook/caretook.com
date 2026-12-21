// The app's sign-in: the bearer token Better Auth hands the
// native app (`set-auth-token`; cookies don't cross from the app's origin to
// the API's), kept in the phone's secure storage (the iOS Keychain, the
// Android Keystore), never in localStorage or a plain file. On the web there
// is none: the session is the cookie. A copy stays in memory, so the requests
// after the first don't wait on the plugin.

import { isNativeApp } from "./platform";

/** The token's key in secure storage. */
const KEY = "caretook.session-token";

/** undefined: not read yet. */
let cached: string | null | undefined;

/**
 * The plugin's module, never the plugin itself out of an async function:
 * a Capacitor plugin is a proxy that answers every property, so a promise
 * resolving to it calls its `then`, which is "not implemented" (it hung the
 * app's start).
 */
const loadPlugin = () => import("capacitor-secure-storage-plugin");

/** The stored token, or null (none, or not the app). */
async function get(): Promise<string | null> {
  if (!isNativeApp()) return null;
  if (cached !== undefined) return cached;
  try {
    cached = (await (await loadPlugin()).SecureStoragePlugin.get({ key: KEY })).value || null;
  } catch {
    // The plugin throws for a key it doesn't hold.
    cached = null;
  }
  return cached;
}

/** Keep `token` (Better Auth's signed session token). Nothing on the web. */
async function set(token: string): Promise<void> {
  if (!isNativeApp()) return;
  cached = token;
  await (await loadPlugin()).SecureStoragePlugin.set({ key: KEY, value: token });
}

/** Forget the token (sign-out). Nothing on the web. */
async function clear(): Promise<void> {
  if (!isNativeApp()) return;
  cached = null;
  try {
    await (await loadPlugin()).SecureStoragePlugin.remove({ key: KEY });
  } catch {
    // Nothing stored: nothing to remove.
  }
}

/** The `Authorization` header for the stored token, or none. */
async function header(): Promise<Record<string, string>> {
  const token = await get();
  return token ? { authorization: `Bearer ${token}` } : {};
}

export const tokenStore = { get, set, clear, header };

/** Tests only: forget the in-memory copy. */
export const resetTokenCache = () => {
  cached = undefined;
};
