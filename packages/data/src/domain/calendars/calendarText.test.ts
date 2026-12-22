import type { CalendarItem } from "./calendarItems";

import { describe, expect, it } from "vitest";
import { CALENDAR_ITEM_KINDS, calendarItems } from "./calendarItems";
import { calendarText, calendarWhen, reminderPushText, reminderPushUntil } from "./calendarText";
import { serverWords } from "../../i18n/server";

// calendarText: generic by default, details only at the
// `details` level, and never anything a CalendarItem doesn't carry. Times
// on the appointments area's week (Thu 19 Nov 2026), names made up.

const LA = "America/Los_Angeles";

const item = (v: Partial<CalendarItem> = {}): CalendarItem => ({
  uid: "entry:e1",
  source: { type: "entry", id: "e1" },
  groupId: "g1",
  kind: "appointment",
  allDay: false,
  start: "2026-11-19T17:00:00.000Z",
  end: "2026-11-19T18:00:00.000Z",
  timeZone: LA,
  status: "confirmed",
  recipientName: "Edie",
  title: "Dialysis",
  place: "Riverside Clinic, 12 Elm St",
  providers: ["Dr. Rivera", "Riverside Clinic"],
  series: null,
  appUrl: "https://caretook.example/app/groups/g1/entries/e1",
  ...v,
});

describe("calendarText, generic", () => {
  it("says what it is, for whom, when, and links back: nothing else", () => {
    expect(calendarText(item(), "generic")).toEqual({
      summary: "Event for Edie",
      when: "Thu, Nov 19 · 9:00–10:00 AM PST",
      location: null,
      description:
        "Thu, Nov 19 · 9:00–10:00 AM PST\nOpen in Caretook: https://caretook.example/app/groups/g1/entries/e1",
    });
    expect(calendarText(item({ kind: "appointment" }), "generic").summary).toBe("Event for Edie");
    expect(JSON.stringify(CALENDAR_ITEM_KINDS)).not.toMatch(/reminder/i);
    expect(calendarText(item({ kind: "todo" }), "generic").summary).toBe("Todo for Edie");
  });

  it("never holds the title, place or providers, for any kind or status", () => {
    for (const kind of CALENDAR_ITEM_KINDS)
      for (const status of ["confirmed", "cancelled"] as const)
        for (const allDay of [false, true]) {
          const subject = item({
            kind,
            status,
            allDay,
            ...(allDay && { start: "2026-11-19", end: "2026-11-20" }),
          });
          const text = JSON.stringify(calendarText(subject, "generic"));
          for (const secret of ["Dialysis", "Riverside", "Elm St", "Rivera"])
            expect(text).not.toContain(secret);
        }
  });
});

describe("calendarText, details", () => {
  it("never holds a note's text, even with details on", () => {
    // A whole row, body and details included, as the services would pass it.
    const row = {
      id: "e2",
      groupId: "g1",
      kind: "event" as const,
      occurredAt: "2026-11-19T17:00:00.000Z",
      timeZone: LA,
      endsAt: null,
      allDay: false,
      title: "Dialysis",
      body: "Bring the insurance card and ask about the fistula",
      details: { name: "fistula pain" },
      place: null,
      cancelledAt: null,
      deletedAt: null,
      createdAt: "2026-11-10T17:00:00.000Z",
      seriesId: null,
      seriesDay: null,
      seriesDetached: false,
    };
    const [projected] = calendarItems({
      entries: [row],
      todos: [],
      recipient: { displayName: "Edie", timeZone: LA },
      from: new Date("2026-11-01T00:00:00.000Z"),
      to: new Date("2026-12-01T00:00:00.000Z"),
      appUrl: "https://caretook.example",
    });
    const text = JSON.stringify([projected, calendarText(projected!, "details")]);
    expect(text).not.toMatch(/insurance|fistula/);
  });

  it("adds the title, place and providers' names", () => {
    expect(calendarText(item(), "details")).toEqual({
      summary: "Event for Edie: Dialysis",
      when: "Thu, Nov 19 · 9:00–10:00 AM PST",
      location: "Riverside Clinic, 12 Elm St",
      description:
        "Thu, Nov 19 · 9:00–10:00 AM PST\nWith Dr. Rivera, Riverside Clinic\nOpen in Caretook: https://caretook.example/app/groups/g1/entries/e1",
    });
  });

  it("stays generic where there's nothing to add", () => {
    const bare = calendarText(item({ title: null, place: null, providers: [] }), "details");
    expect(bare.summary).toBe("Event for Edie");
    expect(bare.location).toBeNull();
    expect(bare.description).not.toContain("With");
  });
});

