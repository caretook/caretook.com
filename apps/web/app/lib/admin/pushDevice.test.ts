import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { endPushOnDevice, type PushNavigator } from "./pushDevice";

const logged = vi.spyOn(console, "error");

beforeEach(() => void logged.mockReset());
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
  expect(logged).not.toHaveBeenCalled();
});

test.for<[string, PushNavigator]>([
  ["no service worker", {}],
  ["no registration", withRegistration(undefined)],
  ["no push", withRegistration({})],
  ["no subscription", withRegistration({ pushManager: { getSubscription: () => Promise.resolve(null) } })],
])("with %s, resolves false and logs nothing", async ([, nav]) => {
  vi.useFakeTimers();
  expect(await endPushOnDevice({ nav })).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(logged).not.toHaveBeenCalled();
});

const ADDRESS = "https://push.example.test/fictional-address";
const refuse = () => Promise.reject(new Error(`Failed for ${ADDRESS}`));

test.for<[string, PushNavigator]>([
  ["a refused subscription", withRegistration({ pushManager: { getSubscription: refuse } })],
  [
    "a refused unsubscribe",
    withRegistration({ pushManager: { getSubscription: () => Promise.resolve({ unsubscribe: refuse }) } }),
  ],
  [
    "an unsubscribe that answers no",
    withRegistration({
      pushManager: { getSubscription: () => Promise.resolve({ unsubscribe: () => Promise.resolve(false) }) },
    }),
  ],
  [
    "a throw",
    {
      get serviceWorker(): never {
        throw new Error(`Failed for ${ADDRESS}`);
      },
    },
  ],
])("with %s, resolves false at once and logs it without the push address", async ([, nav]) => {
  vi.useFakeTimers();
  expect(await endPushOnDevice({ nav })).toBe(false);
  expect(logged).toHaveBeenCalledOnce();
  expect(logged.mock.calls.flat().map(String).join(" ")).not.toContain(ADDRESS);
});

test.for<[string, PushNavigator]>([
  ["the registration", { serviceWorker: { getRegistration: never } }],
  ["the subscription", withRegistration({ pushManager: { getSubscription: never } })],
  [
    "the unsubscribe",
    withRegistration({ pushManager: { getSubscription: () => Promise.resolve({ unsubscribe: never }) } }),
  ],
])("settles within 2 seconds and logs it when the browser never answers for %s", async ([, nav]) => {
  vi.useFakeTimers();
  const settled = vi.fn();
  void endPushOnDevice({ nav }).then(settled);
  await vi.advanceTimersByTimeAsync(2000);
  expect(settled).toHaveBeenCalledWith(false);
  expect(logged).toHaveBeenCalledOnce();
});
