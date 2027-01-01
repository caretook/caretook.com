import { describe, expect, it } from "vitest";
import { sheetSymptoms } from "./sheetSymptoms";

const DRAWN = ["Dizziness", "Nausea", "Shortness of breath", "Swelling"];
const type = (name: string, archived = false) => ({ id: name, name, archived });
const logged = (typeId: string, count: number, latest = "2027-06-01T12:00:00") => ({ typeId, count, latest });

describe("sheetSymptoms", () => {
  it("prints the four most-logged, most first; a tie to the one logged latest, then A to Z", () => {
    const names = ["Cough", "Rash", "Itching", "Fever", "Chills"];
    expect(
      sheetSymptoms(
        [
          logged("Cough", 1, "2027-06-08T12:00:00"),
          logged("Rash", 3),
          logged("Itching", 3),
          logged("Fever", 3, "2027-06-02T12:00:00"),
          logged("Chills", 9),
        ],
        names.map((name) => type(name)),
        DRAWN,
      ),
    ).toEqual(["Chills", "Fever", "Itching", "Rash"]);
  });

  it("leaves out pain, an archived symptom and one the catalog doesn't have", () => {
    expect(
      sheetSymptoms(
        [logged("PAIN", 9), logged("Old rash", 8), logged("gone", 7), logged("Cough", 1)],
        [type("PAIN"), type("Old rash", true), type("Cough")],
        DRAWN,
      ),
    ).toEqual(["Cough", "Dizziness", "Nausea", "Shortness of breath"]);
  });

  it("fills up with the drawn ones not already there", () => {
    expect(
      sheetSymptoms([logged("nausea", 2), logged("Cough", 1)], [type("nausea"), type("Cough")], DRAWN),
    ).toEqual(["nausea", "Cough", "Dizziness", "Shortness of breath"]);
    expect(sheetSymptoms([], [type("Cough")], DRAWN)).toEqual(DRAWN);
  });
});
