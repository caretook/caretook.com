import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dateText,
  markerSentence,
  markerText,
  startText,
  timeText,
  untilText,
} from "../care-periods/periodDisplay";
import { applyLanguage } from "../i18n/language";
import { birthdayText } from "../profiles/recipientDisplay";
import { vitalAverages } from "../profiles/vitalAverages";
import { resolveUnits } from "@caretook/data/schema";
import { cancelledByLine } from "./eventCancel";
import { nextStripText, nowLabel, rescheduledLabel, timeRange, upcomingWhen } from "./upcomingLabels";

// The dates, times and numbers of events, care periods and the profile, in each
// language. Only those: a sentence's own words are English here in both.

const LA = "America/Los_Angeles";
const where = { timeZone: LA };
const now = new Date("2026-11-18T18:00:00.000Z"); // Wed Nov 18, 10:00 in Los Angeles

beforeEach(async () => {
  await applyLanguage("es");
  await applyLanguage("en");
});
afterEach(() => applyLanguage("en"));

/** `Intl` puts narrow no-break spaces in: not what's tested. */
const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, " ");

/** What a function says in English and in Spanish, each the same as when that language is the one in use. */
const both = async (say: (language?: "en" | "es") => string | null) => {
  const given = [plain(say("en")), plain(say("es"))];
  expect(plain(say())).toBe(given[0]);
  await applyLanguage("es");
  expect(plain(say())).toBe(given[1]);
  return given;
};

const timed = {
  id: "e1",
  timeZone: LA,
  occurredAt: "2026-11-19T18:30:00.000Z",
  endsAt: "2026-11-19T19:15:00.000Z",
};
const started = { ...timed, occurredAt: "2026-11-18T17:30:00.000Z", endsAt: "2026-11-18T19:15:00.000Z" };
const allDay = { id: "e2", timeZone: LA, occurredAt: "2026-11-20T08:00:00.000Z", allDay: true };

describe("events", () => {
  it("writes a time range", async () => {
    expect(await both((l) => timeRange(timed, where, l))).toEqual([
      "10:30 AM–11:15 AM",
      "10:30 a.m.–11:15 a.m.",
    ]);
  });
  it("writes until when one in progress lasts", async () => {
    expect(await both((l) => nowLabel(started, where, l))).toEqual([
      "Now · until 11:15 AM",
      "Now · until 11:15 a.m.",
    ]);
  });
  it("writes the day one moved to", async () => {
    expect(await both((l) => rescheduledLabel({ occurredAt: "2026-12-01T18:00:00.000Z" }, where, l))).toEqual(
      ["Rescheduled to Tue, Dec 1", "Rescheduled to mar, 1 dic"],
    );
  });
  it("writes when a near one is", async () => {
    expect(await both((l) => upcomingWhen(timed, now, where, l))).toEqual([
      "Tomorrow 10:30 AM",
      "Mañana 10:30 a.m.",
    ]);
  });
  it("writes the day of an all-day one", async () => {
    expect(await both((l) => upcomingWhen(allDay, now, where, l))).toEqual([
      "Friday, Nov 20",
      "viernes, 20 nov",
    ]);
  });
  it("passes the language on to one in progress", async () => {
    expect(await both((l) => upcomingWhen(started, now, where, l))).toEqual([
      "Now · until 11:15 AM",
      "Now · until 11:15 a.m.",
    ]);
  });
  it("writes the Next strip's day and time", async () => {
    const next = { ...timed, kind: "event", title: "Dr. Alvarez" };
    expect(await both((l) => nextStripText({ next, more: 0 }, now, where, undefined, l))).toEqual([
      "Next: Dr. Alvarez · Tomorrow 10:30 AM",
      "Next: Dr. Alvarez · Mañana 10:30 a.m.",
    ]);
  });
  it("writes when one was cancelled", async () => {
    const cancelled = { cancelledAt: "2026-11-18T17:15:00Z", byName: "Maria Lopez" };
    expect(await both((l) => cancelledByLine(cancelled, now, where, l))).toEqual([
      "Cancelled by Maria Lopez · Today, 9:15 AM",
      "Cancelled by Maria Lopez · Hoy, 9:15 a.m.",
    ]);
  });
});

describe("care periods", () => {
  const start = "2026-11-12T22:20:00.000Z";
  const marker = {
    from: null,
    to: { type: "home", label: null, dateOnly: false, startedAt: start },
  };
  it("writes a date, with the year when it isn't this one", async () => {
    expect(await both((l) => dateText(start, LA, now, l))).toEqual(["Nov 12", "12 nov"]);
  });
  it("writes the year of another year's date", async () => {
    expect(await both((l) => dateText("2025-11-12T22:20:00.000Z", LA, now, l))).toEqual([
      "Nov 12, 2025",
      "12 nov 2025",
    ]);
  });
  it("writes a time", async () => {
    expect(await both((l) => timeText(start, LA, l))).toEqual(["14:20", "14:20"]);
  });
  it("writes a start", async () => {
    expect(await both((l) => startText(start, false, LA, now, l))).toEqual([
      "Nov 12, 14:20",
      "12 nov, 14:20",
    ]);
  });
  it("writes a date-only start", async () => {
    expect(await both((l) => startText(start, true, LA, now, l))).toEqual(["Nov 12", "12 nov"]);
  });
  it("writes an end", async () => {
    expect(await both((l) => untilText(start, LA, now, l))).toEqual(["until Nov 12", "until 12 nov"]);
  });
  it("writes a marker's time", async () => {
    expect(await both((l) => markerText(marker, LA, l))).toEqual([
      "Started: Home · 14:20",
      "Started: Home · 14:20",
    ]);
  });
  it("writes a marker's time for a screen reader", async () => {
    expect(await both((l) => markerSentence(marker, LA, l))).toEqual([
      "Started: Home at 14:20",
      "Started: Home at 14:20",
    ]);
  });
});

describe("the profile", () => {
  it("writes a birthday", async () => {
    expect(await both((l) => birthdayText("1941-03-09", undefined, l))).toEqual([
      "March 9, 1941",
      "9 de marzo de 1941",
    ]);
  });
  it("writes an average", async () => {
    const readings = [
      { occurredAt: "2026-11-18T17:00:00Z", reading: { type: "weight" as const, value: 1000 } },
    ];
    const units = resolveUnits(null);
    const weight = (l?: "en" | "es") =>
      vitalAverages(readings, { now, timeZone: LA, units }, l)!.find((row) => row.type === "weight")!
        .windows[0]!.value;
    expect(await both(weight)).toEqual(["2,204.6", "2,204.6"]);
  });
});
