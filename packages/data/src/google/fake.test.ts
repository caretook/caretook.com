import type { GoogleCalendarSession } from "./client";
import type { FakeGoogleCalendar } from "./fake";

import { describe, expect, it } from "vitest";
import { isError } from "../errors";
import { UID_PROPERTY } from "./client";
import { eventUid, fakeGoogleCalendar } from "./fake";

// The in-memory Google Calendar that the push and pull
// tests run against. Everything is made up.

const connected = async () => {
  const google = fakeGoogleCalendar();
  const { refreshToken } = (await google.exchangeCode({ code: google.grant(), codeVerifier: "v" })) as {
    refreshToken: string;
  };
  const session = (await google.refresh(refreshToken)) as GoogleCalendarSession;
  const { id: calendarId } = (await session.createCalendar({
    summary: "Caretook: Edie",
    timeZone: "UTC",
  })) as {
    id: string;
  };
  return { google, session, calendarId, refreshToken };
};

const event = (id: string, uid: string) => ({
  id,
  summary: "Appointment for Edie",
  description: "",
  location: null,
  start: { dateTime: "2026-11-19T17:00:00.000Z", timeZone: "UTC" },
  end: { dateTime: "2026-11-19T18:00:00.000Z", timeZone: "UTC" },
  transparency: "opaque" as const,
  privateProperties: { [UID_PROPERTY]: uid },
});

