// This browser's push subscription (staff notifications). It imports types
// only, so sign-out can load it cheaply.
import type { StaffDevice } from "@caretook/data/domain";

/** The longest sign-out waits for the browser to unsubscribe. */
const END_PUSH_MS = 2000;

/** The parts of `navigator` used here (a parameter, so tests pass a fake). */
export type PushNavigator = {
  serviceWorker?: {
    getRegistration(): Promise<
      | {
          pushManager?: {
            getSubscription(): Promise<{ unsubscribe(): Promise<boolean> } | null>;
          };
        }
      | undefined
    >;
  };
};

const unsubscribe = async (nav: PushNavigator) => {
  // Never `ready`: with no worker it doesn't settle.
  const registration = await nav.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return false;
  const ended = await subscription.unsubscribe();
  if (!ended) console.error("The browser didn't end its push subscription");
  return ended;
};

/** An error's name alone: a browser's message could hold the push address. */
const errorName = (e: unknown) => (e instanceof Error ? e.name : "unknown error");

/**
 * Ends this browser's push subscription, if it has one. Never throws, and
 * settles within `ms` even if the browser never answers; resolves whether it
 * unsubscribed, and logs a failure or a missed limit. The server isn't told:
 * its next send finds the address dead and drops it.
 */
export const endPushOnDevice = ({
  nav = navigator,
  ms = END_PUSH_MS,
}: { nav?: PushNavigator; ms?: number } = {}) =>
  new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      console.error("Ending push notifications is still running; going on without it");
      resolve(false);
    }, ms);
    void unsubscribe(nav)
      .catch((e: unknown) => {
        console.error("Couldn't end push notifications", errorName(e));
        return false;
      })
      .then((ended) => {
        clearTimeout(timer);
        resolve(ended);
      });
  });

/** A subscription as the server takes it; null if the browser left a part out. */
const deviceOf = (subscription: PushSubscription): StaffDevice | null => {
  const { endpoint, keys: { p256dh, auth } = {} } = subscription.toJSON();
  return endpoint && p256dh && auth ? { endpoint, keys: { p256dh, auth } } : null;
};

/** This browser's push subscription, or null with none. Never throws: one that can't be read is logged and counts as none. */
export const currentDevice = async (): Promise<StaffDevice | null> => {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    return subscription ? deviceOf(subscription) : null;
  } catch (e) {
    console.error("Couldn't read the push subscription", errorName(e));
    return null;
  }
};

/** The longest turning on waits for the service worker and the browser's push service, once allowed. */
const START_PUSH_MS = 20_000;

/** The public key's bytes: not every browser takes its base64url text. */
const keyBytes = (publicKey: string) =>
  Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

const subscribe = async (publicKey: string) => {
  // `ready`, as on a first visit the worker may still be installing.
  const { pushManager } = await navigator.serviceWorker.ready;
  // Never reused: it may be made with another key, or be one the push service has dropped.
  await (await pushManager.getSubscription())?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
};

/** The new device, or why there's none: permission refused, the question closed unanswered, or a failure (logged). */
export type PushStart = { device: StaffDevice } | { refused: "blocked" | "dismissed" | "failed" };

/**
 * Asks permission and subscribes this browser with the server's public key,
 * ending any subscription it had. Call it in the press itself: Safari asks
 * only then. The server isn't told. Never throws.
 */
export const startPushOnDevice = async (publicKey: string): Promise<PushStart> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return { refused: permission === "denied" ? "blocked" : "dismissed" };
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new DOMException("No answer", "TimeoutError")), START_PUSH_MS);
    });
    const device = deviceOf(await Promise.race([subscribe(publicKey), late]));
    if (device) return { device };
    console.error("The browser's push subscription has no address or keys");
  } catch (e) {
    console.error("Couldn't start push notifications", errorName(e));
  } finally {
    clearTimeout(timer);
  }
  return { refused: "failed" };
};
