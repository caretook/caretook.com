import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import { keepPushToken } from "~/lib/native/push";
import { markPush, pushMarked } from "~/lib/native/pushMark";
import * as calendar from "./calendar/route";
import * as settingsLayout from "./layout/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../test/fixtures";

// The Reminders card's push switch in the app on a phone (the browser's is in
// calendarReminders.browser.test.tsx): the phone's permission and token come
// from the push plugin, a stand-in here, and the server's answers are the
// test's. Every token is made up.

const phone = vi.hoisted(() => ({
  receive: "granted",
  token: "fictional:token-1",
  listeners: new Map<string, Set<(event: unknown) => void>>(),
}));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: {
    get: () => Promise.reject(new Error("Item with given key does not exist")),
    keys: () => Promise.resolve({ value: [] }),
  },
}));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));
vi.mock("@capacitor/push-notifications", () => {
  const PushNotifications = {
    checkPermissions: () => Promise.resolve({ receive: phone.receive }),
    requestPermissions: () => Promise.resolve({ receive: (phone.receive = "granted") }),
    addListener: (event: string, fn: (event: unknown) => void) => {
      const fns = phone.listeners.get(event) ?? new Set();
      phone.listeners.set(event, fns.add(fn));
      return Promise.resolve({ remove: () => Promise.resolve(void fns.delete(fn)) });
    },
    register: () => {
      setTimeout(() => newToken(phone.token), 0);
      return Promise.resolve();
    },
    unregister: () => Promise.resolve(),
  };
  // As Capacitor's proxy does, it answers any property, `then` too: a promise resolved to it hangs.
  return {
    PushNotifications: new Proxy(PushNotifications, {
      get: (target, name: string) =>
        name in target ? target[name as keyof typeof target] : () => new Promise(() => undefined),
    }),
  };
});

/** Google gives the phone `token`. */
function newToken(token: string) {
  phone.token = token;
  for (const fn of phone.listeners.get("registration") ?? []) fn({ value: token });
}

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/calendar`, module: calendar }] },
];

const SETTINGS = {
  groupId: TEST_GROUP.id,
  role: "caretaker",
  remindersOn: true,
  reminderLeads: [60],
  doseDueOn: false,
  doseUnmarkedOn: false,
  detailsConsent: false,
  detailsConsentAt: null,
  detailsConsentVersion: null,
  detailsConsentStale: false,
  groupAllowsDetails: true,
  shareLevel: "generic",
  feed: { active: false, rotatedAt: null },
};

/** The server, with reminders on for the tokens in `on`. */
const pushServer = (on: string[] = [], reach = { apns: true, fcm: true }) => {
  const tokens = new Set(on);
  const calls = apiCalls();
  const tokenOf = (input: unknown) => (input as { token: string }).token;
  const answers = { turnOff: () => undefined as unknown };
  const api = calls.record({
    "calendars.settings.get": () => SETTINGS,
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: null }),
    "push.device.setup": () => ({ publicKey: null, ...reach }),
    "push.device.status": (input) => ({ on: tokens.has(tokenOf(input)) }),
    "push.device.turnOn": (input) => (tokens.add(tokenOf(input)), { on: true }),
    "push.device.turnOff": (input) => {
      answers.turnOff();
      tokens.delete(tokenOf(input));
      return { on: false };
    },
  });
  return { tokens, calls, api, answers };
};

const open = (api: ReturnType<typeof pushServer>["api"]) =>
  renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${TEST_GROUP.id}/settings/calendar`,
    role: "caretaker",
    fixtures: [fx.group()],
    api,
  });

const pushSwitch = () => page.getByRole("switch", { name: "Also notify me on this device" });

/** The app's token keeper, its save held until `answer`. */
const heldSave = (tokens: Set<string>) => {
  let answer = () => undefined as void;
  const saves: string[] = [];
  const stop = keepPushToken(
    (device) =>
      new Promise<void>((resolve) => {
        const { token } = device as { token: string };
        saves.push(token);
        answer = () => {
          tokens.add(token);
          resolve();
        };
      }),
    () => () => undefined,
  );
  return { stop, saves, answer: () => answer() };
};

let stops: (() => void)[] = [];

beforeEach(() => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  forgetCalendarSettings();
  Object.assign(phone, { receive: "granted", token: "fictional:token-1" });
  phone.listeners.clear();
});
afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  markPush(false, "u");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the push switch on a phone", () => {
  test("turns on after asking the phone, with its token, and off again", async () => {
    phone.receive = "prompt";
    const { api, calls, tokens } = pushServer();
    await open(api);
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(phone.receive).toBe("prompt");
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).toBeChecked();
    expect(calls.of("push.device.turnOn")).toEqual([{ kind: "fcm", token: "fictional:token-1" }]);
    expect(pushMarked()).toBe(true);
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(tokens.size).toBe(0);
    expect(pushMarked()).toBe(false);
  });

  test("is held back where the phone refuses notifications", async () => {
    phone.receive = "denied";
    await open(pushServer().api);
    await expect.element(pushSwitch()).toBeDisabled();
  });

  test("isn't there when the server can't reach this kind of phone", async () => {
    const { api, calls } = pushServer(["fictional:token-1"], { apns: true, fcm: false });
    await open(api);
    await expect.element(page.getByRole("switch", { name: "Email me reminders" })).toBeChecked();
    await expect.poll(() => calls.of("push.device.setup")).toHaveLength(1);
    await expect.element(pushSwitch()).not.toBeInTheDocument();
    expect(calls.of("push.device.status")).toEqual([]);
  });

  test("asks whether it's on only once a token's save under way is done", async () => {
    const { api, calls, tokens } = pushServer();
    markPush(true, "u");
    const keeper = heldSave(tokens);
    stops.push(keeper.stop);
    await expect.poll(() => keeper.saves).toEqual(["fictional:token-1"]);
    await open(api);
    await expect.poll(() => calls.of("push.device.setup")).toHaveLength(1);
    await expect.element(page.getByRole("switch", { name: "Email me reminders" })).toBeChecked();
    expect(calls.of("push.device.status")).toEqual([]);
    keeper.answer();
    // Asked before the save, the server would have said off.
    await expect.element(pushSwitch()).toBeChecked();
  });

  test("turning off waits for a save under way, and turns its newer token off too", async () => {
    const { api, tokens } = pushServer(["fictional:token-1"]);
    await open(api);
    await expect.element(pushSwitch()).toBeChecked();
    const keeper = heldSave(tokens);
    stops.push(keeper.stop);
    // The keeper starts with the token the phone has; Google then changes it.
    await expect.poll(() => keeper.saves).toEqual(["fictional:token-1"]);
    keeper.answer();
    newToken("fictional:token-2");
    await expect.poll(() => keeper.saves).toEqual(["fictional:token-1", "fictional:token-2"]);
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).toBeDisabled();
    expect([...tokens]).toEqual(["fictional:token-1"]);
    keeper.answer();
    await expect.element(pushSwitch()).not.toBeChecked();
    expect([...tokens]).toEqual([]);
  });

  test("a turn-off the server refuses leaves it on, and says so", async () => {
    const { api, answers } = pushServer(["fictional:token-1"]);
    answers.turnOff = () => {
      throw new Error("server down");
    };
    await open(api);
    await expect.element(pushSwitch()).toBeChecked();
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).toHaveAccessibleDescription(/Couldn't change this/);
    await expect.element(pushSwitch()).toBeChecked();
    expect(pushMarked()).toBe(true);
  });
});
