import { describe, expect, it } from "vitest";
import { serverWords } from "@caretook/data/i18n/server";
import { renderIcs } from "./renderIcs";
import { calendarText, type CalendarItem } from "@caretook/data/domain";

// The feed's rendering, read back the way a calendar app reads it: the output
// is parsed (lines unfolded, properties split, text unescaped) and each event
// checked against the item it came from: its UID, times, all-day dates,
// status, and the text `calendarText` gives it surviving the round trip.
// Fictional people.

const NOW = new Date("2026-11-18T18:00:00Z");
const APP_URL = "https://app.caretook.test";
const options = { calendarName: "Caretook: Edie", appUrl: APP_URL, now: NOW };

const item = (patch: Partial<CalendarItem> & Pick<CalendarItem, "uid">): CalendarItem => ({
  source: { type: "entry", id: patch.uid.split(":")[1]! },
  groupId: "g1",
  kind: "appointment",
  allDay: false,
  start: "2026-11-19T17:00:00.000Z",
  end: "2026-11-19T18:00:00.000Z",
  timeZone: "America/Los_Angeles",
  status: "confirmed",
  recipientName: "Edie",
  title: "Kidney check with Dr. Lee",
  place: "Mercy Clinic, 4 Elm St",
  providers: ["Dr. Lee"],
  series: null,
  appUrl: `${APP_URL}/app/groups/g1/entry/${patch.uid.split(":")[1]}`,
  ...patch,
});

const ITEMS: CalendarItem[] = [
  item({ uid: "entry:a1" }),
  item({
    uid: "entry:a2",
    status: "cancelled",
    title: "Physical therapy",
    place: null,
    providers: [],
    start: "2026-11-20T18:00:00.000Z",
    end: "2026-11-20T19:00:00.000Z",
  }),
  item({
    uid: "todo:t2",
    source: { type: "todo", id: "t2" },
    kind: "todo",
    allDay: true,
    start: "2026-11-21",
    end: "2026-11-22",
    title: "Order refills",
    place: null,
    providers: [],
  }),
  item({
    uid: "todo:t1",
    source: { type: "todo", id: "t1" },
    kind: "todo",
    start: "2026-11-23T16:30:00.000Z",
    end: "2026-11-23T17:00:00.000Z",
    title: "Pick up the walker",
    place: null,
    providers: [],
    appUrl: `${APP_URL}/app/groups/g1/todos`,
  }),
  item({
    uid: "entry:s1",
    title: "Dialysis",
    place: "Dialysis center",
    providers: [],
    series: { id: "series1", day: "2026-11-24", detached: false },
    start: "2026-11-24T14:00:00.000Z",
    end: "2026-11-24T18:00:00.000Z",
  }),
  item({
    uid: "entry:s2",
    title: "Dialysis",
    place: "Dialysis center",
    providers: [],
    series: { id: "series1", day: "2026-11-26", detached: false },
    start: "2026-11-26T14:00:00.000Z",
    end: "2026-11-26T18:00:00.000Z",
  }),
];

type Prop = { params: Record<string, string>; value: string };
type Component = Map<string, Prop[]>;

/** RFC 5545 text unescaping: `\n`, `\,`, `\;`, `\\`. */
const unescape = (value: string) =>
  value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

/** The calendar's own properties and its events', as a calendar app reads them. */
const parse = (ics: string) => {
  const lines = ics.replace(/\r\n[ \t]/g, "").split("\r\n");
  const calendar: Component = new Map();
  const events: Component[] = [];
  let current = calendar;
  for (const line of lines) {
    if (!line) continue;
    if (line === "BEGIN:VEVENT") {
      current = new Map();
      events.push(current);
      continue;
    }
    if (line === "END:VEVENT") {
      current = calendar;
      continue;
    }
    const colon = line.indexOf(":");
    const [name = "", ...params] = line.slice(0, colon).split(";");
    const prop = {
      params: Object.fromEntries(params.map((p) => p.split("=") as [string, string])),
      value: line.slice(colon + 1),
    };
    current.set(name, [...(current.get(name) ?? []), prop]);
  }
  return { calendar, events };
};

const one = (component: Component, name: string) => {
  const props = component.get(name) ?? [];
  expect(props, name).toHaveLength(1);
  return props[0]!;
};
const text = (component: Component, name: string) =>
  component.has(name) ? unescape(one(component, name).value) : null;

