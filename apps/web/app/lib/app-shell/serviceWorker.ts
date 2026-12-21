// The service worker (B-144): written to the web client build as /sw.js by
// scripts/build/service-worker.mjs, which bundles this file and replaces
// __PRECACHE__ (the build's precache list: the shell, the offline page, the assets),
// __TEXT__ (the translations' chunks, kept only for the languages this device uses) and __SW_VERSION__.
// The web target only: the native app ships its files, and the dev server
// never registers a worker (entry.client.tsx).
//
// Updates: a new worker installs and waits (no skipWaiting on install), so a
// tab on the old version keeps its old chunks; the page shows "A new version
// is ready" and its Reload posts SKIP_WAITING. Activate deletes the other
// versions' caches and takes over open pages.
import {
  carriedText,
  deleteStaleCaches,
  fetchAndKeep,
  fromCache,
  keepText,
  networkOrOffline,
  precache,
} from "./serviceWorkerCaches";
import { isAdminPath } from "./pushPath";
import { pushNotice, pushPathOf, type PushOptions, windowToReuse } from "./serviceWorkerPush";
import { isLanguageMessage, routeRequest, SHELL_PATH, SKIP_WAITING } from "./serviceWorkerRoutes";

declare const __PRECACHE__: string[];
declare const __TEXT__: string[];
declare const __SW_VERSION__: string;

// The few service-worker types used here (apps/web's TypeScript has the DOM
// library, not the webworker one, and the two don't mix in one program).
type ExtendableEvent = Event & { waitUntil(work: Promise<unknown>): void };
type FetchEvent = ExtendableEvent & { request: Request; respondWith(response: Promise<Response>): void };
type MessageEvent = ExtendableEvent & { data: unknown };
type PushEvent = ExtendableEvent & { data: { text(): string } | null };
type NotificationClickEvent = ExtendableEvent & { notification: { data: unknown; close(): void } };
type WindowClient = { url: string; focus(): Promise<WindowClient>; navigate(url: string): Promise<unknown> };
type WorkerScope = {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
    matchAll(options: { type: "window" }): Promise<readonly WindowClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
  registration: { showNotification(title: string, options: PushOptions): Promise<void> };
  addEventListener(type: "install" | "activate", listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: FetchEvent) => void): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  addEventListener(type: "push", listener: (event: PushEvent) => void): void;
  addEventListener(type: "notificationclick", listener: (event: NotificationClickEvent) => void): void;
};

const worker = self as unknown as WorkerScope;
const version = __SW_VERSION__;
const precached = new Set(__PRECACHE__);

worker.addEventListener("install", (event) => {
  event.waitUntil(
    carriedText(caches, __TEXT__).then((text) =>
      precache(caches, version, [...__PRECACHE__, ...text], worker.location.origin),
    ),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(deleteStaleCaches(caches, version).then(() => worker.clients.claim()));
});

worker.addEventListener("message", (event) => {
  if (event.data === SKIP_WAITING) event.waitUntil(worker.skipWaiting());
  // Offline now: the chunk is kept on its next use (`keep`), or the next time a page says so.
  if (isLanguageMessage(event.data))
    event.waitUntil(
      keepText(caches, version, __TEXT__, event.data.language, worker.location.origin).catch(() => undefined),
    );
});

// Every push shows a notice, even one that can't be read: a browser may withdraw permission otherwise.
worker.addEventListener("push", (event) => {
  const { title, options } = pushNotice(event.data?.text() ?? "");
  event.waitUntil(worker.registration.showNotification(title, options));
});

worker.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = pushPathOf(event.notification.data);
  // A reminder's page in a new window: an open /app one may hold a half-written note.
  event.waitUntil(
    isAdminPath(new URL(path, worker.location.origin).pathname)
      ? openAdmin(path)
      : worker.clients.openWindow(path),
  );
});

async function openAdmin(path: string) {
  // Only windows this worker controls: no other can be navigated.
  const open = windowToReuse(await worker.clients.matchAll({ type: "window" }), worker.location.origin);
  if (!open) return worker.clients.openWindow(path);
  try {
    // Focus first: a browser allows it only shortly after the tap, and the page may load slowly.
    return await (await open.focus()).navigate(path);
  } catch (error) {
    // The window closed meanwhile, or the browser refused. The name only: a message may hold an address.
    console.warn(
      "A tapped notification couldn't reuse the open window",
      error instanceof Error ? error.name : "unknown",
    );
    return worker.clients.openWindow(path);
  }
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const route = routeRequest(
    { url, mode: request.mode, method: request.method },
    worker.location.origin,
    precached,
  );
  // The network: not answering leaves the request to the browser, as if there were no worker.
  if (route === "network") return;
  // A page outside /app: the network first, the offline page only when it fails.
  if (route === "offline") {
    event.respondWith(networkOrOffline(caches, version, request));
    return;
  }
  const key = route === "shell" ? SHELL_PATH : url.pathname;
  // A kept asset (not precached: the other SQLite builds, files PowerSync's
  // workers load) is stored on its first good answer, so it's there offline.
  const miss = () => (route === "keep" ? fetchAndKeep(caches, version, key, request) : fetch(request));
  event.respondWith(fromCache(caches, version, key).then((cached) => cached ?? miss()));
});
