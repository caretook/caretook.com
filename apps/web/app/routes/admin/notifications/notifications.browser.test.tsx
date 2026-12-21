import type { PushApi } from "./notificationsData";

import { ORPCError } from "@orpc/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../../test/api";
import { markInstalled } from "~/lib/app-shell/installWatch";
import { resetInstall } from "~/lib/app-shell/install";
import { openAdmin, postedForms } from "../adminWorld";
import { pushAction } from "./notificationsData";
import * as notifications from "./route";

// /admin/notifications over a fake browser push and a stubbed `admin.push`
// (the route's server loader needs a staff session). Nothing reaches a push
// service; the addresses and keys are made up.

const PUBLIC_KEY = "B".repeat(87);
const KEYS = { p256dh: "C".repeat(87), auth: "D".repeat(22) };
const addressOf = (n: number) => `https://fcm.googleapis.com/fcm/send/fictional-${n}`;

/** This browser's push, as a real one's: subscribing again gives the one it has, and after it ends a new address. */
const fakePush = ({
  subscribed = false,
  permission = "default",
  answers = "granted",
}: { subscribed?: boolean; permission?: NotificationPermission; answers?: NotificationPermission } = {}) => {
  let made = 0;
  let current: { endpoint: string } | null = null;
  const subscribe = () => {
    if (current) return Promise.resolve(current);
    const endpoint = addressOf(++made);
    current = {
      endpoint,
      toJSON: () => ({ endpoint, keys: KEYS }),
      unsubscribe: () => {
        current = null;
        return Promise.resolve(true);
      },
    } as { endpoint: string };
    return Promise.resolve(current);
  };
  if (subscribed) void subscribe();
  const registration = {
    pushManager: { getSubscription: () => Promise.resolve(current), subscribe },
  } as unknown as ServiceWorkerRegistration;
  vi.spyOn(navigator.serviceWorker, "getRegistration").mockResolvedValue(registration);
  vi.spyOn(navigator.serviceWorker, "ready", "get").mockReturnValue(Promise.resolve(registration));
  const state = { permission };
  vi.spyOn(Notification, "permission", "get").mockImplementation(() => state.permission);
  vi.spyOn(Notification, "requestPermission").mockImplementation(() => {
    state.permission = answers;
    return Promise.resolve(answers);
  });
  return {
    address: () => current?.endpoint ?? null,
    allow: () => void (state.permission = "default"),
  };
};

type TestResult = Awaited<ReturnType<PushApi["test"]>>["result"];

/** The page over a server that has the devices at `stored` turned on. */
const open = async ({
  stored = [],
  publicKey = PUBLIC_KEY,
  tested = "sent",
  refuseOn = false,
  reminds = false,
}: {
  stored?: string[];
  publicKey?: string | null;
  tested?: TestResult;
  refuseOn?: boolean;
  reminds?: boolean;
} = {}) => {
  const devices = new Set(stored);
  const calls = apiCalls();
  const at = (input: unknown) => (input as { endpoint: string }).endpoint;
  const handlers = calls.record({
    status: (input) => ({ on: devices.has(at(input)), reminds }),
    turnOn: (input) => {
      if (refuseOn) throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Not now" });
      devices.add(at(input));
      return { on: true };
    },
    turnOff: (input) => {
      devices.delete(at(input));
      return { on: false, reminds };
    },
    test: () => ({ result: tested }),
  });
  const call = (name: string) => async (input: unknown) => (await handlers[name]?.(input)) as never;
  const api: PushApi = {
    status: call("status"),
    turnOn: call("turnOn"),
    turnOff: call("turnOff"),
    test: call("test"),
  };
  const { screen } = await openAdmin({
    staff: "support",
    routes: {
      path: "/admin/notifications",
      module: notifications,
      loaderData: { publicKey },
      actionResult: postedForms((form) => pushAction(form, api)).actionResult,
    },
    url: "/admin/notifications",
  });
  const button = (name: string) => screen.getByRole("button", { name });
  return { screen, calls, devices, button };
};

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

/** This browser as an iPhone's, its user agent ending in `tail`. */
const onIphone = (tail: string) => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    matchMedia(query === "(pointer: coarse)" ? "all" : query),
  );
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(`${IPHONE} ${tail}`);
};

const pushManager = Object.getOwnPropertyDescriptor(window, "PushManager");
/** A browser with no push at all; `afterEach` gives it back. */
const withoutPush = () => void Reflect.deleteProperty(window, "PushManager");

const showsState = (state: string) =>
  expect.element(page.getByCss(`[data-push-state="${state}"]`)).toBeVisible();
const said = () => page.getByCss("[data-push-said]");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetInstall();
  if (pushManager) Object.defineProperty(window, "PushManager", pushManager);
});

