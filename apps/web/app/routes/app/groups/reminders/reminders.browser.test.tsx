import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { CalendarChange, CalendarSettings } from "~/lib/calendars/calendarSettings";

import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings, withChange } from "~/lib/calendars/calendarSettings";
import * as timeline from "../timeline/route";
import * as reminders from "./route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";

// The easy roles' own Reminders page, in the real /app frame on the test
// device: reached from the account menu, only the Reminders card, saved for
// the group, and closed to every other role. The card's own behaviour is
// settings/calendarReminders.browser.test.tsx; the route rule itself is
// lib/assistant/easyModeLock.test.ts.

const GROUP = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${GROUP}/timeline`, module: timeline },
  { path: `${GROUP}/reminders`, module: reminders },
  // A stand-in: the page every other role has.
  { path: `${GROUP}/settings/calendar`, module: { default: () => <h1>Settings page</h1> } },
];
const base = `/app/groups/${TEST_GROUP.id}`;
const TIMELINE = `${base}/timeline`;
const REMINDERS = `${base}/reminders`;

/** A stand-in for `calendars.settings.*`, everything off. */
const calendarServer = (role: GroupRole) => {
  const calls = apiCalls();
  let settings: CalendarSettings = {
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
  };
  const api = calls.record({
    "calendars.settings.get": () => settings,
    "calendars.settings.update": (input) => {
      const { groupId: _groupId, ...change } = input as CalendarChange & { groupId: string };
      settings = withChange(settings, change);
      return settings;
    },
  });
  return { api, updates: () => calls.of("calendars.settings.update") };
};

const open = (role: GroupRole, url: string, api?: ReturnType<typeof calendarServer>["api"]) =>
  renderWithDevice({ route: ROUTES, url, role, frame: true, api });

const isEasy = () => !!document.querySelector("[data-easy-timeline]");
const heading = () => page.getByRole("heading", { name: "Reminders", level: 1 });
const sections = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section]")].map((s) => s.dataset.section);

beforeEach(() => forgetCalendarSettings());

describe("the easy roles' Reminders page", () => {
  test("an Easy viewer opens it from the account menu, turns a dose reminder on and off for the group, and goes back to the timeline", async () => {
    const server = calendarServer("easy_viewer");
    const device = await open("easy_viewer", TIMELINE, server.api);
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
    await userEvent.click(page.getByRole("menuitem", { name: "Reminders" }));
    await expect.poll(device.location).toBe(REMINDERS);
    await expect.element(heading()).toBeVisible();
    // Said once: the card under the page's title has no heading of its own.
    expect(page.getByRole("heading", { name: "Reminders" }).elements()).toHaveLength(1);
    // No feed, Google Calendar or details.
    expect(sections()).toEqual(["reminders"]);

    const due = page.getByRole("switch", { name: "When doses are due" });
    await expect.element(due).not.toBeChecked();
    await userEvent.click(due);
    await expect.poll(server.updates).toEqual([{ groupId: TEST_GROUP.id, doseDueOn: true }]);
    await expect.element(due).toBeChecked();
    await userEvent.click(due);
    await expect.poll(() => server.updates().at(-1)).toEqual({ groupId: TEST_GROUP.id, doseDueOn: false });
    await expect.element(due).not.toBeChecked();

    await userEvent.click(page.getByRole("link", { name: "Timeline", exact: true }));
    await expect.poll(device.location).toBe(TIMELINE);
    await waitUntil(isEasy, "the easy view again");
  });

  test("offline with nothing on the device, only the card says it needs a connection; back online it loads", async () => {
    const server = calendarServer("easy_helper");
    const get = server.api["calendars.settings.get"]!;
    server.api["calendars.settings.get"] = () => {
      throw new TypeError("Failed to fetch");
    };
    await open("easy_helper", REMINDERS, server.api);
    await expect.element(heading()).toBeVisible();
    await found(() => document.querySelector("main [data-reminders-unknown]"));
    expect(document.querySelector("main [data-needs-connection]")).toBeNull();

    server.api["calendars.settings.get"] = get;
    window.dispatchEvent(new Event("online"));
    await expect.element(page.getByRole("switch", { name: "When doses are due" })).toBeVisible();
  });

  test("an easy role typing the settings page's address comes here", async () => {
    const device = await open("easy_helper", `${base}/settings/calendar`);
    await expect.poll(device.location).toBe(REMINDERS);
    await expect.element(heading()).toBeVisible();
  });

  test("a caretaker at its address goes to the settings page", async () => {
    const device = await open("caretaker", REMINDERS);
    await expect.poll(device.location).toBe(`${base}/settings/calendar`);
    await expect.element(page.getByRole("heading", { name: "Settings page" })).toBeVisible();
  });
});
