import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { CalendarSettings } from "~/lib/calendars/calendarSettings";

import { connections, groupSettings, settings } from "@caretook/data/i18n";
import { DETAILS_CONSENT_TEXT, DETAILS_CONSENT_VERSION } from "@caretook/data/schema";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import { applyLanguage } from "~/lib/i18n/language";
import { deviceText } from "~/lib/i18n/text";
import { detailsExplained } from "./calendar/calendarPage";
import * as calendar from "./calendar/route";
import * as sharing from "./sharing/route";
import * as settingsLayout from "./layout/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// Calendar & reminders: each member's own
// page, viewers included, with its four cards in order; the details consent
// on and off; the owners keeping details private (on the device, live);
// offline, and a change made then sent once the connection is back. Then
// the owners' switch on group settings → Sharing. The server is the test's
// stand-ins for `calendars.*`; what it decides is in the integration tests.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: `${BASE}/calendar`, module: calendar },
      { path: `${BASE}/sharing`, module: sharing },
    ],
  },
];
const CALENDAR = `/app/groups/${TEST_GROUP.id}/settings/calendar`;
const SHARING = `/app/groups/${TEST_GROUP.id}/settings/sharing`;
const AGREED = "2026-11-18T18:00:00.000Z";
const AGREE = { detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION };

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

/** The server's side: the member's settings, whether it answers, and what it was asked. */
const calendarServer = (role: GroupRole, v: Partial<CalendarSettings> = {}) => {
  const calls = apiCalls();
  const server: {
    settings: CalendarSettings;
    online: boolean;
    /** The server has a newer wording than this device showed. */
    newerWording: boolean;
    calls: typeof calls;
    api: Record<string, (input: unknown) => unknown>;
  } = {
    settings: defaults(role, v),
    online: true,
    newerWording: false,
    calls,
    api: calls.record({
      "calendars.settings.get": () => {
        if (!server.online) throw new TypeError("Failed to fetch (offline)");
        return server.settings;
      },
      "calendars.settings.update": (input) => {
        if (!server.online) throw new TypeError("Failed to fetch (offline)");
        const { detailsConsent } = input as { detailsConsent?: boolean };
        if (detailsConsent && !server.settings.groupAllowsDetails)
          return refusal("calendarSettingService:detailsForbidden");
        if (detailsConsent && server.newerWording) return refusal("calendarSettingService:consentOutdated");
        if (detailsConsent !== undefined)
          server.settings = {
            ...server.settings,
            detailsConsent,
            detailsConsentAt: detailsConsent ? AGREED : null,
            detailsConsentVersion: detailsConsent ? "2026-11-20" : null,
            shareLevel: detailsConsent ? "details" : "generic",
          };
        return server.settings;
      },
      "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
      "calendars.group.setDetailsAllowed": (input) => {
        const { allowed } = input as { allowed: boolean };
        return { groupId: TEST_GROUP.id, detailsOutsideAllowed: allowed };
      },
    }),
  };
  return server;
};

const open = ({
  url = CALENDAR,
  role = "caretaker",
  api,
  allowed = true,
  width,
}: {
  url?: string;
  role?: GroupRole;
  api?: Record<string, (input: unknown) => unknown>;
  allowed?: boolean;
  width?: number;
}) =>
  renderWithDevice({
    route: ROUTES,
    url,
    role,
    width,
    fixtures: [fx.group({ detailsOutsideAllowed: allowed ? 1 : 0 })],
    api,
  });

// By its role and its name in the language on screen.
const consent = (language: "en" | "es" = "en") =>
  page.getByRole("switch", {
    name: deviceText.getFixedT(language, connections.ns)("calendar.details.toggle"),
  });
const cardHeadings = () =>
  [...document.querySelectorAll("main section.card h2")].map((h) => h.textContent.trim());
const section = (id: string) => document.querySelector(`main [data-section="${id}"]`);

/** The API's answer once the session is gone. */
const signedOut = () => refusal("permissions:unauthenticated");

beforeEach(() => forgetCalendarSettings());

