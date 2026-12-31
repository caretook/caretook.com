import type { ScannedMedication } from "@caretook/data/domain";

import { medicationContentZSchema } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  acceptListed,
  fitListed,
  isMedicationHere,
  listedMedicationInput,
  sameMedication,
  strengthKey,
} from "./scannedMedications";

const CURRENT = [
  { name: "Lisinopril", strength: "10 mg" },
  { name: "Aspirin", strength: null },
];
const scanned = (more: Partial<ScannedMedication> = {}): ScannedMedication => ({
  name: "Warfarin",
  nameRead: null,
  strength: "5 mg",
  form: "tablet",
  directions: "Take 1 tablet every evening",
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: null,
  schedule: { type: "scheduled", slots: [{ time: "20:00" }] },
  prescriberName: null,
  pharmacyName: null,
  ...more,
});

describe("isMedicationHere", () => {
  it("finds the same name and strength however they are written", () => {
    expect(isMedicationHere({ name: "LISINOPRIL", strength: "10mg" }, CURRENT)).toBe("here");
    expect(isMedicationHere({ name: " lisinopril ", strength: "10 MG" }, CURRENT)).toBe("here");
  });
  it("says another strength of the same name is another, never the same", () => {
    expect(isMedicationHere({ name: "Lisinopril", strength: "20 mg" }, CURRENT)).toBe("other");
    expect(isMedicationHere({ name: "Lisinopril", strength: "1.0 mg" }, CURRENT)).toBe("other");
  });
  it("takes a name as here when either side says no strength", () => {
    expect(isMedicationHere({ name: "Lisinopril" }, CURRENT)).toBe("here");
    expect(isMedicationHere({ name: "Aspirin", strength: "81 mg" }, CURRENT)).toBe("here");
  });
  it("finds a medicine kept with its brands by either name, never by another brand or release", () => {
    const kept = [
      { name: "Lisinopril (Zestril, Prinivil)", strength: "10 mg" },
      { name: "Insulin (Lantus)", strength: null },
      { name: "Metoprolol (extended release)", strength: "50 mg" },
      { name: "Glucophage", strength: "500 mg" },
      { name: "Bupropion (Wellbutrin XL)", strength: "150 mg" },
      { name: "Diltiazem (Cardizem, extended-release tablets)", strength: "120 mg" },
    ];
    const here = (name: string, strength?: string) => isMedicationHere({ name, strength }, kept);
    expect(here("Lisinopril", "10 mg")).toBe("here");
    expect(here("prinivil", "10 mg")).toBe("here");
    expect(here("Lisinopril (Zestril)", "10 mg")).toBe("here");
    expect(here("Lisinopril", "20 mg")).toBe("other");
    expect(here("Metformin (Glucophage)", "500 mg")).toBe("here");
    expect(here("Insulin (Humalog)")).toBe(false);
    // Something more in the brackets is no brand: another medicine than the plain one.
    expect(here("Lisinopril (with Hydrochlorothiazide)", "10 mg")).toBe(false);
    expect(here("Metformin (con sitagliptina)", "500 mg")).toBe(false);
    expect(here("Lisinopril (w/ HCTZ)", "10 mg")).toBe(false);
    expect(here("Metoprolol", "50 mg")).toBe(false);
    expect(here("Wellbutrin XL", "150 mg")).toBe("here");
    expect(here("Bupropion", "150 mg")).toBe(false);
    expect(here("Wellbutrin", "150 mg")).toBe(false);
    expect(here("Cardizem", "120 mg")).toBe(false);
    expect(here("Diltiazem", "120 mg")).toBe(false);
  });
  it.each(["extended release oral capsule", "ER once daily", "24hr ER", "EC film-coated"])(
    "takes the plain brand as another medicine than one kept with it as %s",
    (release) => {
      const kept = [{ name: `Diltiazem (Cardizem, ${release})`, strength: "120 mg" }];
      expect(isMedicationHere({ name: "Cardizem", strength: "120 mg" }, kept)).toBe(false);
    },
  );
  it("weighs a medicine's named ingredients' strengths as a label prints them", () => {
    const kept = (...strengths: string[]) => [
      {
        name: "Example Relief",
        strength: null,
        ingredients: { lines: strengths.map((strength, i) => ({ name: `ingredient ${i}`, strength })) },
      },
    ];
    const here = (strength: string, current: ReturnType<typeof kept>) =>
      isMedicationHere({ name: "Example Relief", strength }, current);
    expect(here("325 mg", kept("325 mg"))).toBe("here");
    expect(here("500 mg", kept("325 mg"))).toBe("other");
    expect(here("3-111 mg", kept("3 mg", "111 mg"))).toBe("here");
    expect(here("4-111 mg", kept("3 mg", "111 mg"))).toBe("other");
  });
  it("finds nothing for another name, or none", () => {
    expect(isMedicationHere({ name: "Lisinopril HCTZ", strength: "10 mg" }, CURRENT)).toBe(false);
    expect(isMedicationHere({ strength: "10 mg" }, CURRENT)).toBe(false);
  });
});

