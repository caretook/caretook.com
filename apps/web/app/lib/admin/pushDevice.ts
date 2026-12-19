// This browser's push subscription (staff notifications). No imports, so
// sign-out can load it cheaply.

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
  return subscription ? subscription.unsubscribe() : false;
};

/**
 * Ends this browser's push subscription, if it has one. Never throws, and
 * settles within `ms` even if the browser never answers; resolves whether it
 * unsubscribed. The server isn't told: its next send finds the address dead
 * and drops it.
 */
export const endPushOnDevice = ({
  nav = navigator,
  ms = END_PUSH_MS,
}: { nav?: PushNavigator; ms?: number } = {}) =>
  new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    void unsubscribe(nav)
      .catch(() => false)
      .then((ended) => {
        clearTimeout(timer);
        resolve(ended);
      });
  });
