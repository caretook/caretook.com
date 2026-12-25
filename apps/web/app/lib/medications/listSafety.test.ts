import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// Ordinary-looking typed lists on which a medicine that was stopped, replaced or said twice once opened ticked.
// A line is harmless only when every word of it is known to be: a heading that says more than "these are the
// medicines", a line under a part that lists none, a sentence about a medicine, a word between a name and its
// strength. Read with the names the app has. Every page is made up.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const target = medicationListTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const rowsOf = (...lines: string[]) =>
  target.readRows({ lines: lines.map((text) => ({ text })), barcodes: [] });
/** The names of the rows that would open ticked. */
const sure = (...lines: string[]) =>
  rowsOf(...lines)
    .filter(({ doubt }) => !doubt)
    .map(({ reading }) => reading.values.name ?? reading.values.nameRead);

const KEPT = ["Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily"];
const GONE = ["Atorvastatin 20 mg - 1 tablet at bedtime", "Glipizide 5 mg - 1 tablet daily"];
const THREE = [
  "Lisinopril 10 mg - 1 tablet daily",
  "Atorvastatin 20 mg - 1 tablet at bedtime",
  "Metformin 500 mg - 1 tablet twice daily",
];

describe("a heading that says more than that medicines follow", () => {
  it.each([
    "Medications ceased",
    "Meds she refuses",
    "Unused medications",
    "Medications to avoid",
    "Medications not needed",
    "Retired meds",
    "Medications withdrawn",
    "Meds cancelled",
    "Medications removed",
    "Medications removed from your list",
    "Meds we got rid of",
    "Medications taken away",
    "Meds thrown out",
    "Medications given up",
    "Medications he came off",
    "Meds no more",
    "Medications dropped",
    "Meds to quit",
    "Medications to skip",
    "Medications removed by Dr. Sato",
    "Meds NOT to give",
    "Medications you should NOT take",
    "Medications tapered",
    "Medicamentos retirados",
    "Medicamentos eliminados",
    "Medicamentos que ya no",
    "Deleted medications",
    "Medications declined",
    "Medications on pause",
    "Medications finished",
    "Prior medications",
    "Medications before admission",
    "Do not give these meds",
    "Meds he gave back",
    "Recalled medications",
    "Medications returned to pharmacy",
    "Meds in the bin",
    "Medications denied by insurance",
    "Cancelled prescriptions",
    "Medications never picked up",
    "Meds out of stock",
    "Prescriptions not filled",
  ])("ticks no medicine under %j", (heading) => {
    const ticked = sure("Continue taking these medications", ...KEPT, heading, ...GONE);
    expect(ticked).not.toContain("Atorvastatin");
    expect(ticked).not.toContain("Glipizide");
  });

  it.each(["Medications removed", "Medications to avoid", "Throw away", "Empty bottles to return"])(
    "ticks no medicine under %j at the top",
    (title) => {
      expect(sure(title, ...THREE)).toEqual([]);
    },
  );

  it.each([
    "Current medications",
    "Medications",
    "Medication list",
    "Your medications",
    "Home medications",
    "Active medications:",
    "My mother's medicines",
    "Lista de medicamentos",
  ])("keeps the ticks under a plain %j", (heading) => {
    expect(sure(heading, ...THREE)).toEqual(["Lisinopril", "Atorvastatin", "Metformin"]);
  });
});

describe("a line under a part that lists no medicines", () => {
  it.each([
    ["Medical history", "Came off the atorvastatin in June after muscle aches"],
    ["Recent visits", "11/3 Dr. Sato: no more metformin, kidneys"],
    ["Appointments", "12/1 cardiology: he took her off the top one"],
    ["Problems", "Muscle aches from the statin, no more of it"],
  ])("under %j, %j leaves no row ticked", (heading, line) => {
    expect(sure(...THREE, heading, line)).toEqual([]);
  });

  it("keeps the ticks past a part that speaks of no medicine", () => {
    expect(sure(...THREE, "Problems", "High blood pressure", "Type 2 diabetes")).toEqual([
      "Lisinopril",
      "Atorvastatin",
      "Metformin",
    ]);
  });
});

