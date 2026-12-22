// Where a tapped push may lead, read from the notification's data: the one
// rule for the service worker (serviceWorkerPush.ts) and the phone's app
// (lib/native/push.ts), each naming the paths it opens. It imports only a
// constant, so the worker stays small.

import { ADMIN_PATH } from "../admin/adminPath";

const under = (root: string) => (pathname: string) => pathname === root || pathname.startsWith(`${root}/`);
export const isAdminPath = under(ADMIN_PATH);
export const isAppPath = under("/app");

/** The `path` in a push's data when it is one of ours that `opens` allows (query and hash kept), else null. */
export function pushPathIn(data: unknown, opens: (pathname: string) => boolean): string | null {
  const path = typeof data === "object" && data !== null ? (data as { path?: unknown }).path : undefined;
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  // Read as the browser would, so `//host`, `/\host` and `..` are judged by where they lead.
  const base = "https://caretook.invalid";
  try {
    const url = new URL(path, base);
    return url.origin === base && opens(url.pathname) ? url.pathname + url.search + url.hash : null;
  } catch {
    // Not an address (`URL.canParse` is missing on iOS 16, which has push).
    return null;
  }
}
