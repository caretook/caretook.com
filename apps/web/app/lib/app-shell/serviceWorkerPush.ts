// What the service worker shows for a push and where a tap on it goes, pure so
// it's unit-tested without a browser. It imports only a constant, so the worker stays small.
// Staff pushes open a page under /admin, a member's reminders one under /app;
// a tap opens nothing else.

import { ADMIN_PATH } from "../admin/adminPath";

/** Shown when a push can't be read: a browser may withdraw permission from a site that shows nothing. */
const PLAIN_TITLE = "Caretook";

/** A notification's data, read back when it's tapped. */
export type PushData = { path: string };

/** `showNotification`'s options (the DOM library's type lacks `renotify`). */
export type PushOptions = { body: string; tag: string; renotify: true; icon: string; data: PushData };

export type PushNotice = { title: string; options: PushOptions };

const fieldsOf = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const textOr = (value: unknown, fallback: string) =>
  typeof value === "string" && value !== "" ? value : fallback;

const under = (root: string) => (pathname: string) => pathname === root || pathname.startsWith(`${root}/`);
export const isAdminPath = under(ADMIN_PATH);
const isAppPath = under("/app");

/** The notice for a push's text, `{ title, body, path, tag }` as JSON; a plain one when it isn't that. */
export function pushNotice(text: string): PushNotice {
  const message = fieldsOf(parsed(text));
  const title = textOr(message.title, "");
  const { body, tag, path } = title ? message : {};
  return {
    title: title || PLAIN_TITLE,
    options: {
      body: textOr(body, ""),
      // Never empty: `renotify` with no tag is refused, and nothing would show.
      tag: textOr(tag, "caretook"),
      renotify: true,
      icon: "/icons/icon-192.png",
      data: { path: pushPathOf({ path }) },
    },
  };
}

/** The page a notification's data opens: its path when that is /admin, /app or under them, else /admin. */
export function pushPathOf(data: unknown): string {
  const { path } = fieldsOf(data);
  if (typeof path !== "string" || !path.startsWith("/")) return ADMIN_PATH;
  // Read as the browser would, so `//host`, `/\host` and `..` are judged by where they lead.
  const base = "https://caretook.invalid";
  try {
    const url = new URL(path, base);
    if (url.origin === base && (isAdminPath(url.pathname) || isAppPath(url.pathname)))
      return url.pathname + url.search + url.hash;
  } catch {
    // Not an address (`URL.canParse` is missing on iOS 16, which has push).
  }
  return ADMIN_PATH;
}

/**
 * An open window of ours already in /admin, else undefined. Never one showing the app, where a
 * note may be half written. A browser may give the address a window was loaded at, not where it
 * is now, so this holds only while /admin's links into /app are full page loads.
 */
export const windowToReuse = <Client extends { url: string }>(clients: readonly Client[], origin: string) =>
  clients.find((client) => {
    const url = new URL(client.url);
    return url.origin === origin && isAdminPath(url.pathname);
  });