describe("Calendar & reminders", () => {
  test("a writer sees what leaves by default, with the consent's wording on the switch, then turns details on and sees when they agreed", async () => {
    const server = calendarServer("caretaker");
    await open({ api: server.api });
    await expect.element(consent()).not.toBeChecked();
    expect((await found(() => section("details-outside"))).textContent).toContain(
      detailsExplained("Grandma June"),
    );
    const describedBy = consent().element().getAttribute("aria-describedby")!;
    expect((await found(() => document.getElementById(describedBy))).textContent).toContain(
      DETAILS_CONSENT_TEXT,
    );

    await userEvent.click(consent());
    await expect
      .poll(() => server.calls.of("calendars.settings.update"))
      .toEqual([{ groupId: TEST_GROUP.id, ...AGREE }]);
    await expect.element(consent()).toBeChecked();
    await expect.element(page.getByText("Saved.")).toBeVisible();
    await expect
      .poll(() => document.querySelector("main [data-details-agreed]")?.textContent)
      .toContain("18 Nov 2026");
  });

  test("is listed in group settings for a viewer with four cards in order, who turns their own details off", async () => {
    const server = calendarServer("viewer", {
      detailsConsent: true,
      detailsConsentAt: AGREED,
      shareLevel: "details",
    });
    await open({ role: "viewer", api: server.api, width: 1024 });
    await expect.element(page.getByRole("heading", { name: "Calendar & reminders", level: 1 })).toBeVisible();
    const links = [...document.querySelectorAll("nav[data-settings-nav] a")].map((a) => a.textContent.trim());
    // After Assistants; later subpages (Tags) follow it.
    expect(links[links.findIndex((l) => l.startsWith("Assistants")) + 1]).toMatch(/^Calendar & reminders/);
    await found(() => section("details-outside")?.querySelector("input"));
    expect(cardHeadings()).toEqual([
      "Reminders",
      "Calendar feed",
      "Google Calendar",
      "Details outside Caretook",
    ]);
    await expect.element(consent()).toBeChecked();
    await userEvent.click(consent());
    await expect
      .poll(() => server.calls.of("calendars.settings.update"))
      .toEqual([{ groupId: TEST_GROUP.id, detailsConsent: false }]);
    await expect.element(consent()).not.toBeChecked();
    expect(document.querySelector("[data-details-agreed]")).toBeNull();
  });

  test("the owners keeping details private disables the switch, and allowing them again enables it", async () => {
    const server = calendarServer("caretaker", {
      detailsConsent: true,
      detailsConsentAt: AGREED,
      groupAllowsDetails: false,
    });
    const device = await open({ api: server.api, allowed: false });
    await expect.element(consent()).toBeDisabled();
    await expect.element(consent()).not.toBeChecked();
    await expect.element(page.getByCss("main [data-details-forbidden]")).toBeVisible();

    // An owner allows details again: the device's copy says so, live.
    await device.sync([fx.group({ detailsOutsideAllowed: 1 })]);
    await device.settle();
    await expect.element(consent()).toBeEnabled();
    await expect.element(consent()).toBeChecked();
    expect(document.querySelector("[data-details-forbidden]")).toBeNull();
  });

  test("a refused change shows the server's reason and what's saved, with no reload; a newer wording offers a reload and records nothing (B-717)", async () => {
    const server = calendarServer("caretaker", { groupAllowsDetails: false });
    // The device hasn't heard yet that the owners forbade details.
    await open({ api: server.api, allowed: true });
    await userEvent.click(consent());
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(consent()).not.toBeChecked();
    expect(page.getByRole("button", { name: "Reload" }).query()).toBeNull();

    server.settings = { ...server.settings, groupAllowsDetails: true };
    server.newerWording = true;
    await userEvent.click(consent());
    await expect.element(page.getByRole("button", { name: "Reload" })).toBeVisible();
    await expect.element(consent()).not.toBeChecked();
    expect(server.settings.detailsConsent).toBe(false);
    expect(server.settings.detailsConsentAt).toBeNull();
  });

  test("offline with nothing on the device, the card says it needs a connection, not the page too; back online its switches load", async () => {
    const server = calendarServer("caretaker");
    server.online = false;
    await open({ api: server.api });
    await expect.element(page.getByCss("main [data-details-unknown]")).toBeVisible();
    expect(document.querySelector("main [data-needs-connection]")).toBeNull();
    expect(document.querySelector("[data-details-consent]")).toBeNull();

    server.online = true;
    window.dispatchEvent(new Event("online"));
    await expect.element(consent()).toBeEnabled();
    expect(section("reminders")?.querySelector('[role="switch"]')).not.toBeNull();
    expect(document.querySelector("main [data-details-unknown]")).toBeNull();
  });

  test.each(["en", "es"] as const)(
    "loaded offline, the note says when a change is sent, beside a save line in other words (%s)",
    async (language) => {
      localStorage.setItem(
        `caretook:calendar:${TEST_USER.id}:${TEST_GROUP.id}`,
        JSON.stringify(defaults("caretaker")),
      );
      expect(await applyLanguage(language)).toBe(true);
      await open({});
      const note = page.getByCss("main [data-needs-connection]");
      const words = deviceText.getFixedT(language, groupSettings.ns)("calendar.offline");
      await expect.element(note).toHaveTextContent(words);

      await userEvent.click(consent(language));
      const saved = deviceText.getFixedT(language, settings.ns)("saved.pendingPage");
      await expect.element(page.getByText(saved, { exact: true })).toBeVisible();
      await expect.element(note).toHaveTextContent(words);
      // No sentence of one is in the other.
      for (const sentence of saved.split(/(?<=\.) /)) expect(words).not.toContain(sentence);
    },
  );

  test("a change made offline is kept on the device and sent once the connection is back", async () => {
    const server = calendarServer("caretaker");
    await open({ api: server.api });
    await expect.element(consent()).not.toBeChecked();

    server.online = false;
    await userEvent.click(consent());
    await expect.element(page.getByText(settings.text.saved.pendingPage, { exact: true })).toBeVisible();
    await expect.element(consent()).toBeChecked();
    expect(server.settings.detailsConsent).toBe(false);

    server.online = true;
    window.dispatchEvent(new Event("online"));
    await expect.poll(() => server.settings.detailsConsent).toBe(true);
    await expect
      .poll(() => document.querySelector("main [data-details-agreed]")?.textContent)
      .toContain("18 Nov 2026");
    await expect.element(consent()).toBeChecked();
  });

  test("a change made with the session gone is kept on the device, with no error", async () => {
    const server = calendarServer("caretaker");
    server.api["calendars.settings.update"] = signedOut;
    await open({ api: server.api });
    await userEvent.click(consent());
    await expect.element(page.getByText(settings.text.saved.pendingPage)).toBeVisible();
    await expect.element(consent()).toBeChecked();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(localStorage.getItem(`caretook:calendar-pending:${TEST_USER.id}:${TEST_GROUP.id}`)).toBe(
      JSON.stringify(AGREE),
    );
  });

  test("loaded offline, it shows this device's copy, and sends a change made then when back online", async () => {
    const server = calendarServer("caretaker");
    // An earlier visit cached the settings.
    localStorage.setItem(
      `caretook:calendar:${TEST_USER.id}:${TEST_GROUP.id}`,
      JSON.stringify(defaults("caretaker")),
    );
    server.online = false;
    await open({ api: server.api });
    await expect.element(page.getByCss("main [data-needs-connection]")).toBeVisible();
    await expect.element(consent()).not.toBeChecked();

    await userEvent.click(consent());
    await expect.element(page.getByText(settings.text.saved.pendingPage)).toBeVisible();

    server.online = true;
    window.dispatchEvent(new Event("online"));
    await expect
      .poll(() => server.calls.of("calendars.settings.update").at(-1))
      .toEqual({ groupId: TEST_GROUP.id, ...AGREE });
    await expect.poll(() => document.querySelector("[data-needs-connection]")).toBeNull();
    await expect.element(consent()).toBeChecked();
  });

  const expectOffWithCurrentWording = async () => {
    await expect.poll(() => document.querySelector("[data-needs-connection]")).toBeNull();
    await expect.element(consent()).not.toBeChecked();
    await expect.element(consent()).toBeEnabled();
    const describedBy = consent().element().getAttribute("aria-describedby")!;
    expect((await found(() => document.getElementById(describedBy))).textContent).toContain(
      DETAILS_CONSENT_TEXT,
    );
    expect(document.querySelector("[data-details-agreed]")).toBeNull();
  };

  test("a consent queued for an older wording is dropped: off, with the current wording (B-659)", async () => {
    const server = calendarServer("caretaker");
    const key = `${TEST_USER.id}:${TEST_GROUP.id}`;
    localStorage.setItem(`caretook:calendar:${key}`, JSON.stringify(defaults("caretaker")));
    localStorage.setItem(
      `caretook:calendar-pending:${key}`,
      JSON.stringify({ detailsConsent: true, detailsConsentVersion: "2020-01-01" }),
    );
    await open({ api: server.api });
    await expectOffWithCurrentWording();
    expect(server.calls.of("calendars.settings.update")).toEqual([]);
    expect(server.settings.detailsConsent).toBe(false);

    // Agreeing again records it.
    await userEvent.click(consent());
    await expect
      .poll(() => server.calls.of("calendars.settings.update"))
      .toEqual([{ groupId: TEST_GROUP.id, ...AGREE }]);
    await expect.element(consent()).toBeChecked();
  });

  test("a replay the server refuses for a newer wording leaves the switch off (B-659)", async () => {
    const server = calendarServer("caretaker");
    const key = `${TEST_USER.id}:${TEST_GROUP.id}`;
    server.newerWording = true;
    localStorage.setItem(`caretook:calendar:${key}`, JSON.stringify(defaults("caretaker")));
    localStorage.setItem(`caretook:calendar-pending:${key}`, JSON.stringify(AGREE));
    await open({ api: server.api });
    await expect
      .poll(() => server.calls.of("calendars.settings.update"))
      .toEqual([{ groupId: TEST_GROUP.id, ...AGREE }]);
    await expectOffWithCurrentWording();
    expect(server.settings.detailsConsent).toBe(false);
    expect(localStorage.getItem(`caretook:calendar-pending:${key}`)).toBeNull();
  });
});