describe("/admin/notifications", () => {
  it("turns on, sends a test and turns off, on the server and in the browser", async () => {
    const push = fakePush();
    const { button, calls, devices } = await open();
    await showsState("off");
    expect(button("Send a test").query()).toBeNull();

    await userEvent.click(button("Turn on"));
    await showsState("on");
    expect(calls.of("turnOn")).toEqual([{ endpoint: addressOf(1), keys: KEYS }]);

    await userEvent.click(button("Send a test"));
    await expect.element(said()).toHaveRole("status");
    await expect.poll(() => said().element().textContent).not.toBe("");
    expect(calls.of("test")).toEqual([{ endpoint: addressOf(1) }]);

    await userEvent.click(button("Turn off"));
    await showsState("off");
    expect([...devices]).toEqual([]);
    await expect.poll(push.address).toBeNull();
  });

  it("shows a device that is on, and turns it off when its test finds it gone", async () => {
    fakePush({ subscribed: true, permission: "granted" });
    const { button } = await open({ stored: [addressOf(1)], tested: "gone" });
    await showsState("on");
    await userEvent.click(button("Send a test"));
    await showsState("off");
    await expect.element(said()).toHaveRole("alert");
  });

  it("shows a device the server dropped as off, and turns it on with a new address", async () => {
    fakePush({ subscribed: true, permission: "granted" });
    const { button, devices } = await open();
    await showsState("off");
    await userEvent.click(button("Turn on"));
    await showsState("on");
    expect([...devices]).toEqual([addressOf(2)]);
  });

  it("ends the browser's subscription when the server refuses to turn on", async () => {
    const push = fakePush();
    const { button } = await open({ refuseOn: true });
    await userEvent.click(button("Turn on"));
    await expect.element(said()).toHaveRole("alert");
    await showsState("off");
    await expect.poll(push.address).toBeNull();
  });

  it("keeps the browser's subscription, turning off and on again, while event reminders use it", async () => {
    const push = fakePush({ subscribed: true, permission: "granted" });
    const { button, devices } = await open({ stored: [addressOf(1)], reminds: true });
    await showsState("on");
    await userEvent.click(button("Turn off"));
    await showsState("off");
    expect(push.address()).toBe(addressOf(1));
    await userEvent.click(button("Turn on"));
    await showsState("on");
    expect(push.address()).toBe(addressOf(1));
    expect([...devices]).toEqual([addressOf(1)]);
  });

  it("says how to allow notifications once refused, and looks again when asked", async () => {
    const push = fakePush({ answers: "denied" });
    const { button, calls } = await open();
    await userEvent.click(button("Turn on"));
    await showsState("blocked");
    expect(button("Turn on").query()).toBeNull();
    expect(calls.calls).toEqual([]);
    push.allow();
    await userEvent.click(button("Check again"));
    await showsState("off");
  });

  it("stays off, and says so, when the permission question is closed unanswered", async () => {
    fakePush({ answers: "default" });
    const { button } = await open();
    await userEvent.click(button("Turn on"));
    await expect.element(said()).toHaveRole("alert");
    await showsState("off");
    await expect.element(button("Turn on")).toBeEnabled();
  });

  it("says it isn't set up without keys, with no switch", async () => {
    fakePush();
    const { button } = await open({ publicKey: null });
    await showsState("notSetUp");
    expect(button("Turn on").query()).toBeNull();
  });

  it.each(["production", "demo"])(
    "in Safari on an iPhone says to add it to the home screen, with no switch (%s)",
    async (appEnv) => {
      vi.stubEnv("APP_ENV", appEnv);
      markInstalled();
      fakePush();
      onIphone("Version/18.0 Mobile/15E148 Safari/604.1");
      const { button } = await open();
      await showsState("install");
      await expect.element(page.getByCss("[data-install-steps]")).toBeVisible();
      expect(page.getByCss("[data-open-safari]").query()).toBeNull();
      expect(button("Turn on").query()).toBeNull();
    },
  );

  it("in Chrome on an iPhone says to open it in Safari, then the steps", async () => {
    withoutPush();
    onIphone("CriOS/140.0.0.0 Mobile/15E148 Safari/604.1");
    const { button } = await open();
    await showsState("openSafari");
    await expect.element(page.getByCss("[data-open-safari]")).toBeVisible();
    await expect.element(page.getByCss("[data-install-steps]")).toBeVisible();
    expect(button("Turn on").query()).toBeNull();
  });

  it("in a desktop browser with no push says it can't, with no steps", async () => {
    withoutPush();
    await open();
    await showsState("unsupported");
    expect(page.getByCss("[data-install-steps]").query()).toBeNull();
  });
});
