import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { GoogleStatus } from "~/lib/calendars/useGoogleStatus";

import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import { connections } from "@caretook/data/i18n";
import { detailsExplained } from "./calendar/calendarPage";
import { googleOutcome, syncedText } from "./calendar/googleCardView";
import * as calendar from "./calendar/route";
import * as settingsLayout from "./layout/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The Google Calendar card on Calendar & reminders: Connect (a link to the web-only Connect route),
// the connection's calendar and last sync, a refused token's Reconnect,
// Disconnect after a confirm, the callback's outcome, a viewer, coming soon
// where the server has no Google set up (the Details card says so too), and
// offline. The server is the test's stand-in for `calendars.*`; what it
// decides is in the integration tests. Its absence on the native target is
// `showsGoogleCard` (googleCardView.test.ts): the target is fixed at build.

const {
  disconnectMessage: DISCONNECT_MESSAGE,
  error: GOOGLE_ERROR_TEXT,
  explained: GOOGLE_EXPLAINED,
  offline: GOOGLE_OFFLINE,
  unavailable: GOOGLE_UNAVAILABLE,
} = connections.text.calendar.google;

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/calendar`, module: calendar }] },
];
const CALENDAR = `/app/groups/${TEST_GROUP.id}/settings/calendar`;

// The user the page was loaded for: the route refuses it under anyone else's session.
const CONNECT_HREF = `/api/google/connect?groupId=${TEST_GROUP.id}&forUser=${TEST_USER.id}`;

const PUSHED_AT = "2026-11-18T17:05:00.000Z";
const CONNECTED: GoogleStatus = {
  connected: true,
  configured: true,
  calendarName: "Caretook: Grandma June",
  lastPushedAt: PUSHED_AT,
  lastPulledAt: null,
  error: null,
};

const googleServer = (role: GroupRole, google: GoogleStatus) => {
  const calls = apiCalls();
  const server: {
    google: GoogleStatus;
    online: boolean;
    calls: typeof calls;
    api: Record<string, (input: unknown) => unknown>;
  } = {
    google,
    online: true,
    calls,
    api: calls.record({
      "calendars.settings.get": () => {
        if (!server.online) throw new TypeError("Failed to fetch (offline)");
        return {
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
      },
      "calendars.google.status": () => {
        if (!server.online) throw new TypeError("Failed to fetch (offline)");
        return server.google;
      },
      "calendars.google.disconnect": () => {
        server.google = { connected: false, configured: true };
        return { groupId: TEST_GROUP.id, connected: false };
      },
    }),
  };
  return server;
};

const open = ({
  url = CALENDAR,
  role = "caretaker",
  api,
}: {
  url?: string;
  role?: GroupRole;
  api?: Record<string, (input: unknown) => unknown>;
}) => renderWithDevice({ route: ROUTES, url, role, fixtures: [fx.group()], api });

const card = () => document.querySelector<HTMLElement>(`main [data-section="google-calendar"]`);
const explanation = () => document.querySelector(`main [data-section="details-outside"] p`)?.textContent;
const disconnectButton = () => page.getByRole("button", { name: "Disconnect", exact: true }).first();

beforeEach(() => forgetCalendarSettings());

describe("the Google Calendar card", () => {
  test("offers Connect, a link to the web-only Connect route, and says when the sign-in at Google expired", async () => {
    const server = googleServer("caretaker", { connected: false, configured: true });
    const device = await open({ url: `${CALENDAR}?google=expired`, api: server.api });
    const connect = page.getByRole("link", { name: "Connect Google Calendar" });
    await expect.element(connect).toBeVisible();
    expect(connect.element().getAttribute("href")).toBe(CONNECT_HREF);
    await expect.poll(() => card()?.textContent).toContain(GOOGLE_EXPLAINED);
    await expect.element(page.getByRole("alert")).toHaveTextContent(googleOutcome("expired")!.text);
    // Nothing is coming soon, and both cards share the one read.
    await device.settle();
    expect(card()?.textContent).not.toContain(GOOGLE_UNAVAILABLE);
    expect(explanation()).toBe(detailsExplained("Grandma June"));
    expect(server.calls.of("calendars.google.status")).toEqual([{ groupId: TEST_GROUP.id }]);
  });

  test.each(["", "?google=unavailable"])(
    "where Google isn't set up, says once that it's coming soon, with no Connect, and Details says so too (%s)",
    async (search) => {
      const server = googleServer("caretaker", { connected: false, configured: false });
      const device = await open({ url: `${CALENDAR}${search}`, api: server.api });
      await expect.poll(explanation).toBe(detailsExplained("Grandma June", "soon"));
      await device.settle();
      expect(card()?.textContent.split(GOOGLE_UNAVAILABLE)).toHaveLength(2);
      expect(card()?.querySelector("a")).toBeNull();
    },
  );

  test("shows the connected calendar and when it last synced, to a viewer too", async () => {
    await open({ role: "viewer", api: googleServer("viewer", CONNECTED).api });
    await expect.element(page.getByText("Caretook: Grandma June")).toBeVisible();
    // In the viewer's zone (9:05 in Los Angeles, 12:05 in New York); the wording
    // itself is pinned in googleCardView.test.ts.
    await expect
      .poll(() => document.querySelector("[data-google-synced]")?.textContent)
      .toContain(syncedText(PUSHED_AT));
    await expect.element(disconnectButton()).toBeVisible();
    await expect.poll(() => card()?.querySelector("[data-google-error]")).toBeNull();
  });

  test("after a refused token, says so and offers Reconnect Google", async () => {
    await open({ api: googleServer("caretaker", { ...CONNECTED, error: "revoked" }).api });
    const error = await found(() => card()?.querySelector("[data-google-error]"));
    expect(error.textContent).toBe(GOOGLE_ERROR_TEXT.revoked);
    const reconnect = page.getByRole("link", { name: "Reconnect Google" });
    expect(reconnect.element().getAttribute("href")).toBe(CONNECT_HREF);
  });

  test("says how Connect went when Google sends the member back, and disconnects after a confirm that the calendar stays in Google", async () => {
    const server = googleServer("caretaker", CONNECTED);
    await open({ url: `${CALENDAR}?google=connected`, api: server.api });
    await expect
      .element(page.getByCss("[data-google-outcome]"))
      .toHaveTextContent(googleOutcome("connected")!.text);
    await userEvent.click(disconnectButton());
    const dialog = await found(() => document.querySelector<HTMLDialogElement>("dialog[open]"));
    expect(dialog.textContent).toContain(DISCONNECT_MESSAGE);

    // Cancel keeps it.
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(server.calls.of("calendars.google.disconnect")).toEqual([]);

    await userEvent.click(disconnectButton());
    await found(() => document.querySelector("dialog[open]"));
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Disconnect" }));
    await expect
      .poll(() => server.calls.of("calendars.google.disconnect"))
      .toEqual([{ groupId: TEST_GROUP.id }]);
    await expect.element(page.getByRole("link", { name: "Connect Google Calendar" })).toBeVisible();
  });

  test("needs a connection", async () => {
    const server = googleServer("caretaker", CONNECTED);
    server.online = false;
    await open({ api: server.api });
    await expect.element(page.getByText(GOOGLE_OFFLINE)).toBeVisible();
    await expect.poll(() => card()?.querySelector("button, a")).toBeNull();
  });
});