describe("group settings → Sharing: the owners' switch", () => {
  const allowedSwitch = () => page.getByRole("switch", { name: "Let members include details" });

  test("an owner keeps details private for everyone, and allows them again", async () => {
    const server = calendarServer("owner");
    const device = await open({ url: SHARING, role: "owner", api: server.api });
    await expect.element(allowedSwitch()).toBeChecked();
    await userEvent.click(allowedSwitch());
    await expect
      .poll(() => server.calls.of("calendars.group.setDetailsAllowed"))
      .toEqual([{ groupId: TEST_GROUP.id, allowed: false }]);
    await device.sync([fx.group({ detailsOutsideAllowed: 0 })]);
    await device.settle();
    await expect.element(allowedSwitch()).not.toBeChecked();

    await userEvent.click(allowedSwitch());
    await expect
      .poll(() => server.calls.of("calendars.group.setDetailsAllowed").at(-1))
      .toEqual({ groupId: TEST_GROUP.id, allowed: true });
  });

  test.each([true, false])(
    "says Google Calendar is coming soon only where the server has none set up (set up: %s)",
    async (configured) => {
      const { api, calls } = calendarServer("owner");
      const status = calls.record({ "calendars.google.status": () => ({ connected: false, configured }) });
      const device = await open({ url: SHARING, role: "owner", api: { ...api, ...status } });
      await expect.poll(() => calls.of("calendars.google.status")).toEqual([{ groupId: TEST_GROUP.id }]);
      await device.settle();
      const { explained, explainedGoogleSoon } = groupSettings.text.details.outside;
      await expect
        .poll(() => section("details-outside-allowed")?.querySelector("p")?.textContent)
        .toBe(configured ? explained : explainedGoogleSoon);
    },
  );

  test.each([true, false])(
    "in the phone apps names Google Calendar only where the server has it set up (set up: %s)",
    async (configured) => {
      onTestFinished(() => void vi.unstubAllEnvs());
      vi.stubEnv("BUILD_TARGET", "native");
      const { api, calls } = calendarServer("owner");
      const status = calls.record({ "calendars.google.status": () => ({ connected: false, configured }) });
      const device = await open({ url: SHARING, role: "owner", api: { ...api, ...status } });
      await expect.poll(() => calls.of("calendars.google.status")).toEqual([{ groupId: TEST_GROUP.id }]);
      await device.settle();
      const { explained, explainedNoGoogle } = groupSettings.text.details.outside;
      await expect
        .poll(() => section("details-outside-allowed")?.querySelector("p")?.textContent)
        .toBe(configured ? explained : explainedNoGoogle);
    },
  );

  test("offline, an owner sees where it stands", async () => {
    await open({ url: SHARING, role: "owner", allowed: false });
    await expect
      .poll(() => document.querySelector("main [data-details-allowed-status]")?.textContent)
      .toContain("private");
    expect(document.querySelector("[data-details-allowed]")).toBeNull();
  });

  test("an admin doesn't get it", async () => {
    const role = "admin";
    await open({ url: SHARING, role, api: calendarServer(role).api });
    await found(() => section("file-audience"));
    expect(section("details-outside-allowed")).toBeNull();
  });
});
