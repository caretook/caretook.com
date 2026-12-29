/**
 * A phone's keychain with nothing in it, for component tests as the app on a phone (`onPhone`):
 *   vi.mock("capacitor-secure-storage-plugin", () => import("<…>/test/emptyKeychain"));
 * Without it Capacitor's stand-in never answers, and each page waits 3 s for the session's token.
 */
export const SecureStoragePlugin = {
  get: () => Promise.reject(new Error("Item with given key does not exist")),
  keys: () => Promise.resolve({ value: [] }),
};
