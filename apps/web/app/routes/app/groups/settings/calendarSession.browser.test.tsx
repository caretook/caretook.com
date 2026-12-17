import type { CalendarSettings } from "~/lib/calendars/calendarSettings";
import type { DeviceRoute } from "../../../../../test/device";

import { common, connections } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import { OTHER_USER, sessionOf, switchableUser, switchSession } from "../../settings/account/sessionWorld";
import { forgetShownNudges } from "../layout/useSetupNudges";
import { CARDIOLOGY, menuItem, NOW, openPlanner, rowActions } from "../planner/plannerWorld";
import * as calendar from "./calendar/route";
import * as settingsLayout from "./layout/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";

// The calendar feed, Google Calendar, "Remind me" and the connect nudge's read
// when the cookie is someone else's and this tab still shows the first person
// (they signed in from another tab): nothing is made, stopped, saved or read
// as them, nothing claims it was, and what was chosen stays.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/calendar`, module: calendar }] },
];
const CALENDAR = `/app/groups/${TEST_GROUP.id}/settings/calendar`;
const FEED_URL = "https://app.caretook.test/api/calendar/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.ics";
const MADE = "2026-11-18T18:00:00.000Z";

const settings = (feedOn: boolean): CalendarSettings => ({
  groupId: TEST_GROUP.id,
  role: "owner",
  remindersOn: true,
  reminderLeads: ["eveningBefore", 60],
  detailsConsent: false,
  detailsConsentAt: null,
  detailsConsentVersion: null,
  detailsConsentStale: false,
  groupAllowsDetails: true,
  shareLevel: "generic",
  feed: { active: feedOn, rotatedAt: feedOn ? MADE : null },
});
const CONNECTED = {
  connected: true,
  configured: true,
  calendarName: "Caretook: Grandma June",
  lastPushedAt: MADE,
  lastPulledAt: null,
  error: null,
};

type Api = Record<string, (input: unknown) => unknown>;
const answers = (feedOn = false): Api => ({
  "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
  "calendars.settings.get": () => settings(feedOn),
  "calendars.feed.create": () => ({ url: FEED_URL }),
  "calendars.feed.rotate": () => ({ url: FEED_URL }),
  "calendars.feed.revoke": () => ({ revoked: true }),
  "calendars.google.status": () => CONNECTED,
  "calendars.google.disconnect": () => ({ groupId: TEST_GROUP.id, connected: false }),
});

const card = (id: string) => getByCss(`main [data-section="${id}"]`);
const feedCard = () => card("calendar-feed");
const googleCard = () => card("google-calendar");
const press = (name: string) => userEvent.click(page.getByRole("button", { name, exact: true }).first());
const confirm = (name: string) =>
  userEvent.click(getByCss("dialog[open]").getByRole("button", { name, exact: true }));

/** Each change: the call it makes, what sends it, and what its card shows still. One runs `every` way `failedSaveFor` answers. */
const CHANGES = [
  {
    what: "making a feed",
    every: true,
    call: "calendars.feed.create",
    feedOn: false,
    send: () => press("Create calendar feed"),
    says: feedCard,
    stays: "[data-feed-create]",
  },
  {
    what: "replacing the feed's link",
    call: "calendars.feed.rotate",
    feedOn: true,
    send: async () => {
      await press("Regenerate");
      await confirm("Regenerate");
    },
    says: feedCard,
    stays: "[data-feed-active]",
  },
  {
    what: "stopping the feed",
    call: "calendars.feed.revoke",
    feedOn: true,
    send: () => press("Revoke"),
    says: feedCard,
    stays: "[data-feed-active]",
  },
  {
    what: "disconnecting Google",
    call: "calendars.google.disconnect",
    feedOn: false,
    send: async () => {
      await press("Disconnect");
      await confirm("Disconnect");
    },
    says: googleCard,
    stays: "[data-google-connected]",
  },
];