describe("calendarText, status and time", () => {
  it("marks a cancelled appointment", () => {
    expect(calendarText(item({ status: "cancelled" }), "generic").summary).toBe("Cancelled: Event for Edie");
    expect(calendarText(item({ status: "cancelled" }), "details").summary).toBe(
      "Cancelled: Event for Edie: Dialysis",
    );
  });

  it("reads times in the zone asked for (a member elsewhere)", () => {
    expect(calendarText(item(), "generic", "America/New_York").when).toBe("Thu, Nov 19 · 12:00–1:00 PM EST");
    expect(calendarText(item(), "generic", "Europe/London").when).toBe("Thu, Nov 19 · 5:00–6:00 PM GMT");
  });
});

describe("calendarWhen", () => {
  it("gives a todo only its start (its end is made up)", () => {
    expect(calendarWhen(item({ kind: "todo" }), LA)).toBe("Thu, Nov 19 · 9:00 AM PST");
  });

  it("names both days across midnight", () => {
    const late = item({ start: "2026-11-20T06:00:00.000Z", end: "2026-11-20T09:00:00.000Z" });
    expect(calendarWhen(late, LA)).toBe("Thu, Nov 19 10:00 PM – Fri, Nov 20 1:00 AM PST");
  });

  it("writes AM/PM once when both ends share it, and at each end when they don't", () => {
    const noon = item({ start: "2026-11-19T19:30:00.000Z", end: "2026-11-19T21:00:00.000Z" });
    expect(calendarWhen(noon, LA)).toBe("Thu, Nov 19 · 11:30 AM–1:00 PM PST");
    const midnight = item({ start: "2026-11-19T08:00:00.000Z", end: "2026-11-19T09:00:00.000Z" });
    expect(calendarWhen(midnight, LA)).toBe("Thu, Nov 19 · 12:00–1:00 AM PST");
    const midday = item({ start: "2026-11-19T20:00:00.000Z", end: "2026-11-19T20:30:00.000Z" });
    expect(calendarWhen(midday, LA)).toBe("Thu, Nov 19 · 12:00–12:30 PM PST");
  });

  it("names the zone for the instant shown: daylight time in July", () => {
    const july = item({ start: "2026-07-16T16:00:00.000Z", end: "2026-07-16T17:00:00.000Z" });
    expect(calendarWhen(july, LA)).toBe("Thu, Jul 16 · 9:00–10:00 AM PDT");
    expect(calendarWhen({ ...july, kind: "todo" }, LA)).toBe("Thu, Jul 16 · 9:00 AM PDT");
  });

  it("names both zones for a range across a clock change", () => {
    // Sun 1 Nov 2026, Los Angeles falls back at 2:00 (PDT → PST).
    const sameDay = item({ start: "2026-11-01T08:30:00.000Z", end: "2026-11-01T09:30:00.000Z" });
    expect(calendarWhen(sameDay, LA)).toBe("Sun, Nov 1 · 1:30 AM PDT–1:30 AM PST");
    const overnight = item({ start: "2026-11-01T06:00:00.000Z", end: "2026-11-01T11:00:00.000Z" });
    expect(calendarWhen(overnight, LA)).toBe("Sat, Oct 31 11:00 PM PDT – Sun, Nov 1 3:00 AM PST");
  });

  it("falls back to Intl's name for a zone with no US abbreviation", () => {
    expect(calendarWhen(item(), "Europe/Paris")).toBe("Thu, Nov 19 · 6:00–7:00 PM GMT+1");
    expect(calendarWhen(item(), "Asia/Tokyo")).toBe("Fri, Nov 20 · 2:00–3:00 AM GMT+9");
  });

  it("keeps the wording on a cancelled event, with its prefix on the summary only", () => {
    const text = calendarText(item({ status: "cancelled" }), "generic");
    expect(text.summary).toBe("Cancelled: Event for Edie");
    expect(text.when).toBe("Thu, Nov 19 · 9:00–10:00 AM PST");
    expect(text.description.split("\n")[0]).toBe("Thu, Nov 19 · 9:00–10:00 AM PST");
  });

  it("says All day for a day span, the same in any zone", () => {
    const day = item({ allDay: true, start: "2026-11-19", end: "2026-11-20" });
    expect(calendarWhen(day, LA)).toBe("Thu, Nov 19 · All day");
    expect(calendarWhen(day, "Asia/Tokyo")).toBe("Thu, Nov 19 · All day");
    expect(calendarWhen({ ...day, end: "2026-11-21" }, LA)).toBe("Thu, Nov 19 – Fri, Nov 20 · All day");
  });
});

