import { describe, expect, it } from "vitest";
import { isPartsOwn, partKind } from "./partWords";

const isMedicine = (word: string) => ["penicillin", "amoxicillin", "lisinopril"].includes(word.toLowerCase());

describe("a line that is known to be its part's own", () => {
  it.each([
    ["Allergies", "Penicillin (hives)"],
    ["Drug Allergies:", "Latex, peanuts - severe reaction"],
    ["Allergies", "ACE inhibitors: cough"],
    ["Allergies", "NKDA"],
    ["Conditions", "Hypertension"],
    ["Problem List", "Type 2 diabetes"],
    ["Medical History", "Chronic kidney disease stage 3"],
    ["Appointments", "Dr. Sam Example, January 5 at 10:00"],
    ["Upcoming appointments", "Jan 5 2027 cardiology follow-up"],
  ])("under %j: %j", (heading, line) => {
    expect(isPartsOwn(partKind(heading), line, isMedicine)).toBe(true);
  });

  it.each([
    ["Allergies", "Per sliding scale"],
    ["Allergies", "Penicillin 500 mg"],
    ["Allergies", "Penicillin, then stop"],
    ["Allergies", "With food"],
    ["Allergies", "Sam Example"],
    ["Conditions", "For high blood pressure"],
    ["Conditions", "Penicillin"],
    ["Appointments", "Monday at 9"],
    ["Appointments", "Dr. Example said to stop January 5"],
    ["Appointments", "January 5 half a tablet"],
    ["Insurance", "Hypertension"],
    ["Allergies", "- - -"],
  ])("not under %j: %j", (heading, line) => {
    expect(isPartsOwn(partKind(heading), line, isMedicine)).toBe(false);
  });
});