describe("a sentence about a medicine", () => {
  it.each([
    ["Now on losartan in place of the lisinopril", "Lisinopril"],
    ["Dr. Sato started losartan 50 mg daily, so no more lisinopril", "Lisinopril"],
  ])("%j leaves the medicine it replaces unticked", (line, replaced) => {
    expect(sure(...THREE, line)).not.toContain(replaced);
  });

  it.each([
    ["Warfarin 5 mg - 1 tablet daily", "She now takes Coumadin 2.5 mg daily", "Warfarin"],
    ["Atorvastatin 20 mg - 1 tablet at bedtime", "He is on Lipitor 40 mg daily", "Atorvastatin"],
    [
      "Metoprolol tartrate 25 mg - 1 tablet twice daily",
      "She takes metoprolol 50 mg once daily",
      "Metoprolol tartrate",
    ],
  ])("%j beside %j: the same medicine by another name is not ticked", (row, line, name) => {
    expect(
      sure(row, "Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily", line),
    ).not.toContain(name);
  });

  it("that denies a medicine no row has, and points at rows, holds them", () => {
    expect(sure(...THREE, "Never using Tylenol, it upsets the bottom two")).toEqual([]);
  });
});

describe("a word between a listed name and its strength", () => {
  it.each([
    "dropped",
    "cancelled",
    "gone",
    "nixed",
    "ceased",
    "retired",
    "removed",
    "binned",
    "XX",
    "NO",
    "prior",
  ])("'Warfarin %s 5 mg' is no sure row", (word) => {
    const rows = rowsOf(
      "Lisinopril 10 mg - 1 tablet daily",
      `Warfarin ${word} 5 mg - 1 tablet daily`,
      "Metformin 500 mg - 1 tablet twice daily",
    );
    const row = rows.find(({ reading }) =>
      /warfarin/i.test(`${reading.values.name} ${reading.values.nameRead}`),
    );
    expect(row?.doubt).toBeTruthy();
  });

  it("never hides a brand and its generic from each other", () => {
    expect(sure("Coumadin removed 5 mg - 1 tablet daily", "Warfarin 2.5 mg - 1 tablet daily")).toEqual([]);
  });
});

describe("one medicine on two rows", () => {
  // A mark between numbers is the dose: half a tablet is not one to two.
  it.each([
    ["1/2 tablet daily", "1-2 tablet daily"],
    ["1/2 tablet daily", "1 2 tablet daily"],
    ["0.5 tablet daily", "5 tablet daily"],
    ["1 tablet daily", "1 tablet daily?"],
  ])("that say %j and %j are never one row, and neither is sure", (one, other) => {
    const rows = rowsOf(
      "Lisinopril 10 mg - 1 tablet daily",
      `Warfarin 5 mg - ${one}`,
      `Warfarin 5 mg - ${other}`,
    );
    const warfarin = rows.filter(({ reading }) => reading.values.name === "Warfarin");
    expect(warfarin).toHaveLength(2);
    expect(warfarin.map(({ doubt }) => !!doubt)).toEqual([true, true]);
  });

  it("alike but for case and spaces are one row", () => {
    const rows = rowsOf(
      "Lisinopril 10 mg - 1 tablet daily",
      "Warfarin 5 mg - 1 tablet daily",
      "WARFARIN 5mg - 1 Tablet  Daily",
    );
    expect(rows.filter(({ reading }) => reading.values.name === "Warfarin")).toHaveLength(1);
  });
});

