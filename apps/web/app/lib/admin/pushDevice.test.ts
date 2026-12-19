import { afterEach, expect, test, vi } from "vitest";
import { endPushOnDevice, type PushNavigator } from "./pushDevice";

afterEach(() => vi.useRealTimers());

type Registration = Awaited<ReturnType<NonNullable<PushNavigator["serviceWorker"]>["getRegistration"]>>;

const withRegistration = (registration: Registration): PushNavigator => ({
  serviceWorker: { getRegistration: () => Promise.resolve(registration) },
});

const never = () => new Promise<never>(() => undefined);

test("unsubscribes this browser's subscription", async () => {
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const nav = withRegistration({ pushManager: { getSubscription: () => Promise.resolve({ unsubscribe }) } });
  expect(await endPushOnDevice({ nav })).toBe(true);
  expect(unsubscribe).toHaveBeenCalledOnce();
});

test.for<[string, PushNavigator]>([
  ["no service worker", {}],
  ["no registration", withRegistration(undefined)],
  ["no push", withRegistration({})],
  ["no subscription", withRegistration({ pushManager: { getSubscription: () => Promise.resolve(null) } })],
  [
    "a refusal",
    withRegistration({ pushManager: { getSubscription: () => Promise.reject(new Error("Fictional")) } }),
  ],
  [
    "a throw",
    {
      get serviceWorker(): never {
        throw new Error("Fictional");
      },
    },
  ],
])("with %s, resolves false without waiting for the limit", async ([, nav]) => {
  vi.useFakeTimers();
  expect(await endPushOnDevice({ nav })).toBe(false);
});

test.for<[string, PushNavigator]>([
  ["the registration", { serviceWorker: { getRegistration: never } }],
  ["the subscription", withRegistration({ pushManager: { getSubscription: never } })],
  [
    "the unsubscribe",
    withRegistration({ pushManager: { getSubscription: () => Promise.resolve({ unsubscribe: never }) } }),
  ],
])("settles within 2 seconds when the browser never answers for %s", async ([, nav]) => {
  vi.useFakeTimers();
  const settled = vi.fn();
  void endPushOnDevice({ nav }).then(settled);
  await vi.advanceTimersByTimeAsync(2000);
  expect(settled).toHaveBeenCalledWith(false);
});
