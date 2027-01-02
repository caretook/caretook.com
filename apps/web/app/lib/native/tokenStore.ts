// The app's sign-in: the bearer token Better Auth hands the
// native app (`set-auth-token`; cookies don't cross from the app's origin to
// the API's), kept in the phone's secure storage (the iOS Keychain, the
// Android Keystore), never in localStorage or a plain file. On the web there
// is none: the session is the cookie. A copy stays in memory, so the requests
// after the first don't wait on the plugin.

import { USER_KEY } from "../auth/keptMark";
import { signOutPending } from "../auth/signOutMarks";
import { readItem, writeItem } from "../auth/storedItem";
import { isNativeApp, nativePlatform } from "./platform";

/** The token's key in secure storage. */
const KEY = "caretook.session-token";

/** The plugin's rejection for a key it doesn't hold, the same on iOS and Android (0.15.0). */
const NOT_STORED = "Item with given key does not exist";

const notStored = (error: unknown) => (error as Error | undefined)?.message === NOT_STORED;

/**
 * localStorage, which goes with a deleted app: this install has looked at the token once. An iPhone's Keychain
 * outlives the app, so a token found with no such mark is an earlier install's.
 */
const LOOKED_KEY = "caretook:token-looked";
const LOOKED = "1";
const markLooked = () => writeItem(LOOKED_KEY, LOOKED);

/** Whether a token just read was left by an earlier install. Storage that keeps nothing can't say, so never then. */
const isEarlierInstalls = () => {
  if (nativePlatform() !== "ios" || readItem(LOOKED_KEY) === LOOKED) return false;
  // An app from before the mark: these go with a deleted app too, so the token is this install's.
  if (readItem(USER_KEY) !== null || signOutPending()) return false;
  // Not the mark yet: quit before the token is gone, the next start looks again.
  writeItem(LOOKED_KEY, "0");
  return readItem(LOOKED_KEY) !== null;
};

/** undefined: not read yet. */
let cached: string | null | undefined;

/**
 * The plugin's module, never the plugin itself out of an async function:
 * a Capacitor plugin is a proxy that answers every property, so a promise
 * resolving to it calls its `then`, which is "not implemented" (it hung the
 * app's start).
 */
const loadPlugin = () => import("capacitor-secure-storage-plugin");

/** What the phone's storage said: the token (null for none), or `refused` when it couldn't be read (logged). */
async function read(): Promise<{ token: string | null; refused?: true }> {
  if (cached !== undefined) return { token: cached };
  const refused = (error: unknown) => {
    // Read again on the next request (nothing cached).
    console.error("Token store: couldn't read the session token", error);
    return { token: null, refused: true } as const;
  };
  let found: string | null;
  try {
    found = (await (await loadPlugin()).SecureStoragePlugin.get({ key: KEY })).value || null;
  } catch (error) {
    if (!notStored(error)) return refused(error);
    try {
      if (await stillListed()) return refused(new Error("listed, but not given"));
    } catch (listError) {
      return refused(listError);
    }
    found = null;
  }
  // Someone signed in meanwhile: theirs is the one.
  if (cached !== undefined) return { token: cached };
  // Whoever it was may have signed out offline just before they deleted the app, and the mark of that went with it.
  if (found !== null && isEarlierInstalls()) {
    if (!(await remove())) return refused(new Error("an earlier install's, and it can't be removed"));
    // Tells a sign-out nobody asked for (storage the phone cleared, say) from an ordinary one. Never the token itself.
    console.warn("Token store: dropped a session token found with no mark of this install");
    found = null;
  }
  markLooked();
  cached ??= found;
  return { token: cached };
}

/**
 * Android's plugin answers a keystore that fails as if the key weren't there
 * (0.15.0, `getData`), but still lists it; iOS tells the two apart itself.
 */
const stillListed = async () =>
  nativePlatform() === "android" &&
  (await (await loadPlugin()).SecureStoragePlugin.keys()).value.includes(KEY);

/** The stored token, or null (none, not the app, or not readable just now: signed out for this request). */
async function get(): Promise<string | null> {
  return isNativeApp() ? (await read()).token : null;
}

/**
 * Could the token be read (none stored counts)? False means a request now goes
 * out without it, so "no session" says nothing. A good read is kept, so the
 * request after it sends the same token. Always true on the web.
 */
async function readable(): Promise<boolean> {
  return !isNativeApp() || !(await read()).refused;
}

/** Keep `token` (Better Auth's signed session token). Nothing on the web. */
async function set(token: string): Promise<void> {
  if (!isNativeApp()) return;
  cached = token;
  await (await loadPlugin()).SecureStoragePlugin.set({ key: KEY, value: token });
  markLooked();
}

/** Take the token out of the phone's storage; false (logged) if that failed and it is still there. */
async function remove(): Promise<boolean> {
  try {
    await (await loadPlugin()).SecureStoragePlugin.remove({ key: KEY });
  } catch (error) {
    // Nothing stored is nothing to remove; any other failure leaves the token on the device.
    if (!notStored(error)) {
      console.error("Token store: couldn't remove the session token", error);
      return false;
    }
  }
  return true;
}

/** Forget the token (sign-out). Nothing on the web. */
async function clear(): Promise<void> {
  if (!isNativeApp()) return;
  cached = null;
  await remove();
}

/**
 * Give up a token that can't be read. Resolves whether it is gone: one that
 * can't be removed either may be read again some day, so it is still counted
 * as there (`readable` asks the phone again).
 */
async function discard(): Promise<boolean> {
  if (!isNativeApp()) return true;
  const gone = await remove();
  if (gone) cached = null;
  return gone;
}

/** The `Authorization` header for the stored token, or none. */
async function header(): Promise<Record<string, string>> {
  const token = await get();
  return token ? { authorization: `Bearer ${token}` } : {};
}

export const tokenStore = { get, readable, set, clear, discard, header };

/** Tests only: forget the in-memory copy. */
export const resetTokenCache = () => {
  cached = undefined;
};