describe("a row parted in the wrong place", () => {
  it("'Warfarin - gone - 5 mg - 1 tablet daily' is no sure row", () => {
    expect(sure(THREE[0]!, "Warfarin - gone - 5 mg - 1 tablet daily", THREE[2]!)).not.toContain("Warfarin");
  });

  it("an insulin's mix and its dose are not one strength taken as read", () => {
    const rows = rowsOf(THREE[0]!, "Humalog Mix 75/25 - 20 units twice daily", THREE[2]!);
    const insulin = rows.find(({ source }) => source.includes("Humalog"));
    expect(insulin?.doubt).toBeTruthy();
  });
});

describe("a medicine by its usual short name", () => {
  it.each([
    ["HCTZ 25 mg - 1 tablet daily", "Hydrochlorothiazide 12.5 mg - 1 tablet daily"],
    ["ASA 325 mg - 1 tablet daily", "Aspirin 81 mg - 1 tablet daily"],
    ["APAP 500 mg - 2 tablets as needed", "Tylenol 650 mg - 1 tablet as needed"],
  ])("%j beside %j is one medicine said twice: neither is sure", (short, full) => {
    expect(sure(short, "Atorvastatin 20 mg - 1 tablet at bedtime", full)).toEqual(["Atorvastatin"]);
  });

  // The page may have moved the person from the part to the combination: which is taken?
  it.each([
    [
      "Olmesartan-HCTZ 40/25 mg tablet - 1 tablet every morning",
      "Olmesartan 20 mg tablet - 1 tablet every morning",
    ],
    [
      "Empagliflozin-linagliptin 25/5 mg - 1 tablet every morning",
      "Empagliflozin 10 mg - 1 tablet every morning",
    ],
    ["Spironolactone-HCTZ 25/25 mg - 1 tablet every morning", "Spironolactone 50 mg - 1 tablet daily"],
    ["Micardis HCT 80/25 mg - 1 tablet daily", "Telmisartan 40 mg - 1 tablet daily"],
    ["Micardis HCT 80/25 mg - 1 tablet daily", "Hydrochlorothiazide 12.5 mg - 1 tablet daily"],
  ])("%j beside the part printed first, or a brand beside any part, leaves neither sure", (both, part) => {
    expect(sure(both, "Atorvastatin 20 mg - 1 tablet at bedtime", part)).toEqual(["Atorvastatin"]);
  });

  it("a combination beside a later part of its printed name is two medicines, and both may tick", () => {
    expect(
      sure(
        "Hydrocodone-acetaminophen 5-325 mg - 1 tablet every 6 hours as needed",
        "Acetaminophen 500 mg - 2 tablets as needed",
      ),
    ).toHaveLength(2);
  });
});

describe("a title that names a place or a person", () => {
  // Where it is from, whose it is and when: none of it says anything of a row.
  it.each([
    "MAPLE EXAMPLE PHARMACY",
    "Example Rheumatology",
    "Visit summary for Sam Sample",
    "Printed for Jordan Testerly",
    "Pill calendar for S. Sample",
    "Prescription profile for AVERY SAMPLEWOOD",
    "Patient: R. Okonjo",
    "12 Sample Lane, Faketown",
    "ALDERWOOD RX #114",
    "Grandpa's pills (updated after Thanksgiving)",
    "moms meds",
  ])("keeps the ticks under %j", (title) => {
    expect(sure(title, ...THREE)).toHaveLength(3);
  });

  // A capital, a place's word or a name's place makes no word of change a name.
  it.each([
    "Medications for Disposal",
    "MEDICATIONS FOR DISPOSAL",
    "Medications - Discontinued",
    "MEDICATIONS REMOVED - EXAMPLE PHARMACY",
    "Returned to Example Pharmacy",
    "Take back to the pharmacy",
    "Expired - Example Clinic",
    "for the trash",
    "Pills for Safe Disposal",
    "Not Taking - Sam Sample",
    "Medications - Safe Disposal",
    "Medications: Old Bottles",
  ])("ticks nothing under %j", (title) => {
    expect(sure(title, ...THREE)).toEqual([]);
  });
});
