import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { CalendarChange, CalendarSettings } from "~/lib/calendars/calendarSettings";

import { DETAILS_CONSENT_VERSION } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings, withChange } from "~/lib/calendars/calendarSettings";
import { connections } from "@caretook/data/i18n";
import { clockText } from "@caretook/data/domain";
import { leadsCapNote } from "~/lib/calendars/reminderChoices";
import { activeWords } from "~/lib/i18n/useWords";
import { dropPushMark, endPushMark, markPush, pushMarked, readPushMark } from "~/lib/native/pushMark";
import * as calendar from "./calendar/route";
import * as settingsLayout from "./layout/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The Reminders card on Calendar & reminders: turning reminder emails on, picking up to three lead times, the
// note on todos, a viewer's own, and offline with nothing on the device. The
// server is the test's stand-in for `calendars.settings.*`; what it decides
// (and what the sweep sends) is in the integration tests.

const { explained: REMINDERS_EXPLAINED, todosNote: TODOS_NOTE } = connections.text.calendar.reminders;

// The two timed leads read by the browser's locale (a narrow no-break space before AM or PM, made plain here).
const hour = (time: string) => clockText(time, activeWords()).replace(/\u202f/g, " ");
const EVENING = `The evening before, at ${hour("18:00")}`;
const MORNING = `The morning of, at ${hour("07:00")}`;

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/calendar`, module: calendar }] },
];
const CALENDAR = `/app/groups/${TEST_GROUP.id}/settings/calendar`;

const defaults = (role: GroupRole, v: Partial<CalendarSettings> = {}): CalendarSettings => ({
  groupId: TEST_GROUP.id,
  role,
  remindersOn: false,
  reminderLeads: ["eveningBefore", 60],
  doseDueOn: false,
  doseUnmarkedOn: false,
  detailsConsent: false,
  detailsConsentAt: null,
  detailsConsentVersion: null,
  detailsConsentStale: false,
  groupAllowsDetails: true,
  shareLevel: "generic",
  feed: { active: false, rotatedAt: null },
  ...v,
});

const calendarServer = (role: GroupRole, v: Partial<CalendarSettings> = {}) => {
  const calls = apiCalls();
  const server: {
    settings: CalendarSettings;
    calls: typeof calls;
    api: Record<string, (input: unknown) => unknown>;
  } = {
    settings: defaults(role, v),
    calls,
    api: calls.record({
      "calendars.settings.get": () => server.settings,
      "calendars.settings.update": (input) => {
        const { groupId: _groupId, ...change } = input as CalendarChange & { groupId: string };
        server.settings = withChange(server.settings, change);
        return server.settings;
      },
      "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    }),
  };
  return server;
};

const open = ({
  role = "caretaker",
  api,
}: {
  role?: GroupRole;
  api?: Record<string, (input: unknown) => unknown>;
}) => renderWithDevice({ route: ROUTES, url: CALENDAR, role, fixtures: [fx.group()], api });

const card = () => document.querySelector<HTMLElement>('main [data-section="reminders"]');
const onSwitch = () => page.getByRole("switch", { name: "Email me reminders" });
const lead = (name: string) => page.getByRole("checkbox", { name, exact: true });
const updates = (server: ReturnType<typeof calendarServer>) => server.calls.of("calendars.settings.update");

beforeEach(() => forgetCalendarSettings());

describe("the Reminders card", () => {
  test("a caretaker turns reminders on, with the evening before and 1 h before picked, then picks up to three lead times, holding the others back at three", async () => {
    const server = calendarServer("caretaker");
    await open({ api: server.api });
    await expect.element(onSwitch()).not.toBeChecked();
    await expect.poll(() => card()?.querySelector("[data-reminder-leads]")).toBeNull();
    await expect.element(page.getByCss("main [data-reminders-todos]")).toHaveTextContent(TODOS_NOTE);
    await expect.element(page.getByText(REMINDERS_EXPLAINED)).toBeVisible();
    // A member who never agreed to the details wording sees no line about it.
    expect(document.querySelector("main [data-details-stale]")).toBeNull();

    await userEvent.click(onSwitch());
    await expect.poll(() => updates(server)).toEqual([{ groupId: TEST_GROUP.id, remindersOn: true }]);
    await expect.element(onSwitch()).toBeChecked();
    await expect.element(lead(EVENING)).toBeChecked();
    await expect.element(lead("1 h before")).toBeChecked();
    for (const name of [MORNING, "2 h before", "30 min before"]) {
      await expect.element(lead(name)).not.toBeChecked();
    }
    await expect.element(page.getByText("Saved.")).toBeVisible();

    await userEvent.click(lead("30 min before"));
    await expect
      .poll(() => updates(server).at(-1))
      .toEqual({ groupId: TEST_GROUP.id, reminderLeads: ["eveningBefore", 60, 30] });
    await expect.element(lead("30 min before")).toBeChecked();
    await expect.element(lead(MORNING)).toBeDisabled();
    await expect.element(lead("2 h before")).toBeDisabled();
    await expect.element(page.getByText(leadsCapNote())).toBeVisible();

    // Dropping one frees the others.
    await userEvent.click(lead(EVENING));
    await expect
      .poll(() => updates(server).at(-1))
      .toEqual({ groupId: TEST_GROUP.id, reminderLeads: [60, 30] });
    await expect.element(lead(MORNING)).toBeEnabled();
    await expect.element(lead("2 h before")).toBeEnabled();
  });

  test("a viewer sets their own reminders", async () => {
    const server = calendarServer("viewer", { remindersOn: true, reminderLeads: ["morningOf"] });
    await open({ role: "viewer", api: server.api });
    await expect.element(onSwitch()).toBeChecked();
    await expect.element(lead(MORNING)).toBeChecked();

    await userEvent.click(onSwitch());
    await expect.poll(() => updates(server)).toEqual([{ groupId: TEST_GROUP.id, remindersOn: false }]);
    await expect.element(onSwitch()).not.toBeChecked();
    await expect.poll(() => card()?.querySelector("[data-reminder-leads]")).toBeNull();
  });

  test("offline with nothing on the device, it needs a connection", async () => {
    await open({});
    await found(() => card()?.querySelector("[data-reminders-unknown]"));
    await expect.poll(() => card()?.querySelector("[data-reminders-on]")).toBeNull();
  });
});

// The push switch on the device in hand: here a browser, whose subscription
// and permission are stand-ins (the address is made up). Sending is the
// server's, in the integration tests.
describe("the Reminders card's push switch", () => {
  const pushSwitch = () => page.getByRole("switch", { name: "Also notify me on this device" });
  const ENDPOINT = "https://fcm.googleapis.com/fcm/send/fictional-device";
  const KEYS = { p256dh: "B".repeat(87), auth: "B".repeat(22) };

  /** The browser's permission, and a subscription it already holds. */
  const browser = (permission: NotificationPermission) => {
    vi.spyOn(Notification, "permission", "get").mockReturnValue(permission);
    vi.spyOn(navigator.serviceWorker, "getRegistration").mockResolvedValue({
      pushManager: {
        getSubscription: () => Promise.resolve({ toJSON: () => ({ endpoint: ENDPOINT, keys: KEYS }) }),
      },
    } as unknown as ServiceWorkerRegistration);
  };
  const pushServer = (on: boolean, v: Partial<CalendarSettings> = { remindersOn: true }) => {
    const server = calendarServer("caretaker", v);
    const device = { on };
    const api = {
      ...server.api,
      ...server.calls.record({
        "push.device.setup": () => ({ publicKey: "fictional-public-key" }),
        "push.device.status": () => ({ on: device.on }),
        "push.device.turnOn": () => ((device.on = true), { on: true }),
        "push.device.keep": () => ((device.on = true), { on: true }),
        "push.device.turnOff": () => ((device.on = false), { on: false }),
      }),
    };
    return { server, api };
  };
  afterEach(() => {
    dropPushMark();
    vi.restoreAllMocks();
  });

  test("is hidden where this device can't be notified", async () => {
    const server = calendarServer("caretaker", { remindersOn: true });
    await open({ api: server.api });
    await expect.element(onSwitch()).toBeChecked();
    expect(document.querySelector("main [data-reminders-push]")).toBeNull();
  });

  test("a browser that can't be notified says so once a dose ping is on, with no switch", async () => {
    const server = calendarServer("caretaker", { remindersOn: true });
    const calls = apiCalls();
    const api = {
      ...server.api,
      ...calls.record({ "push.device.setup": () => ({ publicKey: null }) }),
    };
    await open({ api });
    const note = page.getByCss("main [data-reminders-no-push]");
    const due = page.getByRole("switch", { name: "When doses are due" });
    await expect.element(due).not.toBeChecked();
    await expect.poll(() => calls.of("push.device.setup")).toHaveLength(1);
    await expect.element(note).not.toBeInTheDocument();
    await userEvent.click(due);
    await expect.element(note).toBeVisible();
    await expect.element(pushSwitch()).not.toBeInTheDocument();
  });

  test("shows for a dose switch alone, without the emails' lead times, and hides with every reminder off", async () => {
    browser("granted");
    const { server, api } = pushServer(false, {});
    await open({ api });
    const unmarked = page.getByRole("switch", { name: "When doses aren't marked an hour later" });
    await expect.element(unmarked).not.toBeChecked();
    await expect.poll(() => document.querySelector("main [data-reminders-push]")).toBeNull();

    await userEvent.click(unmarked);
    await expect.poll(() => updates(server)).toEqual([{ groupId: TEST_GROUP.id, doseUnmarkedOn: true }]);
    await expect.element(pushSwitch()).toBeVisible();
    await expect.element(onSwitch()).not.toBeChecked();
    expect(card()?.querySelector("[data-reminder-leads]")).toBeNull();

    await userEvent.click(unmarked);
    await expect.poll(() => document.querySelector("main [data-reminders-push]")).toBeNull();
  });

  test("turns reminders on for this browser with its subscription, and off again", async () => {
    browser("granted");
    const { server, api } = pushServer(false);
    await open({ api });
    await expect.element(pushSwitch()).not.toBeChecked();
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).toBeChecked();
    expect(server.calls.of("push.device.turnOn")).toEqual([{ kind: "web", endpoint: ENDPOINT, keys: KEYS }]);
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(server.calls.of("push.device.turnOff")).toEqual([{ kind: "web", endpoint: ENDPOINT }]);
  });

  test("is on again after a sign-in that lapsed, and marked for the next lapse until it's turned off", async () => {
    browser("granted");
    markPush(true, TEST_USER.id);
    endPushMark({ pauseFor: TEST_USER.id });
    const { server, api } = pushServer(false);
    await open({ api });
    await expect.element(pushSwitch()).toBeChecked();
    expect(server.calls.of("push.device.keep")).toEqual([{ kind: "web", endpoint: ENDPOINT, keys: KEYS }]);
    expect(pushMarked()).toBe(true);
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(readPushMark()).toBeNull();
  });

  test("keeps the pause for the next try when the save after a lapse fails", async () => {
    browser("granted");
    markPush(true, TEST_USER.id);
    endPushMark({ pauseFor: TEST_USER.id });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { api } = pushServer(false);
    api["push.device.keep"] = () => {
      throw new Error("server down");
    };
    await open({ api });
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(readPushMark()?.state).toBe("paused");
  });

  test("asks permission on the press, then turns reminders on for the new subscription", async () => {
    const state = { permission: "default" as NotificationPermission, subscribed: false };
    vi.spyOn(Notification, "permission", "get").mockImplementation(() => state.permission);
    const ask = vi.spyOn(Notification, "requestPermission").mockImplementation(() => {
      state.permission = "granted";
      return Promise.resolve("granted");
    });
    const subscription = { toJSON: () => ({ endpoint: ENDPOINT, keys: KEYS }) };
    const registration = {
      pushManager: {
        getSubscription: () => Promise.resolve(state.subscribed ? subscription : null),
        subscribe: () => {
          state.subscribed = true;
          return Promise.resolve(subscription);
        },
      },
    } as unknown as ServiceWorkerRegistration;
    vi.spyOn(navigator.serviceWorker, "getRegistration").mockResolvedValue(registration);
    vi.spyOn(navigator.serviceWorker, "ready", "get").mockReturnValue(Promise.resolve(registration));
    const { server, api } = pushServer(false);
    await open({ api });
    await expect.element(pushSwitch()).not.toBeChecked();
    expect(ask).not.toHaveBeenCalled();
    await userEvent.click(pushSwitch());
    await expect.element(pushSwitch()).toBeChecked();
    expect(ask).toHaveBeenCalledOnce();
    expect(server.calls.of("push.device.turnOn")).toEqual([{ kind: "web", endpoint: ENDPOINT, keys: KEYS }]);
  });

  test("says so, and can't be turned on, when the browser refused notifications", async () => {
    browser("denied");
    const { api } = pushServer(false);
    await open({ api });
    await expect.element(pushSwitch()).toBeDisabled();
    await expect
      .element(page.getByText("Notifications are off for Caretook in this device's settings."))
      .toBeVisible();
  });
});

describe("the Details card's consent wording", () => {
  const detailsSwitch = () => page.getByRole("switch", { name: "Include titles, places and providers" });
  const staleLine = () => document.querySelector("main [data-details-stale]");

  test("a member who agreed to an older wording sees it off, and agrees again", async () => {
    const server = calendarServer("caretaker", {
      detailsConsentAt: "2026-03-02T18:00:00.000Z",
      detailsConsentVersion: "2020-01-01",
      detailsConsentStale: true,
    });
    await open({ api: server.api });
    await expect.element(detailsSwitch()).not.toBeChecked();
    await expect
      .element(
        page.getByText(
          "The wording has changed since you agreed on 2 Mar 2026. Turn this on to agree again.",
        ),
      )
      .toBeVisible();

    await userEvent.click(detailsSwitch());
    await expect
      .poll(() => updates(server))
      .toEqual([
        { groupId: TEST_GROUP.id, detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION },
      ]);
    await expect.element(detailsSwitch()).toBeChecked();
    await expect.poll(staleLine).toBeNull();
  });
});