/** An iCal UTC date-time (20261119T170000Z) as an ISO instant. */
const instant = (value: string) =>
  new Date(value.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z")).toISOString();
/** An iCal DATE (20261121) as a day. */
const day = (value: string) => value.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");

const eventFor = (events: Component[], entry: CalendarItem, domain = "app.caretook.test") => {
  const found = events.filter((e) => text(e, "UID") === `${entry.uid}@${domain}`);
  expect(found, entry.uid).toHaveLength(1);
  return found[0]!;
};

describe("renderIcs", () => {
  it("writes one event per item, a series visit included, with a stable UID at our domain and no repeat rule", () => {
    const { events } = parse(renderIcs(ITEMS, "details", options));
    expect(events).toHaveLength(ITEMS.length);
    for (const entry of ITEMS) {
      const event = eventFor(events, entry);
      expect(event.has("RRULE"), entry.uid).toBe(false);
      expect(text(event, "URL"), entry.uid).toBe(entry.appUrl);
    }
  });

  it("puts timed items at their instants in UTC and all-day ones on DATE values, the end exclusive", () => {
    const { events } = parse(renderIcs(ITEMS, "generic", options));
    for (const entry of ITEMS) {
      const event = eventFor(events, entry);
      const start = one(event, "DTSTART");
      const end = one(event, "DTEND");
      if (entry.allDay) {
        expect(start.params.VALUE, entry.uid).toBe("DATE");
        expect([day(start.value), day(end.value)], entry.uid).toEqual([entry.start, entry.end]);
      } else {
        expect(start.params, entry.uid).toEqual({});
        expect([instant(start.value), instant(end.value)], entry.uid).toEqual([entry.start, entry.end]);
      }
    }
  });

  it("marks only the cancelled item cancelled", () => {
    const { events } = parse(renderIcs(ITEMS, "generic", options));
    for (const entry of ITEMS)
      expect(text(eventFor(events, entry), "STATUS"), entry.uid).toBe(
        entry.status === "cancelled" ? "CANCELLED" : "CONFIRMED",
      );
  });

  it.each(["generic", "details"] as const)(
    "carries each item's %s text through the round trip, in the item's own zone",
    (level) => {
      const { events } = parse(renderIcs(ITEMS, level, options));
      for (const entry of ITEMS) {
        const event = eventFor(events, entry);
        const want = calendarText(entry, level, entry.timeZone);
        expect(text(event, "SUMMARY"), entry.uid).toBe(want.summary);
        expect(text(event, "DESCRIPTION"), entry.uid).toBe(want.description);
        expect(text(event, "LOCATION"), entry.uid).toBe(want.location);
      }
    },
  );

  it("keeps commas, semicolons, backslashes and line breaks in the text through the round trip", () => {
    const awkward = item({
      uid: "entry:x1",
      title: "Labs; fasting, no coffee \\ bring list\nand the card",
      place: "Suite 4, Floor 2; back door \\ ring",
      providers: ["Dr. Lee, MD", "Nurse Ray; RN"],
    });
    const { events } = parse(renderIcs([awkward], "details", options));
    const want = calendarText(awkward, "details");
    const event = eventFor(events, awkward);
    expect(text(event, "SUMMARY")).toBe(want.summary);
    expect(text(event, "LOCATION")).toBe(want.location);
    expect(text(event, "DESCRIPTION")).toBe(want.description);
  });

  it("shows the time in the item's zone without moving the event", () => {
    const tokyo = { ...ITEMS[0]!, timeZone: "Asia/Tokyo" };
    const [here] = parse(renderIcs([ITEMS[0]!], "generic", options)).events;
    const [there] = parse(renderIcs([tokyo], "generic", options)).events;
    expect(one(there!, "DTSTART").value).toBe(one(here!, "DTSTART").value);
    expect(text(there!, "DESCRIPTION")).toBe(calendarText(tokyo, "generic").description);
    expect(text(there!, "DESCRIPTION")).not.toBe(text(here!, "DESCRIPTION"));
  });

  it("never lets a title, place or provider into the generic feed", () => {
    const ics = renderIcs(ITEMS, "generic", options);
    const { events } = parse(ics);
    for (const entry of ITEMS) expect(eventFor(events, entry).has("LOCATION"), entry.uid).toBe(false);
    // Folds undone and text unescaped, so a secret split across a 75-octet fold
    // or escaped (a comma as `\,`) is still found.
    const feed = unescape(ics.replace(/\r\n[ \t]/g, ""));
    for (const secret of ITEMS.flatMap((entry) => [
      entry.title,
      entry.place ?? "",
      ...entry.providers,
    ]).filter(Boolean))
      expect(feed).not.toContain(secret);
  });

  it("writes a Spanish member's feed in their words and says so", () => {
    const words = serverWords("es");
    const { calendar, events } = parse(renderIcs(ITEMS, "details", { ...options, words }));
    expect(text(calendar, "PRODID")).toMatch(/\/\/ES$/);
    for (const entry of ITEMS) {
      const event = eventFor(events, entry);
      const want = calendarText(entry, "details", entry.timeZone, words);
      expect(text(event, "SUMMARY"), entry.uid).toBe(want.summary);
      expect(text(event, "DESCRIPTION"), entry.uid).toBe(want.description);
      expect(want.summary, entry.uid).not.toBe(calendarText(entry, "details").summary);
    }
  });

  it("is a named calendar with a refresh hint, and valid with nothing in it", () => {
    const ics = renderIcs([], "generic", options);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    const { calendar, events } = parse(ics);
    expect(events).toEqual([]);
    expect(text(calendar, "X-WR-CALNAME")).toBe(options.calendarName);
    expect(calendar.has("REFRESH-INTERVAL")).toBe(true);
  });
});