const open = async (feedOn = false, api: Api = {}) => {
  const calls = apiCalls();
  const { user, learn } = switchableUser();
  const device = await renderWithDevice({
    route: ROUTES,
    url: CALENDAR,
    api: calls.record({ ...answers(feedOn), ...api }),
    user,
    frame: true,
    width: 1024,
  });
  await expect.element(getByCss("[data-google-connected]")).toBeVisible();
  return { device, calls, learn, shown: userMenu() };
};

/** The person the frame shows: its loader's, so a load again shows who it found. */
const userMenu = () => document.querySelector('[data-region="user"]')?.innerHTML ?? "";

beforeEach(() => forgetCalendarSettings());

describe.each(CHANGES)("$what, the session someone else's", ({ call, every, feedOn, send, says, stays }) => {
  const expectRefused = async ({ device, calls, shown }: Awaited<ReturnType<typeof open>>) => {
    await expect.element(says().getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
    await device.settle();
    expect(calls.of(call)).toEqual([]);
    expect(device.location()).toBe(CALENDAR);
    await expect.element(says().getByCss(stays)).toBeVisible();
    expect(document.body.innerHTML).not.toContain(FEED_URL);
    // Nothing loaded again, so nothing of theirs is shown.
    expect(userMenu()).toBe(shown);
  };

  // This tab may have learned of them (a background check) or not.
  test.each(every ? [false, true] : [false])(
    "is never made as them (this tab has learned of them: %s)",
    async (learned) => {
      const opened = await open(feedOn);
      const { refused } = switchSession();
      if (learned) opened.learn();
      await send();
      await expectRefused(opened);
      expect(refused).toContain(call);
    },
  );

  if (!every) return;

  test("with no answer about whose it is, nothing loads again either", async () => {
    const opened = await open(feedOn);
    switchSession({ answered: 0 });
    opened.learn();
    await send();
    await expectRefused(opened);
  });

  test.each([
    ["nobody's", () => null],
    ["theirs still", () => sessionOf(TEST_USER)],
  ])("refused with the session %s, the page loads again as after any refusal", async (_, session) => {
    const { learn, shown } = await open(feedOn, {
      [call]: () => refusal("permissions:unauthenticated"),
      "/api/auth/get-session": session,
    });
    learn();
    await send();
    await expect.poll(userMenu).not.toBe(shown);
  });
});

test("once a load finds them, the feed link made for the first person is gone", async () => {
  let on = false;
  const { learn } = await open(false, {
    "calendars.settings.get": () => settings(on),
    "calendars.feed.create": () => ((on = true), { url: FEED_URL }),
  });
  await press("Create calendar feed");
  await expect.element(getByCss("[data-feed-link]")).toBeVisible();
  learn();
  await userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/calendar']"));
  await expect.element(getByCss("[data-feed-active]")).toBeVisible();
  expect(document.body.innerHTML).not.toContain(FEED_URL);
});

test("once a load finds them, the first person's Google calendar is gone while theirs is read", async () => {
  let theirs = false;
  const { calls, learn } = await open(false, {
    "calendars.google.status": () => (theirs ? new Promise(() => undefined) : CONNECTED),
  });
  theirs = true;
  learn();
  await userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/calendar']"));
  await expect.poll(() => calls.of("calendars.google.status")).toHaveLength(2);
  await expect.element(getByCss("[data-google-connected]")).not.toBeInTheDocument();
});

describe("Google's status, the session someone else's", () => {
  const openBetween = async (session: "another" | "theirs") => {
    const calls = apiCalls();
    let world: ReturnType<typeof switchSession> | null = null;
    const device = await renderWithDevice({
      route: ROUTES,
      url: CALENDAR,
      frame: true,
      api: calls.record({
        ...answers(),
        // They sign in after the page's own read.
        "calendars.settings.get": () => {
          // The app's own check, answered, would reload the page.
          if (session === "another") world ??= switchSession({ answered: 0 });
          return settings(false);
        },
      }),
    });
    return { calls, device, world: () => world };
  };

  test("is never read as them: the card says it couldn't load, and whose it is is asked once", async () => {
    const { calls, device, world } = await openBetween("another");
    await expect.element(googleCard().getByText(connections.text.calendar.google.loadFailed)).toBeVisible();
    await expect.poll(() => world()?.asked()).toBe(1);
    await device.settle();
    expect(calls.of("calendars.google.status")).toEqual([]);
    expect(world()?.refused).toContain("calendars.google.status");
    expect(world()?.asked()).toBe(1);
    expect(document.querySelector("[data-google-connected]")).toBeNull();
  });

  test("the same person's is read as before", async () => {
    await openBetween("theirs");
    await expect.element(getByCss("[data-google-connected]")).toBeVisible();
  });
});

describe("Remind me, the session someone else's", () => {
  const radio = (name: string) => page.getByRole("radio", { name });
  beforeEach(() => fixClock(NOW));
  afterEach(() => vi.useRealTimers());

  const openWorld = async () => {
    const calls = apiCalls();
    await openPlanner({
      api: calls.record({
        "calendars.settings.get": () => settings(false),
        "calendars.overrides.get": () => ({ mode: "mute" }),
        "calendars.overrides.set": () => ({ mode: "mute" }),
      }),
    });
    const sheet = async () => {
      await userEvent.click(rowActions(CARDIOLOGY.id));
      await userEvent.click(menuItem("Remind me"));
    };
    return { calls, sheet };
  };

  test("their choice is never read: the sheet says what it does when it can't load", async () => {
    const { calls, sheet } = await openWorld();
    const { refused } = switchSession();
    await sheet();
    await expect.element(getByCss("[data-remind-offline]")).toBeVisible();
    expect(calls.of("calendars.settings.get")).toEqual([]);
    expect(calls.of("calendars.overrides.get")).toEqual([]);
    expect(refused).toEqual(expect.arrayContaining(["calendars.settings.get", "calendars.overrides.get"]));
  });

  test("a choice is never saved as theirs: the sheet stays, as chosen, and says why", async () => {
    const { calls, sheet } = await openWorld();
    await sheet();
    await expect.element(radio("No reminders for this one")).toBeChecked();
    await userEvent.click(radio("Use my settings"));
    const { refused } = switchSession();
    await press("Save");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(calls.of("calendars.overrides.set")).toEqual([]);
    expect(refused).toContain("calendars.overrides.set");
    await expect.element(radio("Use my settings")).toBeChecked();
  });
});

describe("the connect nudge, the session someone else's", () => {
  const LIST = "connector.listMine";
  const key = `caretook:settings:${TEST_USER.id}`;

  test("isn't shown for their having no assistant", async () => {
    localStorage.clear();
    sessionStorage.clear();
    forgetShownNudges();
    const setup = { opened: true, retired: ["help", "entry", "invite", "contact"] };
    localStorage.setItem(key, JSON.stringify({ groupSetup: { [TEST_GROUP.id]: setup } }));
    localStorage.setItem(`${key}:known`, "true");
    const calls = apiCalls();
    let grants = [{ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d01", groupId: TEST_GROUP.id }];
    const device = await renderWithDevice({
      route: { path: "/app/groups/:groupId/timeline", module: { default: () => <p>Timeline</p> } },
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      noSetupRecord: true,
      fixtures: [fx.user({ id: OTHER_USER.id, name: OTHER_USER.name })],
      api: calls.record({ [LIST]: () => grants }),
    });
    await expect.poll(() => calls.of(LIST)).toHaveLength(1);
    grants = [];
    const { refused } = switchSession();
    window.dispatchEvent(new Event("focus"));
    await expect.poll(() => refused).toContain(LIST);
    await device.settle();
    expect(calls.of(LIST)).toHaveLength(1);
    expect(document.querySelector("[data-setup-nudge]")).toBeNull();
  });
});
