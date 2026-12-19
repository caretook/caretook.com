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
