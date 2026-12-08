import { describe, expect, it } from "vitest";
import { KIND_SECTION, readChoices, SYMPTOM_SECTION } from "~/lib/timeline/timelineFilterSet";

import { timelineFilterSections, type TimelineSectionData } from "./timelineFilterSections";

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
