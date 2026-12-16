import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import * as calendar from "./calendar/route";
import * as settingsLayout from "./layout/route";
import { DEFAULT_INVITE_OPTIONS } from "./members/linkRules";
import * as members from "./members/route";

// The demo build's server refuses invites, invite links, the calendar feed,
// Google Calendar and connectors, so its group settings offer none of them:
// no invite controls on Members, no feed or Google card on Calendar, and no
// AI assistants page in the list. Every other build keeps them all.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: `${BASE}/members`, module: members },
      { path: `${BASE}/calendar`, module: calendar },
    ],
  },
];
const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;

const API: Record<string, (input: unknown) => unknown> = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "invite.options": () => DEFAULT_INVITE_OPTIONS,
  "joinRequest.list": () => [],
  "joinRequest.mine": () => [],
  "me.contact": () => null,
  "calendars.settings.get": () => ({
    groupId: TEST_GROUP.id,
    role: "owner",
    remindersOn: false,
    reminderLeads: ["eveningBefore", 60],
    detailsConsent: false,
    detailsConsentAt: null,
    detailsConsentVersion: null,
    detailsConsentStale: false,
    groupAllowsDetails: true,
    shareLevel: "generic",
    feed: { active: false, rotatedAt: null },
  }),
  "calendars.google.status": () => ({ connected: false, configured: true }),
};

const open = (page: "members" | "calendar") =>
  renderWithDevice({ route: ROUTES, url: `${SETTINGS}/${page}`, role: "owner", width: 1280, api: API });

const has = (selector: string) => document.querySelector(`main ${selector}`) !== null;
const listed = () =>
  [...document.querySelectorAll<HTMLElement>("nav[data-settings-nav] [data-settings-item]")].map(
    (a) => a.dataset.settingsItem,
  );

afterEach(() => {
  vi.unstubAllEnvs();
  forgetCalendarSettings();
});

describe.each([
  { build: "the demo", appEnv: "demo", shown: false },
  { build: "production", appEnv: "production", shown: true },
])("on $build", ({ appEnv, shown }) => {
  test(`members settings ${shown ? "offers" : "offers no"} invites or invite links`, async () => {
    vi.stubEnv("APP_ENV", appEnv);
    await open("members");
    await found(() => document.querySelector("main [data-member]"));
    if (shown) await found(() => document.querySelector("main [data-invite-controls]"));
    expect(has("[data-invite-controls]")).toBe(shown);
    expect(has("[data-link-controls]")).toBe(shown);
    expect(has("[data-invite-links]")).toBe(shown);
    expect(has("[data-pending-invites]")).toBe(shown);
  });

  test(`calendar settings ${shown ? "has" : "has no"} feed or Google Calendar card, and the list ${shown ? "has" : "has no"} AI assistants page`, async () => {
    vi.stubEnv("APP_ENV", appEnv);
    await open("calendar");
    await found(() => document.querySelector('main [data-section="details-outside"]'));
    if (shown) await found(() => document.querySelector('main [data-section="google-calendar"]'));
    expect(has('[data-section="reminders"]')).toBe(true);
    expect(has('[data-section="calendar-feed"]')).toBe(shown);
    expect(has('[data-section="google-calendar"]')).toBe(shown);
    expect(listed()).toContain("calendar");
    expect(listed().includes("assistants")).toBe(shown);
  });
});
