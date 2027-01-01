import type { SheetChoice } from "@caretook/data/schema";
import type { ChoiceSymptom } from "./sheetChoice";

import { VITAL_TYPES } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { chosenSet, readChoice, standardSet } from "./sheetChoice";

const row = (id: string, name: string, more: Partial<ChoiceSymptom> = {}): ChoiceSymptom => ({
  id,
  name,
  archived: 0,
  replacedById: null,
  ...more,
});
const CATALOG = [
  row("c", "Cough"),
  row("f", "Fever", { archived: 1 }),
  row("h", "Hacking cough", { archived: 1, replacedById: "c" }),
  row("p", "Pain"),
  row("r", "Rash"),
];
const standard = standardSet([{ typeId: null, name: "Nausea" }]);
const shown = (choice: SheetChoice | null, catalog = CATALOG) => chosenSet({ choice, catalog, standard });
const choice = (v: Partial<SheetChoice>): SheetChoice => ({ pain: false, symptoms: [], vitals: [], ...v });
const names = (set: ReturnType<typeof shown>) => set.symptoms.map(({ name }) => name);

describe("what the group's sheet shows", () => {
  it("is the standard sheet until someone chooses", () => {
    expect(shown(null)).toBe(standard);
  });

  it("is the symptoms and vitals chosen, in the app's order whatever order they were saved in", () => {
    const set = shown(choice({ symptoms: ["R", "c"], vitals: ["sleep", "bloodPressure"] }));
    expect(names(set)).toEqual(["Cough", "Rash"]);
    expect(set).toMatchObject({ standard: false, pain: false, vitals: ["bloodPressure", "sleep"] });
  });

  it("has a merged symptom as the one it became, once; none archived since, unknown, or pain's own", () => {
    expect(names(shown(choice({ symptoms: ["h", "c", "f", "p", "gone"] })))).toEqual(["Cough"]);
  });

  it("may be nothing at all", () => {
    expect(shown(choice({}))).toEqual({ standard: false, pain: false, symptoms: [], vitals: [] });
  });

  it("is the standard sheet for more than a sheet has room for", () => {
    const many = Array.from({ length: 7 }, (_, n) => row(`s${n}`, `Symptom ${n}`));
    const symptoms = many.map(({ id }) => id);
    expect(shown(choice({ symptoms, vitals: [...VITAL_TYPES] }), many)).toBe(standard);
    expect(
      shown(choice({ symptoms: symptoms.slice(1), vitals: [...VITAL_TYPES], pain: true }), many),
    ).not.toBe(standard);
  });
});

describe("a saved choice", () => {
  it("is read without what this app doesn't know", () => {
    const json = JSON.stringify({
      pain: true,
      symptoms: ["c", 4],
      vitals: ["sleep", "gripStrength"],
      tags: [],
    });
    expect(readChoice(json)).toEqual({ pain: true, symptoms: ["c"], vitals: ["sleep"] });
  });

  it("is none when it is no choice", () => {
    for (const json of [null, "", "null", "[]", "{", '{"pain":true}', '{"pain":1,"symptoms":[],"vitals":[]}'])
      expect(readChoice(json)).toBeNull();
  });
});
