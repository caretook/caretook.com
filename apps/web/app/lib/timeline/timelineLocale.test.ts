import { beforeEach, describe, expect, it } from "vitest";
import { currentHourTime } from "../core/timeOfDay";
import { formatDate, formatDayLabel, formatOrList } from "../core/format";
import { applyLanguage } from "../i18n/language";
import { localeFor } from "../i18n/locale";
import { actionsLabel, emptyTimelineText, entryLabel, openLabel, rowDayLabel } from "./entryLabels";
import { dayKeyIn, dayStartAt, groupByDay, shortDayLabel, withMarkers } from "./timelineDays";
import { jumpDayText } from "./timelineJump";
import { jumpNotice } from "./timelineJumpText";

const LA = "America/Los_Angeles";
// Wednesday, Nov 18 2026, 10:00 in Los Angeles.
const NOW = new Date("2026-11-18T18:00:00Z");
const TODAY = "2026-11-18T17:30:00Z";
const YESTERDAY = "2026-11-17T17:30:00Z";
const TOMORROW = "2026-11-19T17:30:00Z";
const SUNDAY = "2026-11-15T20:00:00Z";
const LAST_YEAR = "2025-12-31T20:00:00Z";
const DAYS = [TOMORROW, TODAY, YESTERDAY, SUNDAY, LAST_YEAR];

/** `Intl` puts narrow no-break spaces in: not what's tested. */
const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, " ");
const note = { kind: "note", title: "PT visit", occurredAt: TODAY } as const;

beforeEach(async () => {
  await applyLanguage("es");
  await applyLanguage("en");
});

const EXPECTED = {
  en: {
    full: ["Tomorrow", "Today", "Yesterday", "Sunday, Nov 15", "Wednesday, Dec 31, 2025"],
    short: ["Tomorrow", "Today", "Yesterday", "Sun, Nov 15", "Wed, Dec 31, 2025"],
    row: ["Tomorrow", "Today", "Yesterday", "Nov 15", "Dec 31, 2025"],
    jump: "Nov 3, 2026",
    time: "9:30 AM",
    or: ["", "Ann", "Ann or Bo", "Ann, Bo or Olga"],
    symptoms: "pain, cough or nausea",
  },
  es: {
    full: ["Mañana", "Hoy", "Ayer", "domingo, 15 nov", "miércoles, 31 de dic de 2025"],
    short: ["Mañana", "Hoy", "Ayer", "dom, 15 nov", "mié, 31 dic 2025"],
    row: ["Mañana", "Hoy", "Ayer", "15 nov", "31 dic 2025"],
    jump: "3 nov 2026",
    time: "9:30 a.m.",
    or: ["", "Ann", "Ann o Bo", "Ann, Bo u Olga"],
    symptoms: "pain, cough o nausea",
  },
} as const;

describe.each(["en", "es"] as const)("in %s", (language) => {
  const want = EXPECTED[language];

  it("heads a day in full and in short", () => {
    expect(DAYS.map((iso) => formatDayLabel(iso, LA, NOW, language))).toEqual(want.full);
    expect(DAYS.map((iso) => shortDayLabel(dayKeyIn(iso, LA), LA, NOW, language))).toEqual(want.short);
  });

  it("heads the sections, with and without markers", () => {
    const days = groupByDay(
      DAYS.map((iso) => ({ id: iso, occurredAt: iso })),
      LA,
      NOW,
      language,
    );
    const marked = withMarkers(days, [{ id: "m", at: SUNDAY }], LA, NOW, language);
    for (const sections of [days, marked]) {
      expect(sections.map((d) => d.label)).toEqual(want.full);
      expect(sections.map((d) => d.short)).toEqual(want.short);
    }
    // The keys are machine formats.
    expect(days.map((d) => d.key)).toEqual(DAYS.map((iso) => iso.slice(0, 10)));
  });

  it("names a row's day", () => {
    expect(DAYS.map((iso) => rowDayLabel(iso, LA, NOW, language))).toEqual(want.row);
    // The year is the zone's: still 2026 in Los Angeles.
    expect(rowDayLabel("2027-01-01T04:00:00Z", LA, NOW, language)).not.toMatch(/20\d\d/);
  });

  it("names a jump's days", () => {
    expect(jumpDayText("2026-11-03", localeFor(language))).toBe(want.jump);
    const notice = jumpNotice({ day: "2026-11-18", shownDay: "2026-11-03", filtered: false, language });
    expect(notice).toContain(want.jump);
  });

  it("names an entry's time", () => {
    expect(plain(entryLabel(note, language))).toContain(want.time);
    expect(plain(openLabel(note, false, language))).toContain(want.time);
    expect(plain(actionsLabel(note, language))).toContain(want.time);
  });

  it("lists alternatives", () => {
    const names = ["Ann", "Bo", "Olga"];
    expect([0, 1, 2, 3].map((n) => formatOrList(names.slice(0, n), language))).toEqual(want.or);
    const symptoms = ["Pain", "Cough", "Nausea"];
    expect(emptyTimelineText({ kinds: ["symptom"], symptomNames: symptoms }, language)).toContain(
      want.symptoms,
    );
  });

  it("is what they write without a language, in the one in use", async () => {
    await applyLanguage(language);
    expect(groupByDay([{ occurredAt: SUNDAY }], LA, NOW)[0]).toMatchObject({
      label: want.full[3],
      short: want.short[3],
    });
    expect(rowDayLabel(SUNDAY, LA, NOW)).toBe(want.row[3]);
    expect(jumpNotice({ day: "2026-11-03", shownDay: null, filtered: false })).toContain(want.jump);
    expect(plain(entryLabel(note))).toContain(want.time);
    expect(emptyTimelineText({ kinds: ["symptom"], symptomNames: ["Pain", "Cough", "Nausea"] })).toContain(
      want.symptoms,
    );
  });

  it("leaves machine formats as they are", async () => {
    await applyLanguage(language);
    expect(dayKeyIn("2026-11-18T02:00:00Z", LA)).toBe("2026-11-17");
    expect(dayStartAt("2026-11-16", LA, NOW)).toBe("2026-11-16T20:00:00.000Z");
    expect(currentHourTime(LA, NOW)).toBe("10:00");
  });
});

it("keeps each style and zone's date apart", () => {
  const late = "2026-11-18T02:00:00Z";
  expect(formatDate(late, "monthDay", LA, "en")).toBe("Nov 17");
  expect(formatDate(late, "monthDay", "UTC", "en")).toBe("Nov 18");
  expect(formatDate(late, "weekdayYear", LA, "en")).toBe("Tue, Nov 17, 2026");
});
