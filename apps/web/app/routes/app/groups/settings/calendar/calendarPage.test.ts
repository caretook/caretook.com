import type { CalendarSettings } from "../../../../../lib/calendars/calendarSettings";

import { connections } from "@caretook/data/i18n";
import { describe, expect, it } from "vitest";
import { detailsCardState, detailsExplained } from "./calendarPage";

const DETAILS_FORBIDDEN = connections.text.calendar.details.forbidden;

const settings = (v: Partial<CalendarSettings> = {}): CalendarSettings => ({
  groupId: "g1",
  role: "viewer",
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

describe("detailsCardState", () => {
  it("has no switch until the settings are known", () => {
    expect(detailsCardState({ settings: null, allowed: true })).toEqual({ kind: "unknown" });
  });

  it("shows the member's consent while the owners allow details", () => {
    expect(detailsCardState({ settings: settings({ detailsConsent: true }), allowed: true })).toEqual({
      kind: "switch",
      on: true,
      disabled: false,
      note: null,
      stale: false,
    });
  });

  it("is off and disabled, with the note, while the owners keep details private", () => {
    expect(detailsCardState({ settings: settings({ detailsConsent: true }), allowed: false })).toEqual({
      kind: "switch",
      on: false,
      disabled: true,
      note: DETAILS_FORBIDDEN,
      stale: false,
    });
  });

  it("says a consent is out of date only while the owners allow details", () => {
    const stale = settings({ detailsConsentAt: "2026-03-02T18:00:00.000Z", detailsConsentStale: true });
    expect(detailsCardState({ settings: stale, allowed: true })).toMatchObject({ on: false, stale: true });
    expect(detailsCardState({ settings: stale, allowed: false })).toMatchObject({ on: false, stale: false });
  });

  it("takes the device's copy of the owners' switch over the server's, and the server's until it syncs", () => {
    const forbidden = settings({ groupAllowsDetails: false });
    expect(detailsCardState({ settings: forbidden, allowed: true }).disabled).toBe(false);
    expect(detailsCardState({ settings: forbidden, allowed: null }).disabled).toBe(true);
  });
});

describe("detailsExplained", () => {
  it("names the recipient in the generic wording", () => {
    expect(detailsExplained("Edie")).toBe(
      'Emails, your calendar feed and Google Calendar say only "Event for Edie", the time and a link back to Caretook.',
    );
    expect(detailsExplained("Edie", "unnamed")).toBe(
      'Emails and your calendar feed say only "Event for Edie", the time and a link back to Caretook.',
    );
  });
});
