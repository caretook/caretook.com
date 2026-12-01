import { CARE_PERIOD_TYPES } from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../i18n/language";
import { deleteConfirmText, neighbourLabel } from "../../routes/app/groups/period/periodPage";
import {
  currentLineText,
  lengthText,
  markerSentence,
  markerText,
  periodTitle,
  periodTypeText,
  untilText,
} from "./periodDisplay";
import { suggestionText } from "./periodSuggestionText";
import { placeChipLabel, placeOptions } from "./periodPlaces";
import { duringChipName, duringText, periodDates, periodWhere } from "./periodSearch";
import { periodSpans } from "@caretook/data/domain";

// Care periods' sentences in Spanish, as the screens ask for them (the language in use), and back in English.

const LA = "America/Los_Angeles";
const NOW = new Date("2026-11-19T20:00:00.000Z");
const period = (id: string, type: string, startedAt: string) => ({
  id,
  type,
  label: null,
  dateOnly: false,
  startedAt,
  createdAt: startedAt,
  deletedAt: null,
});
const spans = periodSpans([
  period("rehab", "rehab", "2026-11-02T17:00:00.000Z"),
  period("home", "home", "2026-11-12T22:20:00.000Z"),
]);
const rehab = spans[0]!;
const home = spans[1]!;

beforeEach(async () => {
  await applyLanguage("es");
});
afterEach(() => applyLanguage("en"));

describe("care periods in Spanish", () => {
  it("name and place a period, its own label as written", () => {
    expect(periodTitle({ type: "rehab", label: "Oak Hills" })).toBe("Rehabilitación · Oak Hills");
    expect(periodTitle({ type: "other", label: "Daughter's house" })).toBe("Daughter's house");
    expect(currentLineText({ type: "hospital", label: null }, { placeName: "Mercy", day: 4 })).toBe(
      "En el hospital · Mercy · día 4",
    );
    expect(periodTypeText("spaceStation")).toBe("Otro");
  });

  it("say how long, and until when", () => {
    expect([0, 1, 13, 14, 60, 800].map((days) => lengthText(days))).toEqual([
      "Menos de un día",
      "1 día",
      "13 días",
      "2 semanas",
      "2 meses",
      "2 años",
    ]);
    expect(untilText(home.startsAt, LA, NOW)).toBe("hasta el 12 nov");
    expect(untilText(null, LA, NOW)).toBe("ahora");
  });

  it("write a marker, shown and spoken, and where its place is known", () => {
    const marker = { from: rehab.period, to: home.period, placeName: "Mercy" };
    expect(markerText(marker, LA)).toBe("Rehabilitación → Casa · Mercy · 14:20");
    expect(markerSentence(marker, LA)).toBe("Cambio de Rehabilitación a Casa, Mercy, a las 14:20");
    expect(markerSentence({ from: null, to: { ...home.period, dateOnly: true } }, LA)).toBe("Inicio: Casa");
  });

  it("offer a period of every type", () => {
    for (const type of CARE_PERIOD_TYPES) expect(suggestionText(type)).toMatch(/^¿Iniciar un período en /);
  });

  it("write the page's sentences", () => {
    expect(deleteConfirmText({ previous: rehab, next: home }, LA, NOW)).toBe(
      "Rehabilitación continuará hasta el 12 nov, 14:20.",
    );
    expect(neighbourLabel("next", home, LA, NOW)).toBe("Período siguiente: Casa, 12 nov, 14:20 – ahora");
  });

  it("write the search's choices", () => {
    const choice = {
      id: "rehab",
      name: periodWhere({ ...rehab.period, placeName: "Oak Hills" }),
      dates: periodDates(home, LA, NOW),
      range: { from: rehab.startsAt, to: null },
    };
    expect(duringText(choice)).toBe("Durante Rehabilitación en Oak Hills");
    expect(duringChipName(choice)).toBe(
      "Durante Rehabilitación en Oak Hills, 12 nov – ahora: buscar en todas las fechas",
    );
  });

  it("say what a place is", () => {
    const place = {
      id: "p",
      type: "practice" as const,
      name: "Mercy",
      specialty: null,
      practiceId: null,
      status: "past" as const,
      isPrimary: false,
      deletedAt: null,
    };
    expect(placeOptions([place], "")[0]?.description).toBe("Consultorio · Anterior");
    expect(placeChipLabel("", { deleted: true })).toBe("Lugar eliminado");
  });

  it("are English for a caller that asks for it", () => {
    expect(periodTitle({ type: "rehab", label: null }, "en")).toBe("Rehab");
    expect(lengthText(1, "en")).toBe("1 day");
  });
});