describe("fakeGoogleCalendar", () => {
  it("trades a code once, and refuses a revoked token", async () => {
    const google = fakeGoogleCalendar();
    const code = google.grant({ refreshToken: "1//fake-a" });
    expect(await google.exchangeCode({ code, codeVerifier: "v" })).toMatchObject({
      refreshToken: "1//fake-a",
    });
    expect(isError(await google.exchangeCode({ code, codeVerifier: "v" }))).toBe(true);
    google.revokeAccess("1//fake-a");
    const refused = await google.refresh("1//fake-a");
    expect(isError(refused) && refused.code).toBe("googleCalendar:revoked");
  });

  it("replaces an event written twice with the same id, with a new etag", async () => {
    const { google, session, calendarId } = await connected();
    const first = await session.upsertEvent(calendarId, event("ctabc1", "entry:1"));
    const second = await session.upsertEvent(calendarId, { ...event("ctabc1", "entry:1"), summary: "Moved" });
    expect(google.events(calendarId).map((e) => e.summary)).toEqual(["Moved"]);
    expect(first).not.toEqual(second);
  });

  it("lists changes since a sync token, deletions included, and asks for a full sync once tokens expire", async () => {
    const { google, session, calendarId } = await connected();
    await session.upsertEvent(calendarId, event("ctabc1", "entry:1"));
    const full = await session.listChanges(calendarId, null);
    if (isError(full) || full.fullSyncRequired) throw new Error("expected changes");
    expect(full.events.map(eventUid)).toEqual(["entry:1"]);

    google.user.move(calendarId, "ctabc1", { date: "2026-11-20" }, { date: "2026-11-21" });
    const made = google.user.create(calendarId, {
      summary: "Dentist",
      start: { date: "2026-11-22" },
      end: { date: "2026-11-23" },
    });
    google.user.delete(calendarId, "ctabc1");
    const changes = await session.listChanges(calendarId, full.syncToken);
    if (isError(changes) || changes.fullSyncRequired) throw new Error("expected changes");
    expect(changes.events.map((e) => [e.id, e.status, eventUid(e)])).toEqual([
      [made.id, "confirmed", null],
      ["ctabc1", "cancelled", "entry:1"],
    ]);

    google.expireSyncTokens();
    expect(await session.listChanges(calendarId, changes.syncToken)).toEqual({ fullSyncRequired: true });
  });

  it("keeps a repeat's instance one when Caretook writes to it", async () => {
    const { google, session, calendarId } = await connected();
    const one = google.user.create(calendarId, {
      summary: "Dentist",
      start: { date: "2026-11-22" },
      end: { date: "2026-11-23" },
    });
    const instance = google.user.create(calendarId, {
      summary: "Weekly walk",
      start: { date: "2026-11-24" },
      end: { date: "2026-11-25" },
      recurring: true,
    });
    expect([one.recurring, instance.recurring]).toEqual([false, true]);
    await session.upsertEvent(calendarId, event(instance.id, "entry:3"));
    expect(google.event(calendarId, instance.id)?.recurring).toBe(true);
  });

  it("lists a window: live events inside its bounds, repeats' instances marked, and no others", async () => {
    const { google, session, calendarId } = await connected();
    const at = (hour: number) => ({
      dateTime: `2027-03-01T${String(hour).padStart(2, "0")}:00:00.000Z`,
      timeZone: "UTC",
    });
    const make = (summary: string, start: number, end: number, recurring = false) =>
      google.user.create(calendarId, { summary, start: at(start), end: at(end), recurring });
    make("Ended at the lower bound", 8, 10);
    make("Overlaps the lower bound", 9, 11);
    make("Inside", 12, 13);
    make("Repeat instance", 14, 15, true);
    google.user.delete(calendarId, make("Deleted", 15, 16).id);
    make("Starts at the upper bound", 18, 19);

    const listed = await session.listWindow(
      calendarId,
      new Date("2027-03-01T10:00:00.000Z"),
      new Date("2027-03-01T18:00:00.000Z"),
    );
    if (isError(listed)) throw new Error("expected events");
    expect(listed.map((e) => [e.summary, e.recurring])).toEqual([
      ["Overlaps the lower bound", false],
      ["Inside", false],
      ["Repeat instance", true],
    ]);
  });

  it("can fail the window list alone", async () => {
    const { google, session, calendarId } = await connected();
    google.failCalls(true, "listWindow");
    const failed = await session.listWindow(calendarId, new Date(0), new Date(1));
    expect(isError(failed) && failed.code).toBe("googleCalendar:failed");
    expect(isError(await session.listChanges(calendarId, null))).toBe(false);
    google.failCalls(false, "listWindow");
    expect(await session.listWindow(calendarId, new Date(0), new Date(1))).toEqual([]);
  });

  it("counts a delete of a gone event as done, and fails every call while Google is down", async () => {
    const { google, session, calendarId } = await connected();
    expect(await session.deleteEvent(calendarId, "never-there")).toBe(true);
    google.failCalls(true);
    const down = await session.upsertEvent(calendarId, event("ctabc2", "entry:2"));
    expect(isError(down) && down.code).toBe("googleCalendar:failed");
  });

  describe("an account", () => {
    /** A session on a new token of `account` (a new account with none). */
    const sessionOn = async (
      google: FakeGoogleCalendar,
      opts: { account?: string; refreshToken: string },
    ): Promise<GoogleCalendarSession> => {
      await google.exchangeCode({ code: google.grant(opts), codeVerifier: "v" });
      return (await google.refresh(opts.refreshToken)) as GoogleCalendarSession;
    };
    const codeOf = (result: unknown) => (isError(result) ? result.code : result);

    it("deletes a calendar with its events, and again is done", async () => {
      const { google, session, calendarId } = await connected();
      await session.upsertEvent(calendarId, event("ctabc1", "entry:1"));
      expect(await session.deleteCalendar(calendarId)).toBe(true);
      expect(google.calendars()).toEqual([]);
      expect(google.event(calendarId, "ctabc1")).toBeNull();
      expect(codeOf(await session.listChanges(calendarId, null))).toBe("googleCalendar:notFound");
      expect(await session.deleteCalendar(calendarId)).toBe(true);
      expect(google.calls.deleteCalendar).toBe(2);
    });

    it("answers a delete of another account's calendar as done, and leaves it there", async () => {
      const { google, session, calendarId } = await connected();
      await session.upsertEvent(calendarId, event("ctabc1", "entry:1"));
      const other = await sessionOn(google, { refreshToken: "1//fake-other" });
      expect(await other.deleteCalendar(calendarId)).toBe(true);
      expect(google.calendars().map((c) => c.id)).toEqual([calendarId]);
      expect(google.events(calendarId)).toHaveLength(1);
    });

    it("deletes nothing on a refused token, or while that call fails", async () => {
      const { google, session, calendarId, refreshToken } = await connected();
      google.failCalls(true, "deleteCalendar");
      expect(codeOf(await session.deleteCalendar(calendarId))).toBe("googleCalendar:failed");
      expect(isError(await session.listChanges(calendarId, null))).toBe(false);
      google.failCalls(false, "deleteCalendar");
      google.failCalls(true);
      expect(codeOf(await session.deleteCalendar(calendarId))).toBe("googleCalendar:failed");
      google.failCalls(false);
      google.revokeAccess(refreshToken);
      expect(codeOf(await session.deleteCalendar(calendarId))).toBe("googleCalendar:revoked");
      expect(google.calendars()).toHaveLength(1);
      expect(google.calls.deleteCalendar).toBe(3);
    });

    it("shows its calendars to each of its tokens, and one revoke ends them all", async () => {
      const google = fakeGoogleCalendar();
      const one = await sessionOn(google, { account: "robin", refreshToken: "1//fake-one" });
      const two = await sessionOn(google, { account: "robin", refreshToken: "1//fake-two" });
      const other = await sessionOn(google, { refreshToken: "1//fake-other" });
      const { id } = (await one.createCalendar({ summary: "Caretook: Edie", timeZone: "UTC" })) as {
        id: string;
      };
      await one.upsertEvent(id, event("ctabc1", "entry:1"));
      expect(await two.deleteEvent(id, "ctabc1")).toBe(true);
      expect(google.events(id)).toEqual([]);

      google.failCalls(true, "revoke");
      expect(codeOf(await google.revoke("1//fake-two"))).toBe("googleCalendar:failed");
      expect(isError(await one.listChanges(id, null))).toBe(false);
      google.failCalls(false, "revoke");
      expect(await google.revoke("1//fake-two")).toBe(true);
      expect(google.revoked()).toEqual(["1//fake-two"]);
      for (const session of [one, two])
        expect(codeOf(await session.listChanges(id, null))).toBe("googleCalendar:revoked");
      expect(codeOf(await google.refresh("1//fake-one"))).toBe("googleCalendar:revoked");
      expect(codeOf(await other.listChanges(id, null))).toBe("googleCalendar:notFound");
    });

    it("keeps its calendars when it connects again, with a new token or the same one", async () => {
      const google = fakeGoogleCalendar();
      const one = await sessionOn(google, { refreshToken: "1//fake-one", account: "robin" });
      const { id } = (await one.createCalendar({ summary: "Caretook: Edie", timeZone: "UTC" })) as {
        id: string;
      };
      google.revokeAccess("1//fake-one");
      const two = await sessionOn(google, { refreshToken: "1//fake-two", account: "robin" });
      expect(isError(await two.listChanges(id, null))).toBe(false);
      expect(codeOf(await google.refresh("1//fake-one"))).toBe("googleCalendar:revoked");
      const again = await sessionOn(google, { refreshToken: "1//fake-one" });
      expect(await again.deleteCalendar(id)).toBe(true);
      expect(google.calendars()).toEqual([]);
    });
  });
});
