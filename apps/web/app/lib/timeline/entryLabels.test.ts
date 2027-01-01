import { beforeAll, describe, expect, it } from "vitest";
import { formatDayLabel, formatTime } from "../core/format";
import { applyLanguage } from "../i18n/language";
import { titleField } from "../live-notes/liveEntry";
import { activeWords } from "../i18n/useWords";
import { startOfDay } from "@caretook/data/domain";
import { entryShell } from "@caretook/data/i18n";
import { DEFAULT_UNITS, nutritionLine, nutritionTitle } from "@caretook/data/schema";
import { conditionChangeRow, entrySummary } from "./entryDisplay";
import { entryOriginFrom, entryOriginState } from "./entryOrigin";
import { groupByDay } from "./timelineDays";
import { jumpNotice } from "./timelineJumpText";
import { actionsLabel, emptyTimelineText, entryLabel, openLabel, rowDayLabel } from "./entryLabels";

const AT = "2026-11-17T17:30:00.000Z";
const time = formatTime(AT);

describe("entryLabel", () => {
  it("uses the title", () => {
    expect(entryLabel({ kind: "event", title: "PT visit", occurredAt: AT })).toBe(`PT visit at ${time}`);
  });
  it("falls back to the kind, lower case", () => {
    expect(entryLabel({ kind: "note", title: null, occurredAt: AT })).toBe(`note at ${time}`);
    expect(entryLabel({ kind: "vital", title: "", occurredAt: AT })).toBe(`vitals at ${time}`);
  });
});

describe("entrySummary: a nutrition row", () => {
  it("heads it with what was eaten or drunk, else Food or Drink, and lists its amount as a vital's reading", () => {
    const food = { item: "food", portion: "half", energy: 600 } as const;
    const lunch = { kind: "nutrition", title: "Lunch", body: null, details: food };
    expect(entrySummary(lunch as never, DEFAULT_UNITS)).toMatchObject({
      heading: "Lunch",
      readings: [nutritionLine(food, DEFAULT_UNITS)],
    });
    const water = { item: "drink", volume: 240 } as const;
    const drink = { kind: "nutrition", title: null, body: null, details: water };
    const summary = entrySummary(drink as never, DEFAULT_UNITS);
    expect(summary.heading).toBe(nutritionTitle(drink));
    expect(summary.heading).toBeTruthy();
    expect(summary.readings).toEqual([nutritionLine(water, DEFAULT_UNITS)]);
  });
});

describe("a condition's names", () => {
  const LA = "America/Los_Angeles";
  const condition = (after: object, occurredAt = startOfDay("2018-01-01", LA).toISOString()) =>
    ({
      kind: "conditionChange",
      title: null,
      timeZone: LA,
      occurredAt,
      details: { conditionId: "c", conditionName: "Asthma", change: "added", after },
    }) as const;
  it("hold the year alone, with no clock time, in English and Spanish", () => {
    const entry = condition({ name: "Asthma", status: "active", sinceYear: 2018 });
    for (const language of ["en", "es"] as const) {
      const names = [
        entryLabel(entry, language),
        openLabel(entry, false, language),
        openLabel(entry, true, language),
        actionsLabel(entry, language),
      ];
      for (const name of names) {
        expect(name).toContain("2018");
        expect(name).not.toMatch(/\d:\d\d/);
      }
    }
    expect(openLabel(entry, false, "en")).toBe("Open condition change from 2018");
  });
  it("hold the month and year when given", () => {
    const entry = condition(
      { name: "Asthma", status: "active", sinceYear: 2018, sinceMonth: 3 },
      startOfDay("2018-03-01", LA).toISOString(),
    );
    expect(actionsLabel(entry, "en")).toBe("Actions for condition change from March 2018");
  });
  it("name the time with no since", () => {
    const entry = condition({ name: "Asthma", status: "active" }, AT);
    expect(entryLabel(entry, "en")).toBe(`condition change at ${time}`);
    expect(actionsLabel(entry, "en")).toBe(`Actions for condition change at ${time}`);
  });
});

