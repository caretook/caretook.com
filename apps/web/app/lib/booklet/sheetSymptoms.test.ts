import { describe, expect, it } from "vitest";
import { painRow, sheetSymptoms } from "./sheetSymptoms";

const DRAWN = ["Dizziness", "Nausea", "Shortness of breath", "Swelling"] as const;
const drawn = DRAWN.map((name) => ({ name, catalog: name }));
const names = (...args: Parameters<typeof sheetSymptoms>) => sheetSymptoms(...args).map(({ name }) => name);
const type = (name: string, archived = false) => ({ id: name, name, archived });
const logged = (typeId: string, count: number, latest = "2027-06-01T12:00:00") => ({ typeId, count, latest });

describe("sheetSymptoms", () => {
  it("prints the four most-logged, most first; a tie to the one logged latest, then A to Z", () => {
    const catalog = ["Cough", "Rash", "Itching", "Fever", "Chills"];
    expect(
      names(
        [
          logged("Cough", 1, "2027-06-08T12:00:00"),
          logged("Rash", 3),
          logged("Itching", 3),
          logged("Fever", 3, "2027-06-02T12:00:00"),
          logged("Chills", 9),
        ],
        catalog.map((name) => type(name)),
        drawn,
      ),
    ).toEqual(["Chills", "Fever", "Itching", "Rash"]);
  });

  it("leaves out pain, an archived symptom and one the catalog doesn't have", () => {
    expect(
      names(
        [logged("PAIN", 9), logged("Old rash", 8), logged("gone", 7), logged("Cough", 1)],
        [type("PAIN"), type("Old rash", true), type("Cough")],
        drawn,
      ),
    ).toEqual(["Cough", "Dizziness", "Nausea", "Shortness of breath"]);
  });

  it("fills up with the drawn ones not already there", () => {
    expect(names([logged("nausea", 2), logged("Cough", 1)], [type("nausea"), type("Cough")], drawn)).toEqual([
      "nausea",
      "Cough",
      "Dizziness",
      "Shortness of breath",
    ]);
    expect(names([], [type("Cough")], drawn)).toEqual(DRAWN);
  });

  const SPANISH = ["Mareo", "Náuseas", "Falta de aire", "Hinchazón"];
  const inSpanish = DRAWN.map((catalog, i) => ({ name: SPANISH[i]!, catalog }));
  it("gives each its catalog row, a drawn one by its English name whatever the sheet's language, and null when the group has none", () => {
    const catalog = [type("nausea"), type("Dizziness", true), type("Swelling")];
    expect(sheetSymptoms([], catalog, inSpanish)).toEqual([
      { typeId: "Dizziness", name: "Mareo" },
      { typeId: "nausea", name: "Náuseas" },
      { typeId: null, name: "Falta de aire" },
      { typeId: "Swelling", name: "Hinchazón" },
    ]);
    expect(painRow([...catalog, type("Pain")])).toBe("Pain");
    expect(painRow(catalog)).toBeNull();
  });

  it("prints a logged symptom once, never again under its name in the sheet's language", () => {
    expect(names([logged("nausea", 2)], [type("nausea")], inSpanish)).toEqual([
      "nausea",
      "Mareo",
      "Falta de aire",
      "Hinchazón",
    ]);
  });
});