describe("calendarText, in the member's language", () => {
  const es = serverWords("es");
  const url = "https://caretook.example/app/groups/g1/entries/e1";

  it("writes the generic text in Spanish, still without the title, place or providers", () => {
    expect(calendarText(item(), "generic", LA, es)).toEqual({
      summary: "Evento para Edie",
      when: "jue, 19 nov · 9:00–10:00 a.m. PST",
      location: null,
      description: `jue, 19 nov · 9:00–10:00 a.m. PST\nAbrir en Caretook: ${url}`,
    });
    expect(JSON.stringify(calendarText(item({ kind: "todo" }), "generic", LA, es))).not.toMatch(
      /Dialysis|Riverside|Rivera/,
    );
  });

  it("adds the details in Spanish, each kind and status a whole sentence", () => {
    expect(calendarText(item(), "details", LA, es)).toEqual({
      summary: "Evento para Edie: Dialysis",
      when: "jue, 19 nov · 9:00–10:00 a.m. PST",
      location: "Riverside Clinic, 12 Elm St",
      description: `jue, 19 nov · 9:00–10:00 a.m. PST\nCon Dr. Rivera, Riverside Clinic\nAbrir en Caretook: ${url}`,
    });
    expect(calendarText(item({ status: "cancelled" }), "generic", LA, es).summary).toBe(
      "Cancelado: Evento para Edie",
    );
    expect(calendarText(item({ kind: "todo", status: "cancelled" }), "details", LA, es).summary).toBe(
      "Cancelada: Tarea para Edie: Dialysis",
    );
  });

  it("writes its times as Spanish does, the zone's name kept", () => {
    const noon = item({ start: "2026-11-19T19:30:00.000Z", end: "2026-11-19T21:00:00.000Z" });
    expect(calendarWhen(noon, LA, es)).toBe("jue, 19 nov · 11:30 a.m.–1:00 p.m. PST");
    const late = item({ start: "2026-11-20T06:00:00.000Z", end: "2026-11-20T09:00:00.000Z" });
    expect(calendarWhen(late, LA, es)).toBe("jue, 19 nov 10:00 p.m. – vie, 20 nov 1:00 a.m. PST");
    const days = item({ allDay: true, start: "2026-11-19", end: "2026-11-21" });
    expect(calendarWhen(days, LA, es)).toBe("jue, 19 nov – vie, 20 nov · Todo el día");
  });
});

describe("reminderPushText: the lock screen says when, never what", () => {
  // 9:00 AM in Los Angeles on Thu 19 Nov is 17:00 UTC.
  const event = item();
  const evening = new Date("2026-11-19T02:00:00Z"); // Wed 18 Nov, 6 PM in LA
  const morning = new Date("2026-11-19T15:00:00Z"); // Thu 19 Nov, 7 AM in LA

  it("names the day and the time in the member's zone, and nothing of the event", () => {
    expect(reminderPushText(event, LA, morning)).toEqual({
      title: "Caretook reminder",
      body: "Event today at 9:00 AM",
    });
    expect(reminderPushText(event, LA, evening).body).toBe("Event tomorrow at 9:00 AM");
    expect(reminderPushText(event, "America/New_York", morning).body).toBe("Event today at 12:00 PM");
    expect(reminderPushText(event, LA, new Date("2026-11-16T15:00:00Z")).body).toBe(
      "Event on Thu, Nov 19 at 9:00 AM",
    );
    const all = JSON.stringify(reminderPushText(event, LA, morning));
    for (const secret of ["Dialysis", "Riverside", "Rivera", "Edie"]) expect(all).not.toContain(secret);
  });

  it("is true until the local midnight that makes its day wrong, and never past the event's start", () => {
    const start = event.start;
    // "tomorrow", the evening before: midnight in LA is 08:00 UTC.
    expect(reminderPushUntil(event, LA, evening, start)).toBe("2026-11-19T08:00:00.000Z");
    expect(reminderPushUntil(event, LA, morning, start)).toBe(start);
    // Named by its date, it stays true.
    expect(reminderPushUntil(event, LA, new Date("2026-11-16T15:00:00Z"), start)).toBe(start);
  });

  it("gives an all-day event's day alone, and writes Spanish", () => {
    const allDay = item({ allDay: true, start: "2026-11-19", end: "2026-11-20" });
    expect(reminderPushText(allDay, LA, evening).body).toBe("Event tomorrow");
    expect(reminderPushText(allDay, LA, morning).body).toBe("Event today");
    const es = serverWords("es");
    expect(reminderPushText(event, LA, evening, es)).toEqual({
      title: "Recordatorio de Caretook",
      body: "Evento mañana, 9:00 a.m.",
    });
  });

  it("says a todo is due, timed or by its day alone, in both languages", () => {
    const timed = item({ kind: "todo" });
    const allDay = item({ kind: "todo", allDay: true, start: "2026-11-19", end: "2026-11-20" });
    expect(reminderPushText(timed, LA, morning).body).toBe("Todo due today at 9:00 AM");
    expect(reminderPushText(timed, LA, evening).body).toBe("Todo due tomorrow at 9:00 AM");
    expect(reminderPushText(allDay, LA, morning).body).toBe("Todo due today");
    const es = serverWords("es");
    expect(reminderPushText(timed, LA, morning, es).body).toBe("Tarea para hoy, 9:00 a.m.");
    expect(reminderPushText(allDay, LA, morning, es).body).toBe("Tarea para hoy");
  });
});