describe("a list's rows", () => {
  it("are one medicine by name and strength, and a nameless row is nobody's twin", () => {
    expect(sameMedication({ name: "Warfarin", strength: "5 mg" })).toBe(
      sameMedication({ name: "warfarin", strength: "5MG" }),
    );
    expect(sameMedication({ name: "Warfarin", strength: "2 mg" })).not.toBe(
      sameMedication({ name: "Warfarin", strength: "5 mg" }),
    );
    expect(sameMedication({ strength: "5 mg" })).toBe("");
  });

  it("lose a value too long for its field, which is then unsure, never cut", () => {
    const long = "x".repeat(61);
    const [row] = fitListed([
      { reading: { values: { name: "Warfarin", strength: long }, unsure: [] }, source: "Warfarin" },
    ]);
    expect(row?.reading).toEqual({ values: { name: "Warfarin" }, unsure: ["strength"] });
    expect(acceptListed("strength", long)).toHaveLength(60);
    expect(acceptListed("form", "lozenge-ish")).toBe("");
    expect(acceptListed("form", "tablet")).toBe("tablet");
  });
});

describe("listedMedicationInput", () => {
  it("tells a decimal comma from a thousands one", () => {
    expect(strengthKey("2,5 mg")).toBe(strengthKey("2.5 mg"));
    expect(strengthKey("2,5 mg")).not.toBe(strengthKey("25 mg"));
    expect(strengthKey("1,000 mcg")).toBe(strengthKey("1000 mcg"));
    expect(strengthKey("1,000,000 IU")).toBe(strengthKey("1000000 IU"));
    expect(strengthKey("0,125 mg")).toBe(strengthKey("0.125 mg"));
  });
  it("saves a row with the type its draft guessed, or none, and the schedule its directions gave, or unknown", () => {
    expect(listedMedicationInput(scanned({ type: "supplement" }), false).type).toBe("supplement");
    expect(medicationContentZSchema.parse(listedMedicationInput(scanned(), false))).toMatchObject({
      name: "Warfarin",
      ingredients: { lines: [{ strength: "5 mg" }] },
      form: "tablet",
      type: null,
      status: "current",
      schedule: { type: "scheduled" },
    });
    expect(listedMedicationInput(scanned({ schedule: null }), false).schedule).toEqual({ type: "unknown" });
  });
  it("saves what the page says it is for as the medication's reason, and none where it says none", () => {
    expect(
      medicationContentZSchema.parse(listedMedicationInput(scanned({ reason: "Blood pressure" }), false)),
    ).toMatchObject({ reason: "Blood pressure" });
    expect(medicationContentZSchema.parse(listedMedicationInput(scanned(), false)).reason ?? null).toBeNull();
    expect(acceptListed("reason", "x".repeat(400))).toHaveLength(300);
  });
  it("saves a row the page calls stopped as stopped, with no schedule to follow", () => {
    expect(medicationContentZSchema.parse(listedMedicationInput(scanned(), true))).toMatchObject({
      status: "discontinued",
      stopReason: "other",
      stoppedOn: null,
      schedule: { type: "unknown" },
    });
  });
});