describe("rowDayLabel", () => {
  const NOW = new Date("2026-11-17T20:00:00.000Z");
  const LA = "America/Los_Angeles";
  it("says Today, Yesterday or Tomorrow near now", () => {
    expect(rowDayLabel("2026-11-17T17:30:00.000Z", LA, NOW)).toBe("Today");
    expect(rowDayLabel("2026-11-16T17:30:00.000Z", LA, NOW)).toBe("Yesterday");
    expect(rowDayLabel("2026-11-18T17:30:00.000Z", LA, NOW)).toBe("Tomorrow");
  });
  it("gives a short date, with the year only in another year, in the zone", () => {
    expect(rowDayLabel("2026-06-09T17:30:00.000Z", LA, NOW)).toBe("Jun 9");
    expect(rowDayLabel("2025-06-09T17:30:00.000Z", LA, NOW)).toBe("Jun 9, 2025");
    // 2 AM UTC on Jun 10 is still Jun 9 in Los Angeles.
    expect(rowDayLabel("2026-06-10T02:00:00.000Z", LA, NOW)).toBe("Jun 9");
  });
});

describe("openLabel", () => {
  it("opens a page, or edits in the sheet", () => {
    const note = { kind: "note", title: "Lunch", occurredAt: AT } as const;
    expect(openLabel(note, false)).toBe(`Open Lunch at ${time}`);
    expect(openLabel({ ...note, kind: "symptom", title: null }, true)).toBe(`Edit symptom at ${time}`);
  });
});

describe("actionsLabel", () => {
  it("names the kind, never the title", () => {
    expect(actionsLabel({ kind: "event", title: "PT visit", occurredAt: AT })).toBe(
      `Actions for event at ${time}`,
    );
  });
});

describe("emptyTimelineText", () => {
  it("names a tag beside the other filters", () => {
    expect(emptyTimelineText({ tags: ["Knee"] })).toBe("No entries tagged “Knee” on the timeline yet.");
    expect(emptyTimelineText({ kinds: ["note"], authors: ["Sam Lee"], tags: ["Knee"] })).toBe(
      "No notes tagged “Knee” by Sam Lee yet.",
    );
    expect(emptyTimelineText({ q: "walk", tags: ["Knee"] })).toBe("No entries tagged “Knee” match “walk”.");
  });

  it("quotes each of several tags on its own", () => {
    expect(emptyTimelineText({ tags: ["Knee", "Hip"] })).toBe(
      "No entries tagged “Knee” or “Hip” on the timeline yet.",
    );
  });

  it("with and without a filter", () => {
    expect(emptyTimelineText()).toBe("Nothing on the timeline yet.");
    expect(emptyTimelineText({ kinds: ["symptom"] })).toBe("No symptoms on the timeline yet.");
    expect(emptyTimelineText({ kinds: ["vital"] })).toBe("No vitals on the timeline yet.");
  });
  it("names the author filter, alone and with a kind", () => {
    expect(emptyTimelineText({ authors: ["Alex Rivera"] })).toBe("No entries by Alex Rivera yet.");
    expect(emptyTimelineText({ kinds: ["symptom"], authors: ["Alex Rivera"] })).toBe(
      "No symptoms by Alex Rivera yet.",
    );
    expect(emptyTimelineText({ kinds: ["note"], authors: ["Former member"] })).toBe(
      "No notes by Former member yet.",
    );
  });
  it("names the search, with the other filters", () => {
    expect(emptyTimelineText({ q: "fall" })).toBe("No entries match “fall”.");
    expect(emptyTimelineText({ kinds: ["symptom"], authors: ["Alex Rivera"], q: "pain" })).toBe(
      "No symptoms by Alex Rivera match “pain”.",
    );
    expect(emptyTimelineText({ kinds: ["note"] })).toBe("No notes on the timeline yet.");
  });
  it("names the vital type", () => {
    expect(emptyTimelineText({ kinds: ["vital"], vitals: ["bloodPressure"] })).toBe(
      "No blood pressure readings on the timeline yet.",
    );
    expect(emptyTimelineText({ kinds: ["vital"], authors: ["Alex Rivera"], vitals: ["spo2"] })).toBe(
      "No oxygen (SpO₂) readings by Alex Rivera yet.",
    );
    expect(emptyTimelineText({ kinds: ["vital"], q: "low", vitals: ["weight"] })).toBe(
      "No weight readings match “low”.",
    );
    expect(emptyTimelineText({ kinds: ["symptom"], vitals: ["weight"] })).toBe(
      "No symptoms on the timeline yet.",
    );
  });
  it("names the chosen symptom types", () => {
    expect(emptyTimelineText({ kinds: ["symptom"], symptomNames: ["Pain"] })).toBe(
      "No pain on the timeline yet.",
    );
    expect(emptyTimelineText({ kinds: ["symptom"], symptomNames: ["Pain", "Nausea"] })).toBe(
      "No pain or nausea on the timeline yet.",
    );
    expect(
      emptyTimelineText({
        kinds: ["symptom"],
        authors: ["Alex Rivera"],
        symptomNames: ["Fall", "Knee pain", "Nausea"],
      }),
    ).toBe("No fall, knee pain or nausea by Alex Rivera yet.");
    expect(emptyTimelineText({ kinds: ["symptom"], q: "night", symptomNames: ["Nausea"] })).toBe(
      "No nausea match “night”.",
    );
    expect(emptyTimelineText({ kinds: ["symptom"], symptomNames: [] })).toBe(
      "No symptoms on the timeline yet.",
    );
    expect(emptyTimelineText({ kinds: ["note"], symptomNames: ["Nausea"] })).toBe(
      "No notes on the timeline yet.",
    );
  });
  it("names every kind, person and type chosen, and a type only beside its one kind", () => {
    expect(emptyTimelineText({ kinds: ["note", "dose"], authors: ["Alex Rivera", "Sam Lee"] })).toBe(
      "No notes or doses by Alex Rivera or Sam Lee yet.",
    );
    expect(emptyTimelineText({ kinds: ["vital"], vitals: ["bloodPressure", "weight"] })).toBe(
      "No blood pressure or weight readings on the timeline yet.",
    );
    expect(emptyTimelineText({ kinds: ["note", "vital"], vitals: ["weight"] })).toBe(
      "No notes or vitals on the timeline yet.",
    );
  });
});

