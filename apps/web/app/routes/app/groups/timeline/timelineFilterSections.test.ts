import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  KIND_SECTION,
  LOGGED_BY_SECTION,
  readChoices,
  SYMPTOM_SECTION,
  WHEN_SECTION,
} from "~/lib/timeline/timelineFilterSet";
import { TIMELINE_KINDS } from "~/lib/timeline/timelineFilters";

import {
  timelineAnyLabels,
  timelineFilterSections,
  type TimelineSectionData,
} from "./timelineFilterSections";

const NAUSEA = "3F2A1B4C-5D6E-4F70-8A91-B2C3D4E5F601";
const GONE = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const data = (symptomTypes: TimelineSectionData["symptomTypes"]): TimelineSectionData => ({
  vitalTypes: [],
  symptomTypes,
  periods: [],
  members: [],
  names: [],
  tags: [],
});

/** The Symptom options under Kind's Symptoms, and which of them the state has on. */
const symptomOptions = (sectionData: TimelineSectionData, search: string) => {
  const state = readChoices(search);
  const kind = timelineFilterSections(sectionData, state).find((s) => s.id === KIND_SECTION);
  const options = kind?.options.find((o) => o.id === "symptom")?.sub?.options ?? [];
  const on = state.chosen[SYMPTOM_SECTION] ?? [];
  return options.map((o) => ({ id: o.id, label: o.label, on: on.includes(o.id) }));
};

describe("timelineFilterSections: symptom types", () => {
  it("keeps a chosen symptom type gone from the catalog as an option that is on", () => {
    const options = symptomOptions(data([]), `?kind=symptom&symptom=${GONE}`);
    expect(options.map(({ id, on }) => ({ id, on }))).toEqual([{ id: GONE, on: true }]);
    expect(options[0]?.label).toBeTruthy();
  });

  it("keeps a chosen, unused symptom type whose catalog id is mixed case, on and listed once", () => {
    const options = symptomOptions(
      data([{ id: NAUSEA, name: "Nausea", used: 0 }]),
      `?kind=symptom&symptom=${NAUSEA}`,
    );
    expect(options).toEqual([{ id: NAUSEA.toLowerCase(), label: "Nausea", on: true }]);
  });
});

describe("timelineFilterSections: Spanish", () => {
  const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es");
  const sections = timelineFilterSections(
    { ...data([]), vitalTypes: ["heartRate"], tags: [{ id: "t1", name: "Rehab" }] },
    readChoices(""),
    null,
    spanish,
  );

  it("names the sections and their choices in Spanish", () => {
    expect(sections.map((s) => s.title)).toEqual([
      "Tipo de registro",
      "Cuándo",
      "Registrado por",
      "Participa",
      "Etiqueta",
    ]);
    const when = sections.find((s) => s.id === WHEN_SECTION);
    expect(when?.options.map((o) => o.label)).toEqual([
      "Últimos 7 días",
      "Últimos 30 días",
      "Últimos 3 meses",
      "Fechas personalizadas",
    ]);
    const kind = sections.find((s) => s.id === KIND_SECTION)?.options;
    expect(kind?.find((o) => o.id === "note")?.label).toBe("Notas");
    expect(kind?.find((o) => o.id === "vital")?.sub?.options.map((o) => o.label)).toEqual([
      "Frecuencia cardíaca",
    ]);
  });

  it("says who a person no longer in the group was, and which choices fold to what", () => {
    const state = readChoices(`?author=${GONE}`);
    const logged = timelineFilterSections(data([]), state, null, spanish).find(
      (s) => s.id === LOGGED_BY_SECTION,
    );
    expect(logged?.options.map((o) => o.label)).toEqual(["Exmiembro"]);
    expect(timelineAnyLabels(spanish)[KIND_SECTION]).toBe("Todos los tipos");
  });
});

describe.each(["nutrition", "labResults"] as const)(
  "timelineFilterSections: the %s kind, shown once used",
  (used) => {
    const others = TIMELINE_KINDS.filter((kind) => kind !== "nutrition" && kind !== "labResults");
    /** The Kind options with Kind's choices as `filterChoices` gives them (the always-shown kinds, plus `inUse`). */
    const kindIds = (search: string, inUse: readonly string[]) =>
      timelineFilterSections(data([]), readChoices(search), {
        [KIND_SECTION]: new Set([...others, ...inUse]),
      })
        .find((s) => s.id === KIND_SECTION)
        ?.options.map((o) => o.id);

    it("is a Timeline kind, so the Timeline lists its entries", () => {
      expect(TIMELINE_KINDS).toContain(used);
    });

    it("shows its chip while the group has such an entry, and hides it without one", () => {
      expect(kindIds("", [used])).toContain(used);
      expect(kindIds("", [])).toEqual(others);
    });

    it("reads ?kind= back as its chip, on, even with no entries", () => {
      const state = readChoices(`?kind=${used}`);
      expect(state.chosen[KIND_SECTION]).toEqual([used]);
      expect(kindIds(`?kind=${used}`, [])).toContain(used);
    });
  },
);