describe("in Spanish", () => {
  const LA = "America/Los_Angeles";
  const NOW = new Date("2026-11-18T18:00:00Z");
  const note = { kind: "note", title: null, occurredAt: AT } as const;
  const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, " ");

  beforeAll(async () => {
    await applyLanguage("es");
    return () => applyLanguage("en");
  });

  it("names entries by title or kind, with the time", () => {
    expect(plain(entryLabel(note))).toBe("nota, 9:30 a.m.");
    expect(plain(entryLabel({ ...note, title: "Dentista" }))).toBe("Dentista, 9:30 a.m.");
    expect(plain(openLabel(note, false))).toBe("Abrir la nota, 9:30 a.m.");
    expect(plain(openLabel({ ...note, kind: "symptom" }, true))).toBe("Editar el síntoma, 9:30 a.m.");
    expect(plain(actionsLabel({ ...note, kind: "event" }))).toBe("Acciones del evento, 9:30 a.m.");
  });

  it("translates the stored default title", () => {
    const event = { kind: "event", title: "Event", occurredAt: AT } as const;
    expect(plain(entryLabel(event))).toBe("Evento, 9:30 a.m.");
    expect(entrySummary(event as never, {} as never, activeWords()).heading).toBe("Evento");
    expect(titleField("event", "Event", true, activeWords().of(entryShell)).placeholder).toBe(
      "Agrega un título",
    );
  });

  it("heads days in Spanish order", () => {
    const iso = "2026-11-15T20:00:00Z";
    expect(formatDayLabel(iso, LA, NOW)).toBe("domingo, 15 nov");
    expect(groupByDay([{ occurredAt: iso }], LA, NOW)[0]).toMatchObject({
      label: "domingo, 15 nov",
      short: "dom, 15 nov",
    });
    expect(rowDayLabel(NOW.toISOString(), LA, NOW)).toBe("Hoy");
  });

  it("says what an empty list and a jump found", () => {
    expect(emptyTimelineText()).toBe("Todavía no hay nada en la cronología.");
    expect(emptyTimelineText({ kinds: ["vital"], vitals: ["bloodPressure"] })).toBe(
      "Todavía no hay lecturas de presión arterial en la cronología.",
    );
    expect(emptyTimelineText({ kinds: ["symptom"], authors: ["Alex Rivera"] })).toBe(
      "Alex Rivera todavía no ha registrado síntomas.",
    );
    expect(jumpNotice({ day: "2026-11-03", shownDay: null, filtered: false })).toBe(
      "No hay registros hasta el 3 nov 2026.",
    );
  });

  it("names the opener and a removed condition", () => {
    const state = entryOriginState({ from: "/app/groups/g1/todos/t1", idx: 1 });
    expect(entryOriginFrom("g1", state)?.label).toBe("Tarea");
    expect(conditionChangeRow({ conditionName: "" } as never, activeWords()).heading).toBe(
      "Afección eliminada: hubo un cambio",
    );
  });
});
