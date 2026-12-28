import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  medicationTarget,
  nearDrug,
  nearestDrugs,
  weighLabel,
  weighList,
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
const reads = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
};
const target = medicationListTarget(reads);
/** The reader that asks the list's one question. */
const asking = medicationListTarget({ ...reads, ask: true });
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
  // One rule holds them all (every word known), so one heading a reason, not one a word.
  it.each([
    "Medications ceased",
    "Medications to avoid",
    "Meds we got rid of",
    "Medications he came off",
    "Medications removed by Dr. Sato",
    "Meds NOT to give",
    "Medicamentos retirados",
    "Medicamentos que ya no",
    "Medications on pause",
    "Prior medications",
    "Medications before admission",
    "Do not give these meds",
    "Medications returned to pharmacy",
    "Meds in the bin",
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
  // Whose it is in a family's word says nothing of a row.
  it.each(["moms meds", "Dad's medications", "Medication list"])("keeps the ticks under %j", (title) => {
    expect(sure(title, ...THREE)).toHaveLength(3);
  });

  // A capital, a place's word or a name's place makes no word a name: unknown means the page waits.
  it.each([
    "Medications for Disposal",
    "MEDICATIONS FOR DISPOSAL",
    "Medications - Discontinued",
    "MEDICATIONS REMOVED - EXAMPLE PHARMACY",
    "Returned to Example Pharmacy",
    "Take back to the pharmacy",
    "for the trash",
    "Not Taking - Sam Sample",
    "Medications: Old Bottles",
    "Prior Home Medications",
    "Pre-Admission Home Medications",
    "Unused Drugs",
    "Failed Medical Prescriptions",
    "Medications Refused Hospice",
    "Medications Patient Refused",
    "Meds Dr. Patel Cancelled",
    "Paciente Rechaza medicamentos",
    "Medications before Surgery",
    "Medications until today",
    "Meds since Stroke",
    "Meds Mom's Doctor Nixed",
    "VOID RX #4410231",
    "RETURNED TO STOCK RX #114",
    "Discard Meds 12 Example St",
    "Mom's meds for Disposal",
    "Lista de medicamentos para Devolver",
    "Prepared for Disposal",
    "Patient: Deceased",
    "Before Surgery",
    "RETURN PHARMACY",
  ])("ticks nothing under %j", (title) => {
    expect(sure(title, ...THREE)).toEqual([]);
  });

  // A title that says when is written into no row: a row under it ticks only where its own directions say so,
  // and stands as printed.
  it.each([
    ["Weekly medications", "weekly"],
    ["PRN medications", "as needed"],
    ["Medications to take as needed", "as needed"],
  ])("under %j a row ticks only where it says so itself", (title, words) => {
    const rows = rowsOf(title, ...THREE);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    for (const { reading } of rows) expect(reading.values.directions ?? "").not.toContain(words);
    const own = rowsOf(title, `Lisinopril 10 mg - 1 tablet ${words}`);
    expect(own.map(({ reading, doubt }) => [reading.values.directions, doubt])).toEqual([
      [`1 tablet ${words}`, undefined],
    ]);
  });

  it("ticks nothing under a heading that says more between the rows", () => {
    expect(sure("Discharge Medications", ...KEPT, "Prior Home Medications", ...GONE)).toEqual([]);
  });
});

describe("a row whose own words say it isn't taken so, or no longer", () => {
  it.each([
    "Atorvastatin 20 mg - 1 tablet at bedtime - NO",
    "Atorvastatina 20 mg - 1 tableta al acostarse - NO TOMAR",
    "Atorvastatina 20 mg - no usar",
    "Ibuprofeno 600 mg - sin usar",
    "Ibuprofen 600 mg - 1 tablet every 8 hours as needed - AVOID",
    "Atorvastatin 20 mg - avoid for now",
    "Ibuprofen 600 mg - not to use",
    "Atorvastatin 20 mg - not at this time",
    "Atorvastatin 20 mg -> 40 mg - 1 tablet at bedtime",
    "Warfarin 5 mg -> 2.5 mg daily",
    "Atorvastatin 40 mg 20 mg - 1 tablet at bedtime",
    "Warfarin 5 mg - 1 tablet daily -> 1/2 tablet daily",
    "Warfarin 5 mg - 1 tablet daily, now 1/2 tablet daily",
    "Atorvastatin 20 mg - 1 tablet at bedtime until 6/1/2026",
    "Atorvastatin 20 mg - 1 tablet at bedtime until 2024",
    "Atorvastatina 20 mg - 1 tableta al acostarse hasta 1/6/2026",
    "Tylenol #3 300-30 mg - 1 tablet every 6 hours as needed",
    "Metformin 500 mg #2 tablets twice daily",
    "Prednisone 10 mg #4 daily",
    "Warfarin 5 mg - 0 tablets at bedtime",
    "Atorvastatina 20 mg - 0 tabletas",
    "Warfarin 5 mg - 1 tablet daily 1/2 tablet daily",
    "Warfarin 5 mg - 1 tablet daily, 2.5 mg",
    "Atorvastatin 20 mg - 1 tablet at bedtime - 40 mg",
    "Atorvastatin 20 mg - 1 tablet at bedtime 2 tablets",
    "Simvastatin 20 mg - take 1 tablet once daily Twice daily",
    "Albuterol 90 mcg - 1 puff 2 puffs every 4 hours as needed",
    "Lisinopril 20 mg - 1 tablet every 8 hours every 12 hours",
    "Warfarin 5 mg - 1 tablet daily BID",
  ])("%j is no sure row", (line) => {
    const rows = rowsOf("Lisinopril 10 mg - 1 tablet daily", line, "Metformin 850 mg - 1 tablet twice daily");
    expect(rows.find(({ source }) => source.includes(line))?.doubt).toBeTruthy();
  });

  it.each([
    ["Allergies: NKDA", "Warfarin now 2.5 mg"],
    ["Allergies: Warfarin (rash)"],
    ["Allergic to warfarin"],
    ["Alergias: warfarina"],
    ["Allergies: Warfarine"],
  ])("a line under allergies that speaks of a row leaves it unticked: %j", (...under) => {
    expect(sure(THREE[0]!, "Warfarin 5 mg - 1 tablet daily", THREE[2]!, ...under)).not.toContain("Warfarin");
  });

  it("an allergy to what no row holds keeps the ticks", () => {
    expect(sure(...THREE, "Allergies: Penicillin (hives)")).toHaveLength(3);
  });

  // An allergy to a kind of medicine, or to one part of a combination (B-3784).
  it.each([
    ["Allergies: statins", "Atorvastatin 20 mg - 1 tablet at bedtime"],
    ["Allergies: ACE inhibitors (cough)", "Lisinopril 10 mg - 1 tablet daily"],
    ["Allergies: ARBs", "Losartan-hydrochlorothiazide 50-12.5 mg - 1 tablet daily"],
    ["Allergies: Penicillin", "Amoxicillin 500 mg - 1 capsule three times daily"],
    ["Allergies: Sulfa", "Sulfamethoxazole-trimethoprim 800-160 mg - 1 tablet twice daily"],
    ["Allergies: NSAIDs", "Naproxen 500 mg - 1 tablet twice daily"],
    ["Allergies: opioids", "Tramadol 50 mg - 1 tablet every 6 hours as needed"],
    ["Allergies: cephalosporins", "Cephalexin 500 mg - 1 capsule twice daily"],
    ["Allergies: sulfonylureas", "Glipizide 5 mg - 1 tablet daily"],
    ["Allergies: acetaminophen", "Hydrocodone-acetaminophen 5-325 mg - 1 tablet every 6 hours as needed"],
  ])("%j leaves unticked %j", (allergy, line) => {
    const plain = ["Metformin 500 mg - 1 tablet twice daily", line];
    expect(sure(...plain)).toHaveLength(2);
    // That row alone waits, the line shown with it: no other row, and no row of the line's own.
    expect(sure(...plain, allergy)).toEqual(["Metformin"]);
    const rows = rowsOf(...plain, allergy);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.source).toContain(allergy);
  });

  it("waits where the allergen is said as a label, and gives it no row of its own", () => {
    const plain = [
      "Metformin 500 mg - 1 tablet twice daily",
      "Lisinopril-hydrochlorothiazide 20-12.5 mg - 1 tablet daily",
      "Atorvastatin 20 mg - 1 tablet at bedtime",
    ];
    const rows = rowsOf(...plain, "Allergy: hydrochlorothiazide");
    expect(rows.map((row) => row.doubt)).toEqual([undefined, "unsure", undefined]);
  });

  // One part of a combination under the allergies' heading, on the medicine's own page and on the next.
  const COMBINED: [row: string, ...under: string[]][] = [
    ["Acetaminophen-Codeine 300-30 mg - 1 tablet every 6 hours as needed", "Codeine - nausea"],
    ["Acetaminophen-Codeine 300-30 mg - 1 tablet every 6 hours as needed", "Penicillin", "Codeine - nausea"],
    ["Acetaminophen-Codeine 300-30 mg - 1 tablet every 6 hours as needed", "Codeine - nausea", "Latex"],
    ["Lisinopril-hydrochlorothiazide 20-12.5 mg - 1 tablet daily", "Hydrochlorothiazide - rash"],
  ];
  it.each(COMBINED.flatMap((one) => [0, 1].map((page) => ({ one, page }))))(
    "an allergen under its heading holds the combination it is in, and is no medicine to add: $one, page $page",
    ({ one: [row, ...under], page }) => {
      const lines = [
        ...["Metformin 500 mg - 1 tablet twice daily", row].map((text) => ({ text, page: 0 })),
        ...["ALLERGIES", ...under].map((text) => ({ text, page })),
      ];
      for (const reader of [target, asking]) {
        const rows = reader.readRows({ lines, barcodes: [] });
        expect(rows).toHaveLength(2);
        expect(rows[1]!.doubt).toBe("unsure");
        expect(rows[1]!.source).toContain(under.find((said) => / - /.test(said)));
      }
    },
  );

  // A line under the allergies may be the end of the medicine's directions ("not with aspirin"). Two tries at the
  // rule above let one of these tick a row (B-4188).
  const PURE = ["Penicillin", "Latex", "NKDA", "Sulfa - rash", "Eggs"];
  const ENDS = [
    "with food, not with ibuprofen",
    "not with ibuprofen",
    "and ibuprofen for pain",
    "or codeine",
    "no aspirin",
    "with milk",
    "cough",
    "muscle pain",
  ];
  it.each(PURE.flatMap((pure) => ENDS.map((end) => [pure, end])))(
    "under the allergies, %j then %j leaves the medicine over them unticked",
    (pure, end) => {
      for (const over of [
        ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily"],
        ["Simvastatin 20 mg - 1 tablet at bedtime"],
      ]) {
        const lines = ["Metformin 500 mg - 1 tablet twice daily", ...over, "ALLERGIES", pure, end];
        const page = { lines: lines.map((text) => ({ text })), barcodes: [] };
        for (const reader of [target, asking]) expect(reader.readRows(page)[1]!.doubt).toBeTruthy();
      }
    },
  );

  // The end of a medicine's directions that names another medicine ("not with aspirin") is offered as a medicine to
  // add, and the row it was cut from opened ticked without it, under the allergies' heading or none (B-4190).
  const CUT = [
    "not with aspirin",
    "or codeine",
    "with food, not with ibuprofen",
    "no aspirin",
    "Not with aspirin",
  ];
  const OVER = [
    ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily"],
    ["Simvastatin 20 mg - 1 tablet at bedtime"],
  ];
  it.each(
    CUT.flatMap((end) => [[], ["ALLERGIES"]].flatMap((head) => [0, 1].map((page) => ({ end, head, page })))),
  )(
    "$end under $head on page $page leaves the medicine over it unticked, the line shown",
    ({ end, head, page }) => {
      for (const over of OVER) {
        const lines = [
          ...["Metformin 500 mg - 1 tablet twice daily", ...over].map((text) => ({ text, page: 0 })),
          ...[...head, end].map((text) => ({ text, page })),
        ];
        for (const reader of [target, asking]) {
          const row = reader.readRows({ lines, barcodes: [] })[1]!;
          expect(row.doubt).toBeTruthy();
          expect([row.source, ...(row.why?.lines ?? [])].join("\n")).toContain(end);
        }
      }
    },
  );

  it("holds each medicine the same end is printed under", () => {
    const lines = [...KEPT.flatMap((line) => [line, "not with aspirin"]), GONE[0]!];
    for (const reader of [target, asking]) {
      const rows = reader.readRows({ lines: lines.map((text) => ({ text })), barcodes: [] });
      expect(rows.slice(0, 2).every((row) => row.doubt)).toBe(true);
    }
  });

  // The same line of directions under more than one medicine, a table's cells, two columns: whose the end is no
  // place tells for sure, so with the question every row waits.
  describe.each(["or codeine", "no aspirin", "not with aspirin"])(
    "%j under a shared line of directions",
    (end) => {
      const DAILY = "Take 1 tablet by mouth daily";
      const NAMES = ["Lisinopril", "Metformin", "Amlodipine"];
      const HEADS = ["Lisinopril 10 mg tablet", "Metformin 500 mg tablet", "Amlodipine 5 mg tablet"];
      it.each([
        [2, 0],
        [2, 1],
        [3, 0],
        [3, 1],
        [3, 2],
      ])("of %i medicines, after number %i (from 0), holds that one and shows the line", (count, cut) => {
        const lines = HEADS.slice(0, count).flatMap((head, at) => [
          head,
          DAILY,
          ...(at === cut ? [end] : []),
        ]);
        for (const boxed of [false, true]) {
          const page = lines.map((text, at) => ({
            text,
            ...(boxed && { box: { x: 0.1, y: 0.05 + at * 0.03, width: text.length * 0.012, height: 0.02 } }),
          }));
          for (const reader of [target, asking]) {
            const rows = reader.readRows({ lines: page, barcodes: [] });
            const row = rows.find(({ reading }) => reading.values.name === NAMES[cut])!;
            expect(row.doubt).toBeTruthy();
            expect([row.source, ...(row.why?.lines ?? [])].join("\n")).toContain(end);
            if (reader === asking) expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
          }
        }
      });

      it("between two medicines with other directions between them", () => {
        const page = [
          HEADS[0]!,
          DAILY,
          end,
          HEADS[1]!,
          "Take 1 tablet by mouth twice daily",
          HEADS[2]!,
          DAILY,
        ];
        for (const reader of [target, asking])
          expect(
            reader.readRows({ lines: page.map((text) => ({ text })), barcodes: [] })[0]!.doubt,
          ).toBeTruthy();
      });

      it.each([
        ["under the directions", ["Take 1 tablet by mouth twice daily", end]],
        ["over the directions", [end, "Take 1 tablet by mouth twice daily"]],
      ])("in a table's cell that starts over its medicine's name, %s, holds that one", (_, cell) => {
        const page: [string, number, number][] = [
          [HEADS[0]!, 0.05, 0.1],
          [DAILY, 0.4, 0.1],
          [cell[0]!, 0.4, 0.18],
          [cell[1]!, 0.4, 0.205],
          [HEADS[1]!, 0.05, 0.23],
          [HEADS[2]!, 0.05, 0.33],
          [DAILY, 0.4, 0.33],
        ];
        const lines = page.map(([text, x, y]) => ({
          text,
          box: { x, y, width: text.length * 0.009, height: 0.018 },
        }));
        for (const reader of [target, asking]) {
          const row = reader
            .readRows({ lines, barcodes: [] })
            .find(({ reading }) => reading.values.name === NAMES[1])!;
          expect(row.doubt).toBeTruthy();
          expect(row.why?.kind).not.toBe("ask");
        }
      });

      // The lines come sorted down the page, the two columns' mixed: each column is read downward.
      it.each([0, 1])("in two columns, in column %i, holds the medicine over it there", (cut) => {
        const at = [0.05, 0.55];
        const page: [string, number, number][] = [
          ["Simvastatin 20 mg - 1 tablet at bedtime", at[cut]!, 0.1],
          ["Metformin 500 mg - 1 tablet twice daily", at[1 - cut]!, 0.1],
          ["Lisinopril 10 mg - 1 tablet daily", at[1 - cut]!, 0.125],
          [end, at[cut]!, 0.14],
          ["Amlodipine 5 mg - 1 tablet daily", at[cut]!, 0.18],
          ["Sertraline 50 mg - 1 tablet daily", at[1 - cut]!, 0.18],
        ];
        const lines = page.map(([text, x, y]) => ({
          text,
          box: { x, y, width: text.length * 0.009, height: 0.018 },
        }));
        for (const reader of [target, asking]) {
          const rows = reader.readRows({ lines, barcodes: [] });
          const row = rows.find(({ reading }) => reading.values.name === "Simvastatin")!;
          expect(row.doubt).toBeTruthy();
          expect([row.source, ...(row.why?.lines ?? [])].join("\n")).toContain(end);
          if (reader === asking) expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
        }
      });

      it("in two columns set half a line apart, holds the medicine over it in its own", () => {
        const page: [string, number, number][] = [
          ["Oxycodone 5 mg - 1 tablet at bedtime", 0.05, 0.2],
          ["Metformin 500 mg - 1 tablet daily", 0.55, 0.215],
          [end, 0.05, 0.23],
        ];
        const lines = page.map(([text, x, y]) => ({ text, box: { x, y, width: 0.36, height: 0.018 } }));
        for (const reader of [target, asking])
          expect(
            reader
              .readRows({ lines, barcodes: [] })
              .find(({ reading }) => reading.values.name === "Oxycodone")!.doubt,
          ).toBeTruthy();
      });

      it.each([0.42, 0.45, 0.5])(
        "in the gap between two columns, at %d, holds the medicines on both sides",
        (x) => {
          const page: [string, number, number][] = [
            ["Simvastatin 20 mg - 1 tablet at bedtime", 0.05, 0.1],
            ["Metformin 500 mg - 1 tablet twice daily", 0.55, 0.1],
            [end, x, 0.14],
            ["Amlodipine 5 mg - 1 tablet daily", 0.05, 0.18],
            ["Sertraline 50 mg - 1 tablet daily", 0.55, 0.18],
          ];
          const lines = page.map(([text, left, y]) => ({
            text,
            box: { x: left, y, width: text.length * 0.009, height: 0.018 },
          }));
          const rows = asking.readRows({ lines, barcodes: [] });
          expect(
            rows.filter(({ doubt, why }) => !doubt || (doubt === "page" && why?.kind === "ask")),
          ).toEqual([]);
        },
      );

      it.each([0, 1])("of one medicine printed twice, after number %i, ticks neither", (cut) => {
        const page = [HEADS[0]!, HEADS[0]!].flatMap((head, at) => [
          head,
          DAILY,
          ...(at === cut ? [end] : []),
        ]);
        for (const reader of [target, asking]) {
          const rows = reader.readRows({ lines: page.map((text) => ({ text })), barcodes: [] });
          expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
        }
      });
    },
  );

  it("holds every row for a line over the list that says one of them is done with", () => {
    const rows = asking.readRows({
      lines: ["We're done with Lasix, the clinic told us.", "Furosemide 20 mg - 1 tablet daily", ...KEPT].map(
        (text) => ({ text }),
      ),
      barcodes: [],
    });
    expect(rows.filter(({ doubt, why }) => !doubt || (doubt === "page" && why?.kind === "ask"))).toEqual([]);
  });

  it.each(["Ibuprofen for headaches", "also gabapentin"])("keeps the ticks beside %j", (line) => {
    const rows = asking.readRows({ lines: [...KEPT, line].map((text) => ({ text })), barcodes: [] });
    expect(rows.slice(0, 2).map(({ doubt }) => doubt)).toEqual([undefined, undefined]);
  });

  it.each(["Latex", "headache", "aspirin or ibuprofen"])(
    "directions that end open and go on under the allergies leave their row unticked: %s",
    (said) => {
      const lines = ["Oxycodone 5 mg tablet", "Take 1 tablet every 6 hours as needed for", "ALLERGIES", said];
      for (const reader of [target, asking])
        expect(
          reader.readRows({ lines: lines.map((text) => ({ text })), barcodes: [] })[0]!.doubt,
        ).toBeTruthy();
    },
  );

  // Page 1 ends in a part that lists no medicines, and page 2 opens with a line that isn't surely that part's:
  // page 1 opened ticked and the line was shown nowhere.
  const PARTS = [
    ["Conditions: Diabetes"],
    ["Conditions", "Diabetes"],
    ["Appointments", "January 5 at 10:00"],
    ["ALLERGIES", "Penicillin"],
  ];
  const ATOP = [
    "Warfarin 2.5 mg",
    "Coumadin 2.5 mg",
    "Metformin 1000 mg",
    "Eliquis 5 mg",
    "Wrong patient",
    "Wrong list",
    "For Dad",
    "Unverified draft",
    "Archived",
    "Outdated",
    "Someone else's list",
    "Adjust per INR",
    "Coumadin",
    "Eliquis",
    "Lista equivocada",
  ];
  it.each(PARTS.flatMap((part) => ["Wrong patient", "For Dad", "Archived"].map((line) => ({ part, line }))))(
    "after $part, $line under the next page's own title holds page 1, and no question lifts it",
    ({ part, line }) => {
      const lines = [
        ...["Metformin 500 mg - 1 tablet twice daily", "Warfarin 5 mg - 1 tablet daily", ...part].map(
          (text) => ({
            text,
            page: 0,
          }),
        ),
        ...["Medication List", line, "Digoxin 125 mcg - 1 tablet daily"].map((text) => ({ text, page: 1 })),
      ];
      const rows = asking.readRows({ lines, barcodes: [] });
      expect(rows.slice(0, 2).every((row) => row.doubt && row.why?.kind !== "ask")).toBe(true);
    },
  );

  it.each(PARTS.flatMap((part) => ATOP.map((line) => ({ part, line }))))(
    "after $part, page 2 opening $line leaves page 1 unticked, the line shown",
    ({ part, line }) => {
      const first = ["Metformin 500 mg - 1 tablet twice daily", "Warfarin 5 mg - 1 tablet daily"];
      for (const rest of [[], ["Medications", "Digoxin 125 mcg - 1 tablet daily"]]) {
        const lines = [
          ...[...first, ...part].map((text) => ({ text, page: 0 })),
          ...[line, ...rest].map((text) => ({ text, page: 1 })),
        ];
        for (const reader of [target, asking]) {
          const rows = reader.readRows({ lines, barcodes: [] });
          expect(rows.slice(0, 2).every((row) => row.doubt)).toBe(true);
          expect(rows.flatMap((row) => [row.source, ...(row.why?.lines ?? [])]).join("\n")).toContain(line);
        }
      }
    },
  );

  // With no page between, the word under the heading was read into the medicine over it.
  it.each([
    ["ALLERGIES", "statins"],
    ["Allergies:", "Statins - muscle pain"],
    ["Allergies", "Penicillin", "Latex", "statins"],
  ])(
    "a kind of medicine on its own line under the allergies leaves its row unticked, whatever is answered: %s %s",
    (...under) => {
      const rows = rowsOf(
        "Metformin 500 mg - 1 tablet twice daily",
        "Simvastatin 20 mg - 1 tablet at bedtime",
        "Lisinopril 10 mg - 1 tablet daily",
        ...under,
      );
      expect(rows.find((row) => row.reading.values.name === "Simvastatin")?.doubt).toBe("unsure");
      expect(rows.find((row) => row.reading.values.name === "Metformin")?.doubt).not.toBe("unsure");
    },
  );

  // The same kinds as a Spanish list says them, on the heading's line and under it (B-4185).
  const SPANISH = [
    ["estatinas", "Rosuvastatina 10 mg - 1 tableta al acostarse"],
    ["inhibidores de la ECA", "Lisinopril 10 mg - 1 tableta diaria"],
    ["IECA (tos)", "Enalapril 5 mg - 1 tableta diaria"],
    ["ARA II", "Losartán 50 mg - 1 tableta diaria"],
    ["antagonistas de los receptores de angiotensina", "Valsartán 80 mg - 1 tableta diaria"],
    ["penicilinas", "Amoxicilina 500 mg - 1 cápsula tres veces al día"],
    ["cefalosporinas", "Cefalexina 500 mg - 1 cápsula dos veces al día"],
    ["sulfamidas", "Sulfametoxazol-trimetoprima 800-160 mg - 1 tableta dos veces al día"],
    ["macrólidos", "Azitromicina 250 mg - 1 tableta diaria"],
    ["quinolonas", "Ciprofloxacino 500 mg - 1 tableta dos veces al día"],
    ["tetraciclinas", "Doxiciclina 100 mg - 1 cápsula dos veces al día"],
    ["AINEs", "Naproxeno 500 mg - 1 tableta dos veces al día"],
    ["antiinflamatorios no esteroideos", "Ibuprofeno 400 mg - 1 tableta tres veces al día"],
    ["opioides", "Tramadol 50 mg - 1 tableta cada 6 horas"],
    ["macrólidos", "Eritromicina 500 mg - 1 tableta dos veces al día"],
    ["opioides", "Oxicodona 5 mg - 1 tableta cada 6 horas"],
    ["sulfonilureas", "Glibenclamida 5 mg - 1 tableta diaria"],
    ["sulfonilureas", "Glimepirida 2 mg - 1 tableta diaria"],
  ];
  it.each(SPANISH)("Alergias, %j: leaves unticked %j", (kind, line) => {
    const plain = ["Metformina 500 mg - 1 tableta dos veces al día", line];
    expect(rowsOf(...plain)).toHaveLength(2);
    for (const under of [[`Alergias: ${kind}`], ["ALERGIAS", kind]])
      for (const reader of [target, asking]) {
        const rows = reader.readRows({ lines: [...plain, ...under].map((text) => ({ text })), barcodes: [] });
        expect(["unsure", "stopped"]).toContain(rows[1]!.doubt);
      }
  });

  it.each(["Allergies: statins", "Allergies: Sulfa", "Allergies: NKDA", "Allergies: latex, peanuts"])(
    "%j keeps the ticks of a list with nothing of that kind",
    (allergy) => {
      const plain = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];
      expect(sure(...plain, allergy)).toHaveLength(2);
    },
  );
});

describe("a medicine under two times of day", () => {
  it.each([
    ["Morning meds:", "Evening meds:"],
    ["AM meds", "PM meds"],
    ["Morning Medications", "Bedtime Medications"],
    ["MORNING", "BEDTIME"],
    ["Morning (8 am)", "Night (9 pm)"],
    ["08:00", "20:00"],
    ["0800", "2100"],
    ["Day", "Night"],
    ["A.M.", "P.M."],
  ])("under %j and %j is never one ticked row", (first, second) => {
    const rows = rowsOf(
      first,
      "Carvedilol 12.5 mg 1 tablet",
      "Lisinopril 10 mg 1 tablet",
      second,
      "Carvedilol 12.5 mg 1 tablet",
      "Atorvastatin 40 mg 1 tablet",
    );
    expect(rows.filter(({ doubt, reading }) => !doubt && reading.values.name === "Carvedilol")).toEqual([]);
  });

  it("a row under a time of day waits: its own directions give no time to propose", () => {
    expect(
      sure(
        "MORNING",
        "Levothyroxine 50 mcg - take 1 tablet once daily",
        "EVENING",
        "Warfarin 5 mg - take 1 tablet once daily",
        "BEDTIME",
        "Simvastatin 20 mg - take 1 tablet every day",
      ),
    ).toEqual([]);
  });
});

describe("every line that holds a list can be shown", () => {
  const NOTE = "The bottom one he gave up in March";
  const shown = (rows: ReturnType<typeof rowsOf>) => rows.flatMap((row) => row.why?.lines ?? []);

  it("keeps each line of a page held for more than one", () => {
    const LOST = "Mix 1 packet in water once daily";
    const rows = rowsOf(...THREE, NOTE, LOST);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(shown(rows)).toEqual(expect.arrayContaining([NOTE, LOST]));
  });

  it("holds the rows of a PDF's first page for a note alone on its second", () => {
    const rows = target.readRows({
      lines: [...THREE.map((text) => ({ text, page: 0 })), { text: NOTE, page: 1 }],
      barcodes: [],
    });
    expect(rows).toHaveLength(3);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(shown(rows)).toContain(NOTE);
  });

  it("keeps an aside's line on rows that each have a doubt of their own", () => {
    const ASIDE = "Remember to bring the insurance card";
    const rows = rowsOf("Lisinopril 10 mg", "Metformin 500 mg", ASIDE);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(shown(rows)).toContain(ASIDE);
  });
});

describe("a list of more than one page or person", () => {
  it("holds the rows under a title at the top of a PDF's second page", () => {
    const rows = target.readRows({
      lines: [
        ...["Current medications", ...KEPT].map((text) => ({ text, page: 0 })),
        ...["Throw away", ...GONE].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it("holds a second page's rows for the order of directions that its first page leaves unproved, under an aside too", () => {
    const rows = target.readRows({
      lines: [
        ...[
          "She likes the garden in spring",
          "Lisinopril 10 mg",
          "Take 1 tablet daily",
          "Levothyroxine 50 mcg",
        ].map((text) => ({ text, page: 0 })),
        ...[
          "Metformin 500 mg",
          "Take 1 tablet twice daily",
          "Atorvastatin 20 mg",
          "Take 1 tablet at bedtime",
        ].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    expect(rows).toHaveLength(4);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    // The order's hold is every page's, as the line's is: no tap on the aside frees a row from it.
    expect(rows.some(({ why }) => why?.order || why?.kind === "order")).toBe(true);
    expect(rows.filter(({ why }) => !(why?.order || why?.kind === "order"))).toEqual([]);
  });

  it('takes a foot\'s "your" for no second list', () => {
    expect(sure("Your medications", ...KEPT, "Keep this page for your records")).toEqual(
      sure("Medications", ...KEPT, "Keep this page for your records"),
    );
  });

  it("takes the same person's two headings for one list's", () => {
    expect(sure("Your medications", KEPT[0]!, "Your current medications", KEPT[1]!)).toEqual(
      sure("Medications", KEPT[0]!, "Current medications", KEPT[1]!),
    );
  });

  it("ticks nothing where one list is mine and the other is someone's", () => {
    expect(sure("My meds", ...KEPT, "Mom's meds", KEPT[0]!, "Warfarin 5 mg - 1 tablet daily")).toEqual([]);
  });

  it("ticks nothing where two people's lists stand on one page", () => {
    expect(sure("Mom's meds", ...KEPT, "Dad's meds", KEPT[0]!, "Warfarin 5 mg - 1 tablet daily")).toEqual([]);
  });
});

describe("a note that opens as a part of the page and says a change on its own line", () => {
  it.each([
    "History: came off the atorvastatin in June",
    "Procedure 12/5: skip warfarin",
    "Labs 11/3: kidneys worse, no more metformin",
    "Appointment 12/3 Dr. Sato: no more atorvastatin",
    "History: came off the cholesterol pill in June",
    "Resultados: bajar la warfarina a la mitad",
  ])("%j keeps no tick", (note) => {
    expect(sure(...THREE, "Warfarin 5 mg - 1 tablet daily", note)).toEqual([]);
  });
});

describe("a time or a day over rows that nothing else heads", () => {
  it("a time of day alone at the top leaves its rows for a look", () => {
    expect(sure("Morning", ...THREE)).toEqual([]);
  });

  it.each(["Bedtime:", "PM", "Evening", "9p", "20", "Sunday meds", "Medicamentos del lunes", "Mondays"])(
    "%j alone leaves the rows under it for a look",
    (head) => {
      const under = [
        "Simvastatin 20 mg - take 1 tablet once daily",
        "Alendronate 70 mg - 1 tablet in the morning",
      ];
      const rows = rowsOf("Medications", ...KEPT, head, ...under);
      expect(
        rows.filter(({ doubt, source }) => !doubt && under.some((line) => source.includes(line))),
      ).toEqual([]);
    },
  );
});

describe("which reader a text is for", () => {
  const label = medicationTarget({ ...reads, lookUpBarcode: () => null });
  const textOf = (page: string) => ({
    lines: page.split(" | ").map((text) => ({ text })),
    barcodes: [],
  });
  const labelOf = (page: string) => label.read(textOf(page)).values;
  const listed = (page: string, by = target) =>
    weighList(by.readRows(textOf(page)), {
      lines: textOf(page).lines,
      genericOf: reads.genericOf,
      label: () => labelOf(page),
    });

  // A bottle prints its medicine twice (B-4501): a label only where both prints are the same thing said twice.
  it.each([
    ["Metformin 500 mg tablet | Metformin 500 mg tablet", "500 mg", undefined],
    [
      "METFORMIN HCL 1,000 MG TABLET | Take 1 tablet twice daily | Metformin 1000 mg | Qty: 60",
      "1,000 mg",
      "Take 1 tablet twice daily",
    ],
    [
      "Levothyroxine 50 MCG tablet | Take 1 tablet daily | Levothyroxine 0.05 mg",
      "50 mcg",
      "Take 1 tablet daily",
    ],
    ["Lasix 40 mg tablet | Take 1 tablet daily | Furosemide 40 mg", "40 mg", "Take 1 tablet daily"],
    [
      "Metoprolol tartrate 25 mg tablet | Take 1 tablet twice daily | Metoprolol 25 mg",
      "25 mg",
      "Take 1 tablet twice daily",
    ],
    [
      "Metformin 500 mg tablet | Take 1 tablet | Metformin 500 mg tablet | Take 1 tablet twice daily with food",
      "500 mg",
      "Take 1 tablet twice daily with food",
    ],
    [
      "Metformin 500 mg tablet | Take 1 tablet twice daily with food | Metformin 500 mg tablet | Take 1 tablet",
      "500 mg",
      "Take 1 tablet twice daily with food",
    ],
    // What no row takes is a label's own, where the page shows what only a label has.
    [
      "MAIN STREET PHARMACY | Rx 1234567 | PAT SAMPLE | METFORMIN HCL 500 MG TABLET | Take 1 tablet twice daily | " +
        "Qty: 60 | METFORMIN HCL 500 MG TABLET | Round white tablet",
      "500 mg",
      "Take 1 tablet twice daily",
    ],
  ])("is a label for one print said twice: %s", (page, strength, directions) => {
    for (const by of [target, asking]) expect(listed(page, by)).toBe(0);
    expect(weighLabel(label.read(textOf(page)), 0)).toBeGreaterThan(0);
    expect(labelOf(page)).toMatchObject({ strength, ...(directions && { directions }) });
  });

  const TWICE = "Metformin 500 mg tablet | Metformin 500 mg tablet";
  it.each([
    // One of the two is a dose no list's name gives, or says no dose of its own (B-4502).
    "Albuterol inhaler 90 mcg | Inhale 2 puffs every 4 hours as needed | Albuterol nebulizer solution 2.5 mg/3 mL | Use 1 vial every 6 hours",
    "Albuterol nebulizer solution 2.5 mg/3 mL | Use 1 vial every 6 hours | Ventolin inhaler 90 mcg | Inhale 2 puffs every 4 hours as needed",
    "Albuterol inhaler 90 mcg | Albuterol nebulizer solution",
    "Lisinopril 10 mg tablet | Lisinopril solution",
    "Lisinopril 10 mg tablet daily | Lisinopril - stopped",
    // Another medicine, a stop, a list's heading.
    `${TWICE} | Lisinopril 10 mg tablet`,
    `${TWICE} | Zentrafol 20 mg tablet`,
    `${TWICE} | Zentrafol tablet`,
    "Lisinopril 10 mg tablet - stopped | Lisinopril 20 mg tablet daily",
    `Medication list | ${TWICE}`,
    `My medicines | ${TWICE}`,
    // Another salt, form, strength, time, amount, day, course or condition.
    "Metoprolol succinate ER 25 mg tablet | Take 1 tablet daily | Metoprolol tartrate 25 mg tablet | Take 1 tablet twice daily",
    // A release that one side alone says, and two brands of one generic.
    "Oxycodone 10 mg tablet | Oxycodone ER 10 mg tablet",
    "Oxycodone ER 10 mg tablet | Take 1 tablet every 12 hours | Oxycodone 10 mg tablet",
    "Metformin 500 mg tablet | Metformin 500 mg ER tablet",
    "Metformin 500 mg tablet | Metformin ER tablet",
    "Wellbutrin 150 mg tablet | Wellbutrin XL 150 mg tablet",
    "Lantus 100 units/mL | Basaglar 100 units/mL",
    "Hydroxyzine 25 mg tablet | Hydroxyzine 25 mg capsule",
    "Lisinopril 10 mg every morning | Lisinopril 20 mg at bedtime",
    "Lisinopril 10 mg - 1 tablet at 8 am | Lisinopril 10 mg - 1 tablet at 10 am",
    "Lisinopril 10 mg - 1 tablet every morning | Lisinopril 10 mg - 1 tablet at bedtime",
    "Lisinopril 10 mg - 1 tablet daily | Lisinopril 10 mg - 2 tablets daily",
    "Warfarin 5 mg | Take 1 tablet Mon Wed Fri | Warfarin 5 mg | Take 1/2 tablet Tue Thu",
    "Prednisone 10 mg - 4 tablets daily for 3 days | Prednisone 10 mg - 2 tablets daily for 3 days | Prednisone 10 mg - 1 tablet daily for 3 days",
    "Metformin 500 mg - 1 tablet daily | Metformin 500 mg - 1 tablet twice daily",
    "Metformin 500 mg tablet | Take 1 tablet daily | Metformin 500 mg tablet | Take 1 tablet daily as needed",
    "Metformin 500 mg tablet | Take 1 tablet | Metformin 500 mg tablet | Take 1 tablet as needed",
    "Metformin 500 mg tablet | Take 1 tablet daily | Metformin 500 mg tablet | Take 1 tablet daily for 3 days",
    "Metformin 500 mg tablet | Take 1 tablet every morning | Metformin 500 mg tablet | Take 1 tablet every morning and 1 tablet at bedtime",
    "Trazodone 50 mg | Take 1 tablet in the morning and 1/2 tablet at night | Trazodone 50 mg | Take 1 tablet",
    "Metformin 500 mg tablet | Tomar 1 tableta cada noche | Metformin 500 mg tablet | Tomar 1 tableta cada noche si es necesario",
    // A time or a day over the rows.
    "AM | Lisinopril 10 mg tablet | PM | Lisinopril 10 mg tablet",
    "AM meds | Lisinopril 10 mg tablet | PM meds | Lisinopril 10 mg tablet",
    "Monday | Lisinopril 10 mg tablet | Friday | Lisinopril 10 mg tablet",
    "0800 | Lisinopril 10 mg tablet | 9p | Lisinopril 10 mg tablet",
    "Lisinopril 10 mg tablet | Take 1 tablet | Evening | Lisinopril 10 mg tablet | Take 1 tablet",
    "Mañana | Lisinopril 10 mg tablet | Noche | Lisinopril 10 mg tablet",
    // A warning over or under them, beside a label's own rows too.
    `Medications to avoid | ${TWICE}`,
    `${TWICE} | Throw away both bottles`,
    `Not for her | ${TWICE}`,
    `Allergies | ${TWICE}`,
    `Rx 1234567 | Qty: 60 | Refills: 2 | Allergies: sulfa | ${TWICE}`,
    `Rx 1234567 | Qty: 60 | Refills: 2 | ${TWICE} | Throw away both bottles`,
  ])("is a list where the page may say more than one dose: %s", (page) => {
    for (const by of [target, asking]) expect(listed(page, by)).toBeGreaterThanOrEqual(2);
  });

  it.each([
    "Metformin 500 mg tablet | Take 1 tablet twice daily",
    // A label says its medicine's name again in its directions or a warning.
    "Warfarin 5 mg tablet | Take 1 tablet of warfarin daily",
    "Lisinopril 10 mg tablet | Take 1 tablet daily | LISINOPRIL MAY CAUSE DIZZINESS",
  ])("is no list for one medicine's label (%s)", (page) => {
    expect(listed(page)).toBe(0);
  });
});

describe("a hold that a later pass must not lose", () => {
  it("keeps a row in doubt for a line that may be said of it, beside an aside it would else wait on", () => {
    const page = (...between: string[]) =>
      rowsOf(
        "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
        "Lisinopril 10 mg tablet Take 1 tablet daily",
        ...between,
        "Zorvex 5 mg tablet Take 1 tablet daily, taper",
        "Metformin 500 mg tablet Take 1 tablet twice daily",
      ).find(({ reading }) => reading.values.name === "Lisinopril");
    expect(page()?.doubt).toBe("unsure");
    // An innocent line between them takes nothing from that: no tap on it ticks the row.
    expect(page("Her sister visits on the weekend with the grandkids")?.doubt).toBe("unsure");
  });

  const INNOCENT = "Her sister visits on the weekend with the grandkids";
  /** Whether a row waits only on an aside, which one tap waves off. */
  const waitsOnAside = (row: ReturnType<typeof rowsOf>[number]) =>
    row.doubt === "page" && row.why?.kind === "aside" && !row.why.order;

  it.each(["for one week only", "at noon too", "while in hospital"])(
    "keeps a row in doubt for a line that went on in its directions, beside an aside in the same block (%s)",
    (line) => {
      const page = (...after: string[]) =>
        rowsOf(
          "Metformin 500 mg - 1 tablet twice daily",
          "Lisinopril 10 mg tablet Take 1 tablet daily",
          line,
          ...after,
        );
      const lisinopril = (rows: ReturnType<typeof rowsOf>) =>
        rows.find(({ reading }) => reading.values.name === "Lisinopril");
      expect(lisinopril(page())?.doubt).toBe("unsure");
      for (const after of [[INNOCENT], [INNOCENT, "Atorvastatin 20 mg - 1 tablet at bedtime"]]) {
        const rows = page(...after);
        expect(lisinopril(rows)?.doubt).toBe("unsure");
        // The line is still one that holds the page: no tap on the innocent one frees a row.
        expect(rows.filter(waitsOnAside)).toEqual([]);
        expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(line);
      }
    },
  );

  it.each(["not hers", "belongs to Ben", "ran out in May", "trial only"])(
    "keeps the page held for words after a row's directions, beside an aside in the same block (%s)",
    (words) => {
      const line = `Lisinopril 10 mg - 1 tablet daily - ${words}`;
      const metformin = (...after: string[]) =>
        rowsOf("Metformin 500 mg - 1 tablet twice daily", line, ...after).find(
          ({ reading }) => reading.values.name === "Metformin",
        );
      expect(metformin()?.why?.lines).toContain(line);
      const beside = metformin(INNOCENT);
      expect(beside?.doubt).toBe("page");
      expect(beside && waitsOnAside(beside)).toBe(false);
      expect(beside?.why?.lines).toContain(line);
    },
  );

  it.each(["for the dog", "while in the hospital", "for the trial week", "on the weekend"])(
    "keeps the page held for a line that went on in the directions, though it shares a word with an innocent one (%s)",
    (line) => {
      const rows = rowsOf(
        "Metformin 500 mg - 1 tablet twice daily",
        "Lisinopril 10 mg tablet Take 1 tablet daily",
        line,
        INNOCENT,
      );
      expect(rows.filter(waitsOnAside)).toEqual([]);
      expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(
        "Lisinopril 10 mg tablet Take 1 tablet daily",
      );
    },
  );

  it.each([
    ["Metformin 500 mg - 1 tablet twice daily", "Amlodipino"],
    ["Metformin 500 mg - 1 tablet twice daily", "Losartan-HCTZ"],
    ["Furosemide 40 mg blister - 1 tablet daily"],
    ["Lisinopril 10 mg zorb tablet Take 1 tablet daily"],
    ["Warfarin swapped 5 mg - 1 tablet daily"],
  ])("keeps a row's own doubt where an innocent line stands under it (%s)", (...lines) => {
    const first = (rows: ReturnType<typeof rowsOf>) => rows[0];
    expect(first(rowsOf(...lines))?.doubt).toBe("unsure");
    // The line under it adds its own reason to the page, and takes none of the row's over.
    expect(first(rowsOf(...lines, INNOCENT))?.doubt).toBe("unsure");
  });

  it.each(["Weekend box", "Heart", "Cold season", "For the trip", "Mornings"])(
    "holds a short line at one page's foot that may head the next page's medicine (%s)",
    (heading) => {
      const rows = target.readRows({
        lines: [
          { text: "Metformin 500 mg - 1 tablet twice daily", page: 0 },
          { text: heading, page: 0 },
          { text: "Atorvastatin 20 mg - 1 tablet at bedtime", page: 1 },
        ],
        barcodes: [],
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.filter(waitsOnAside)).toEqual([]);
      for (const row of rows) expect(row.doubt).toBeTruthy();
    },
  );

  it.each([
    ["Page 1 of 2", "for 2 weeks then call the office"],
    ["Page 1 of 2", "for 7 days"],
    ["Printed 12/20/2026", "until she sees the heart doctor again"],
    ["Thank you", "for one week only"],
  ])("holds what a page's foot (%s) cut off from the medicine over it (%s)", (foot, rest) => {
    const rows = rowsOf(
      "Metformin 500 mg - 1 tablet twice daily",
      "Prednisone 10 mg tablet Take 1 tablet daily",
      foot,
      rest,
      "Atorvastatin 20 mg - 1 tablet at bedtime",
    );
    // No row opens ticked, none waits on a tap, and the cut-off line is shown.
    for (const row of rows) expect(row.doubt).toBeTruthy();
    expect(rows.filter(waitsOnAside)).toEqual([]);
    expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(rest);
  });

  const LIST = [
    "Metformin 500 mg - 1 tablet twice daily",
    "Prednisone 10 mg - 1 tablet daily",
    "Atorvastatin 20 mg - 1 tablet at bedtime",
    "Lisinopril 10 mg - 1 tablet daily",
    "Glipizide 5 mg - 1 tablet daily",
  ];

  it.each([
    ["My Medication List", "for 2 weeks then call the office"],
    ["Current Medications", "for 7 days"],
    ["Name  Strength  Directions", "until Friday"],
    ["Page 2 of 2", "with food"],
    ["Zorvex Clinic", "for 7 days"],
    ["Rosa Example", "until Friday"],
  ])("holds what a page's foot cut off where the next page opens with its own top (%s, %s)", (top, rest) => {
    const rows = target.readRows({
      lines: [
        ...[
          "Metformin 500 mg - 1 tablet twice daily",
          "Prednisone 10 mg tablet",
          "Take 1 tablet by mouth daily",
          "Page 1 of 2",
        ].map((text) => ({ text, page: 0 })),
        ...[top, rest, ...LIST.slice(2)].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    for (const row of rows) expect(row.doubt).toBeTruthy();
    expect(rows.filter(waitsOnAside)).toEqual([]);
  });

  it.each([
    [["Medication List", "Allergies: Penicillin"], "for 7 days"],
    [["Medication List", "Phone: 555-555-0142"], "for 2 weeks then call the office"],
    [["Questions? Call 555-555-0142"], "until Friday"],
  ])("holds what a page's foot cut off under the next page's letterhead (%s)", (top, rest) => {
    const rows = target.readRows({
      lines: [
        ...[
          "Medication List",
          "Metformin 500 mg - 1 tablet twice daily",
          "Prednisone 10 mg tablet",
          "Take 1 tablet by mouth daily",
          "Page 1 of 2",
        ].map((text) => ({ text, page: 0 })),
        ...[...top, rest, "Page 2 of 2"].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    expect(rows.length).toBe(2);
    for (const row of rows) expect(row.doubt).toBeTruthy();
    expect(rows.filter(waitsOnAside)).toEqual([]);
    expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(rest);
  });

  it.each(["Sam Example", "Maple Street Clinic"])(
    "holds both pages where the next opens with a title nobody knows (%s), though the page before ended in its allergies",
    (title) => {
      const rows = target.readRows({
        lines: [
          ...["Medication List", ...LIST.slice(0, 3), "Allergies: Penicillin", "Page 1 of 1"].map((text) => ({
            text,
            page: 0,
          })),
          ...[title, "Current Medications", ...LIST.slice(3), "Sertraline 50 mg - 1 tablet daily"].map(
            (text) => ({ text, page: 1 }),
          ),
        ],
        barcodes: [],
      });
      expect(rows.length).toBe(6);
      expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(title);
      // Both pages wait: no rule tells such a title from "Wrong patient".
      expect(rows.map((row) => row.doubt)).toEqual(Array(6).fill("page"));
    },
  );

  it("holds both pages where each is labelled as another patient's", () => {
    const rows = target.readRows({
      lines: [
        ...["Patient: Pat Sample DOB 02/03/1948", ...LIST.slice(0, 3), "Page 1 of 1"].map((text) => ({
          text,
          page: 0,
        })),
        ...["Patient: Sam Example", ...LIST.slice(3)].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    expect(rows.length).toBe(5);
    expect(rows.filter((row) => !row.doubt)).toEqual([]);
    expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain("Patient: Sam Example");
  });

  it("takes no card's medicine, labelled as a name, for a patient", () => {
    const card = (name: string, dose: string) => [
      `Name: ${name}`,
      `Dose: ${dose}`,
      "Directions: 1 tablet daily",
    ];
    const rows = rowsOf(
      ...card("Metoprolol Succinate", "25 mg"),
      ...card("Potassium Chloride", "10 mEq"),
      ...card("Metformin", "500 mg"),
    );
    expect(rows).toHaveLength(3);
    expect(rows.flatMap((row) => row.why?.lines ?? [])).toEqual([]);
  });

  it("ticks a list whose pages each end in a foot and a number to call", () => {
    const rows = target.readRows({
      lines: [
        ...["Medication List", ...LIST.slice(0, 3), "Page 1 of 2", "Questions? Call 555-555-0142"].map(
          (text) => ({ text, page: 0 }),
        ),
        ...["Medication List", ...LIST.slice(3), "Page 2 of 2", "Questions? Call 555-555-0142"].map(
          (text) => ({ text, page: 1 }),
        ),
      ],
      barcodes: [],
    });
    expect(rows.map((row) => row.doubt)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  // A page's end between a medicine and the rest of its directions, with every foot and every top of the next
  // page met so far, and some made up: the rest is joined to its medicine, or left the medicine's own doubt, or
  // it holds the page; and it is shown. It is never waved off, harmless or gone.
  describe("what a page's end cut off from a medicine", () => {
    // With a clinic's name nobody knows on every page's top, and without.
    const HEADS = [
      ["Allergies: Penicillin", "Medication List"],
      ["Zorvex Clinic", "Allergies: Penicillin", "Medication List"],
    ];
    const FEET = [
      [],
      ["Page 1 of 2"],
      ["Questions? Call 555-555-0142", "Page 1 of 2"],
      ["Page 1 of 2", "Printed 12/20/2026"],
      ["Page 1 of 2", "Phone: 555-555-0142"],
      ["----------", "Page 1"],
    ];
    const TOPS = [
      [],
      ["Medication List"],
      ["Zorvex Clinic"],
      ["Zorvex Clinic", "Allergies: Penicillin", "Medication List"],
      ["Allergies: Penicillin"],
      ["Phone: 555-555-0142"],
      ["Page 2 of 2", "Medication List"],
      ["Name  Strength  Directions"],
      ["Current Medications"],
      ["Date: 12/20/2026", "Questions? Call 555-555-0142"],
      ["Allergies", "Penicillin"],
      ["Appointments", "January 5 at 10:00"],
    ];
    const RESTS = [
      "for 7 days",
      "for 2 weeks then call the office",
      "until Friday",
      "with food",
      "12/27/2026",
      "appointment on 12/27",
      "surgery on Friday",
    ];
    const AFTER = [[], LIST.slice(3)];
    // Each foot over each top, the cut-off lines and endings taken in turn; and every cut-off line under every
    // top, over one foot.
    const cases = [
      ...HEADS.flatMap((head, h) =>
        FEET.flatMap((foot, f) =>
          TOPS.map((top, t) => ({
            head,
            foot,
            top,
            rest: RESTS[(h + f + t) % RESTS.length]!,
            after: AFTER[(f + t) % AFTER.length]!,
          })),
        ),
      ),
      ...TOPS.flatMap((top, t) =>
        RESTS.map((rest, r) => ({
          head: HEADS[0]!,
          foot: FEET[1]!,
          top,
          rest,
          after: AFTER[(t + r) % AFTER.length]!,
        })),
      ),
    ];
    it.each(
      cases.map(
        (one) =>
          [[one.head[0], ...one.foot, "||", ...one.top, one.rest, ...one.after].join(" / "), one] as const,
      ),
    )("%s", (_, { head, foot, top, rest, after }) => {
      const rows = target.readRows({
        lines: [
          ...[
            ...head,
            "Metformin 500 mg - 1 tablet twice daily",
            "Prednisone 10 mg tablet",
            /^(?:\d|appointment|surgery)/.test(rest)
              ? "Take 1 tablet by mouth daily until"
              : "Take 1 tablet by mouth daily",
            ...foot,
          ].map((text) => ({ text, page: 0 })),
          ...[...top, rest, ...after].map((text) => ({ text, page: 1 })),
        ],
        barcodes: [],
      });
      const prednisone = rows.find((row) => row.reading.values.name === "Prednisone");
      expect(prednisone).toBeDefined();
      if (prednisone?.reading.values.directions?.includes(rest)) return;
      // The medicine itself is never sure, and no tap on an aside makes it so; with no doubt of its own, its
      // whole page is held.
      expect(prednisone?.doubt).toBeTruthy();
      expect(waitsOnAside(prednisone!)).toBe(false);
      if (prednisone?.doubt === "page") {
        expect(rows.filter((row) => !row.doubt)).toEqual([]);
        expect(rows.filter(waitsOnAside)).toEqual([]);
      }
      expect(rows.flatMap((row) => [...(row.why?.lines ?? []), ...row.source.split("\n")])).toContain(rest);
    });

    // And what it costs: a list with nothing cut off opens ticked under the same feet and tops.
    it.each(
      FEET.flatMap((foot) =>
        TOPS.filter(
          (top) =>
            top[0] !== "Zorvex Clinic" &&
            top[0] !== "Allergies: Penicillin" &&
            // Lines under a heading new to the pages may be what was cut off: held, for a look.
            top[0] !== "Allergies" &&
            top[0] !== "Appointments" &&
            // With no foot, a date or a line of columns' names straight under a medicine is taken for its own
            // line, and held: so it was before the cut was known.
            (foot.length > 0 || (top[0] !== "Date: 12/20/2026" && top[0] !== "Name  Strength  Directions")),
        ).map((top) => [[...foot, "||", ...top].join(" / "), foot, top] as const),
      ),
    )("ticks a whole list over %s", (_, foot, top) => {
      const rows = target.readRows({
        lines: [
          ...[...HEADS[0]!, ...LIST.slice(0, 3), ...foot].map((text) => ({ text, page: 0 })),
          ...[...top, ...LIST.slice(3)].map((text) => ({ text, page: 1 })),
        ],
        barcodes: [],
      });
      expect(rows.map((row) => [row.reading.values.name, row.doubt, row.why?.lines])).toEqual(
        ["Metformin", "Prednisone", "Atorvastatin", "Lisinopril", "Glipizide"].map((name) => [
          name,
          undefined,
          undefined,
        ]),
      );
    });

    it.each([["Appointments", "January 5 at 10:00"], ["Conditions: Diabetes"], ["Allergies: Penicillin"]])(
      "holds both pages where the next is another person's list, after a page that ends in %s",
      (...end) => {
        const rows = target.readRows({
          lines: [
            ...["Medication List", ...LIST.slice(0, 3), ...end, "Page 1 of 1"].map((text) => ({
              text,
              page: 0,
            })),
            ...["Sam Example", "Current Medications", ...LIST.slice(3)].map((text) => ({ text, page: 1 })),
          ],
          barcodes: [],
        });
        expect(rows.length).toBe(5);
        expect(rows.map((row) => row.doubt)).toEqual(Array(5).fill("page"));
        expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain("Sam Example");
      },
    );

    it("holds the next page's rows under a conditions run-on with medicines after it, and no row of the first", () => {
      const rows = target.readRows({
        lines: [
          ...["Medication List", ...LIST.slice(0, 3), "Conditions", "Diabetes", "Page 1 of 2"].map(
            (text) => ({
              text,
              page: 0,
            }),
          ),
          ...["Hypertension", "Medications", ...LIST.slice(3)].map((text) => ({ text, page: 1 })),
        ],
        barcodes: [],
      });
      expect(rows.map((row) => row.doubt ?? null)).toEqual([null, null, null, "page", "page"]);
    });

    // Directions that end wanting more lost their end, whatever the next line was read as: a heading's word
    // ("appointment"), a foot's ("follow-up on 1/5/2027"), a column's name ("days").
    it.each([
      ["Take 1 tablet by mouth daily until your next", "appointment"],
      ["Take 1 tablet by mouth daily until your", "condition improves"],
      ["Take 1 tablet by mouth daily until test", "results are back"],
      ["Take 1 tablet by mouth the night before", "surgery"],
      ["Take 1 tablet by mouth 30 minutes before", "medications"],
      ["Take 1 tablet by mouth daily until", "follow-up on 1/5/2027"],
      ["Take 1 tablet by mouth daily until your", "follow up with Dr. Lark"],
      ["Take 1 tablet by mouth 3 times a day for 10", "days"],
      ["Take 1 tablet by mouth daily until", "12/27/2026"],
      ["Take 1 tablet by mouth daily with your current", "medications"],
    ])("never ticks %s, cut off from %s", (directions, rest) => {
      for (const top of [[], ["Medication List"]])
        for (const after of [[], LIST.slice(3, 5)]) {
          const rows = target.readRows({
            lines: [
              ...["Medication List", LIST[0]!, "Prednisone 10 mg tablet", directions, "Page 1 of 2"].map(
                (text) => ({ text, page: 0 }),
              ),
              ...[...top, rest, ...after].map((text) => ({ text, page: 1 })),
            ],
            barcodes: [],
          });
          const prednisone = rows.find((row) => /prednisone/i.test(row.reading.values.name ?? ""));
          const whole = prednisone?.reading.values.directions?.toLowerCase().includes(rest.toLowerCase());
          if (!whole) expect([directions, rest, top, after, prednisone?.doubt]).not.toContain(undefined);
          if (!whole) expect(waitsOnAside(prednisone!)).toBe(false);
        }
    });

    // A table over two pages, each line in its box: what stands first on page 2, in the directions' column, is
    // the end of page 1's last medicine, never the start of page 2's first.
    it.each(["for 7 days", "for 2 weeks then call the office"])(
      "never gives the next page's first medicine a cell cut off from the last (%s)",
      (rest) => {
        const at = (x: number, y: number, text: string, page: number) => ({
          text,
          page,
          box: { x, y, width: text.length * 5, height: 10 },
        });
        const row = (y: number, page: number, ...cells: string[]) =>
          cells.map((text, i) => at([40, 200, 280][i]!, y, text, page));
        for (const offset of [0, 792])
          for (const heads of [false, true]) {
            const rows = target.readRows({
              lines: [
                ...row(40, 0, "Medication List"),
                ...row(70, 0, "Medication", "Strength", "Directions"),
                ...row(710, 0, "Metformin", "500 mg", "1 tablet twice daily"),
                ...row(724, 0, "Prednisone", "10 mg", "Take 1 tablet by mouth daily"),
                ...row(770, 0, "Page 1 of 2"),
                ...(heads ? row(26 + offset, 1, "Medication", "Strength", "Directions") : []),
                at(280, 40 + offset, rest, 1),
                ...row(54 + offset, 1, "Lisinopril", "10 mg", "1 tablet daily"),
                ...row(68 + offset, 1, "Glipizide", "5 mg", "1 tablet daily"),
              ],
              barcodes: [],
            });
            const of = (name: string) => rows.find((one) => one.reading.values.name?.toLowerCase() === name);
            expect(of("lisinopril")?.reading.values.directions?.toLowerCase()).not.toContain(rest);
            const prednisone = of("prednisone");
            const whole = prednisone?.reading.values.directions?.toLowerCase().includes(rest);
            if (!whole) expect([rest, offset, heads, prednisone?.doubt]).not.toContain(undefined);
            if (!whole) expect(waitsOnAside(prednisone!)).toBe(false);
          }
      },
    );

    // A remark under the medicine on its own page ends no watch: the page's end is still to come.
    it.each(["Keep this list with you", "Bring this list to every visit", "Questions? Ask your pharmacist"])(
      "never waves off what was cut off after the remark %s",
      (remark) => {
        for (const rest of ["for 7 days", "until Friday", "for 2 weeks then call the office"]) {
          const rows = target.readRows({
            lines: [
              ...["Medication List", ...LIST.slice(0, 1), "Prednisone 10 mg tablet"].map((text) => ({
                text,
                page: 0,
              })),
              ...["Take 1 tablet by mouth daily", remark, "Page 1 of 2"].map((text) => ({ text, page: 0 })),
              { text: rest, page: 1 },
            ],
            barcodes: [],
          });
          const prednisone = rows.find((row) => /prednisone/i.test(row.reading.values.name ?? ""));
          expect([remark, rest, prednisone?.doubt]).not.toContain(undefined);
          expect(waitsOnAside(prednisone!)).toBe(false);
        }
      },
    );

    // What the next page opens with is that page's: the first page's rows keep their ticks.
    it.each([
      [["Page 1 of 2"], ["Allergies", "Penicillin", "Sulfa", "Page 2 of 2"]],
      [["Page 1 of 2"], ["Appointments", "Dr. Sam Example, January 5", "Page 2 of 2"]],
      [["Page 1 of 2"], ["Appointments", "Dr. Lee, January 5 at 10:00", "Page 2 of 2"]],
      [["Page 1 of 2"], ["Conditions", "High blood pressure", "Type 2 diabetes", "Heart failure"]],
      [
        ["Conditions", "Diabetes", "Page 1 of 2"],
        ["Hypertension", "Page 2 of 2"],
      ],
    ])("ticks a list whose first page ends in %j and whose next page is %j", (foot, next) => {
      const rows = target.readRows({
        lines: [
          ...["Medication List", ...LIST.slice(0, 3), ...foot].map((text) => ({ text, page: 0 })),
          ...next.map((text) => ({ text, page: 1 })),
        ],
        barcodes: [],
      });
      expect(rows.map((row) => [row.reading.values.name, row.doubt])).toEqual(
        ["Metformin", "Prednisone", "Atorvastatin"].map((name) => [name, undefined]),
      );
    });

    it.each([
      "for 7 days",
      "For 7 days",
      "Take with food",
      "Twice daily",
      "14 days",
      "At bedtime",
      "As needed for pain",
      "Throw away",
    ])(
      "still holds the first page for a line under the next page's allergies that may go on from a medicine: %s",
      (line) => {
        const rows = target.readRows({
          lines: [
            ...["Medication List", ...LIST.slice(0, 3), "Page 1 of 2"].map((text) => ({ text, page: 0 })),
            ...["Allergies", "Penicillin", line, "Page 2 of 2"].map((text) => ({ text, page: 1 })),
          ],
          barcodes: [],
        });
        expect(rows.filter((row) => !row.doubt)).toEqual([]);
        expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(line);
      },
    );

    // An allergy the medicine lists know stands as an entry with the lines under it: each of them is looked at.
    describe("a listed medicine under the next page's allergies", () => {
      const read = (...next: string[]) =>
        target.readRows({
          lines: [
            ...["Medication List", ...LIST.slice(0, 3), "Page 1 of 2"].map((text) => ({ text, page: 0 })),
            ...["Allergies", ...next, "Page 2 of 2"].map((text) => ({ text, page: 1 })),
          ],
          barcodes: [],
        });

      it.each([
        [["Amoxicillin", "For 7 days"]],
        [["Amoxicillin", "14 days"]],
        [["Amoxicillin", "Twice daily"]],
        [["Amoxicillin", "Throw away"]],
        [["Amoxicillin", "Hives", "For 7 days"]],
        // No list of what directions say is whole: what isn't known to be an allergy's holds.
        [["Penicillin", "Per sliding scale"]],
        [["Amoxicillin", "Per sliding scale"]],
        [["Penicillin", "Per protocol"]],
        [["Penicillin", "Rotate sites"]],
        [["Penicillin", "Swish and spit"]],
        [["Penicillin", "See insert"]],
        [["Per sliding scale"]],
      ])("holds the first page for a line that may go on from a medicine: %j", (next) => {
        const rows = read(...next);
        expect(rows.filter((row) => !row.doubt)).toEqual([]);
        expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(next.at(-1));
      });

      it.each([
        [["Amoxicillin"]],
        [["Amoxicillin", "Hives"]],
        [["Amoxicillin", "Penicillin", "Sulfa"]],
        [["Penicillin - rash", "Latex (hives)"]],
        [["ACE inhibitors - cough", "Peanuts"]],
        [["No known drug allergies"]],
      ])("leaves the first page ticked for the allergies alone: %j", (next) => {
        expect(read(...next).map((row) => [row.reading.values.name, row.doubt])).toEqual(
          ["Metformin", "Prednisone", "Atorvastatin"].map((name) => [name, undefined]),
        );
      });
    });
  });

  it("ticks a list that only goes on over a page's foot", () => {
    expect(
      sure(
        "Metformin 500 mg - 1 tablet twice daily",
        "Prednisone 10 mg tablet Take 1 tablet daily",
        "Page 1 of 2",
        "Atorvastatin 20 mg - 1 tablet at bedtime",
      ),
    ).toEqual(["Metformin", "Prednisone", "Atorvastatin"]);
  });

  it("keeps a value in doubt on a medicine printed twice, whichever page says it first", () => {
    const first = ["Lisinopril 10 mg", "Metformin 500 mg"];
    const second = [
      "Atorvastatin 20 mg - 1 tablet at bedtime",
      "Glipizide 5 mg - 1 tablet daily",
      "Lisinopril 10 mg",
      INNOCENT,
    ];
    const read = (...pages: string[][]) =>
      target
        .readRows({
          lines: pages.flatMap((lines, page) => lines.map((text) => ({ text, page }))),
          barcodes: [],
        })
        .find(({ reading }) => reading.values.name === "Lisinopril");
    // Alone, the second page's row waits for its directions.
    expect(read(second)?.reading.unsure).toContain("directions");
    for (const row of [read(first, second), read(second, first)]) {
      expect(row?.entries).toBe(2);
      expect(row?.reading.unsure).toContain("directions");
    }
  });

  it.each(["She never started metformin.", "He hasn't started metformin yet", "She started metformin."])(
    "keeps a sentence's hold on its medicine's row though one of its values is answered (%s)",
    (sentence) => {
      const row = rowsOf(
        "Lisinopril 10 mg tablet Take 1 tablet daily",
        "Metformin 500 mg tablet",
        "Atorvastatin 20 mg tablet Take 1 tablet at bedtime",
        sentence,
      ).find(({ reading }) => reading.values.name === "Metformin");
      expect(row?.doubt).toMatch(/unsure|stopped/);
      // The doubt is not all in the row's values: typing its directions settles nothing.
      expect(row?.byField).toBeUndefined();
    },
  );

  it.each([
    "She started losartan 50 mg daily.",
    "She is taking losartan 50 mg daily.",
    "She takes losartan 50 mg in the morning",
  ])("holds a combination beside its first part where only a sentence names the part (%s)", (sentence) => {
    const rows = rowsOf(
      "Losartan-HCTZ 50-12.5 mg tablet Take 1 tablet daily",
      "Metformin 500 mg tablet Take 1 tablet twice daily",
      sentence,
    );
    const combined = rows.find(({ reading }) => /hydrochlorothiazide/i.test(reading.values.name ?? ""));
    expect(combined?.doubt).toBe("unsure");
    expect(combined?.byField).toBeUndefined();
  });

  it.each(["Metformin 500 mg - 1 tablet daily (sugar)", "Metfornin 500 mg - 1 tablet daily"])(
    "keeps a time of day's hold on a row whose own doubt is in one value (%s)",
    (line) => {
      const rows = rowsOf("BREAKFAST", "Lisinopril 10 mg - 1 tablet daily", "BEDTIME", line);
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.doubt).toBe("unsure");
        expect(row.byField).toBeUndefined();
      }
    },
  );

  it.each([
    "Lisinopril 10 mg tablet Take 1 tablet daily (pressure). Please remember the furosemide is taken every morning",
    "Lisinoprl 10 mg tablet Take 1 tablet daily with furosemide",
  ])(
    "keeps the hold of directions that speak of another medicine on a row with a value in doubt (%s)",
    (line) => {
      const row = rowsOf("Atorvastatin 20 mg tablet Take 1 tablet at bedtime", line).at(-1);
      expect(row?.doubt).toBe("unsure");
      expect(row?.byField).toBeUndefined();
    },
  );
});

describe("a line over a page's first medicine that names a place or a person", () => {
  // No shape proves a name: "Cedar Hollow Hospital" over the rows may be who printed the sheet, or where he had
  // them; "Patient: Sam Sample" is shaped as "Patient: Cannot Tolerate" is. Each holds the page for a look.
  it.each([
    "BRIARWOOD PHARMACY",
    "Cedar Hollow Hospital - Discharge Medications",
    "Visit summary - Juniper Ridge Oncology",
    "Copperfield Lane Pharmacy - Patient Profile",
    "Example Health Portal | Printed 12/20/2026",
    "Tanglewood Family Practice Printed 12/15/2026",
    "Patient: Sam Sample",
    "PATIENT: SAM SAMPLE",
    "Patient: Pat Sample DOB 02/03/1948",
    "Client: Mr. P. Sample",
    "For: Mrs. Sam Sample",
    "Medication report for J. Sample",
    "Medication list for: Sam Sample",
    "Evergreen Family Medicine Associates",
    "CEDAR HOLLOW PHARMACY  (555) 014-2200",
    "Medication Profile for: Pat Sample",
    "Larkspur Neurology Associates",
    "Patient: T. Sample",
    "PATIENT CANNOT TOLERATE",
    "MEDICATIONS PATIENT CANNOT TOLERATE",
    "Medications Patient Cannot Have",
    "Medications for: Emergency Use",
    "Medications for: Sick Days",
    "Meds for: Lunch Time",
    "MEDS FOR A MIGRAINE",
    "MEDICATIONS FOR A FLARE",
    "Dialysis Center Medications",
    "Medications - Dialysis Center",
    "Infusion Center Medications",
    "Outside Hospital Medications",
    "Historical Pharmacy List",
    "Mercy Hospital Medications",
    "Preop Clinic Medications",
    "Breakfast Group",
    "Name: Earlier Version",
    "Resident Comfort Kit",
    "Resident Emergency Kit",
  ])("ticks nothing under the line %j", (line) => {
    expect(sure(line, ...THREE)).toEqual([]);
  });

  // A stop line hidden among a letterhead's lines holds the page: the third of five, where such a rule goes wrong,
  // and first and last.
  it.each(["Stopped 12/1", "Do not give", "All on hold per Dr. Lee", "Returned to pharmacy", "Old list"])(
    "ticks nothing where %j stands among such lines",
    { timeout: 60_000 },
    (stop) => {
      const stacks = [
        ["BRIARWOOD PHARMACY", "Patient: Sam Sample", "Printed 12/02/2026", "Medication list"],
        [
          "Cedar Hollow Hospital - Discharge Medications",
          "Medications for Sam Sample",
          "Page 1",
          "Example Clinic",
        ],
        [
          "MyChart - Current Medications",
          "Profile: Sam Sample",
          "Tanglewood Family Practice",
          "Uncle Sam - medicines",
        ],
      ];
      for (const full of stacks)
        for (const at of [0, 2, 4]) {
          const lines = [...full.slice(0, at), stop, ...full.slice(at)];
          expect(sure(...lines, ...THREE), lines.join(" / ")).toEqual([]);
        }
    },
  );

  // A name is told by its place alone, so a word that may say what became of the medicines is never one, and
  // a word in no name's place holds as any unknown word does.
  it.each([
    "RETURN PHARMACY",
    "Returned Pharmacy",
    "DISCARD CLINIC",
    "Pharmacy Returns",
    "Surgery Center Medications",
    "Emergency Only Medications",
    "Spare Medications",
    "Hospice Comfort Medications",
    "Do Not Resuscitate - Example Hospice",
    "Patient: Deceased",
    "Patient: Refuses All",
    "PATIENT: REFUSES ALL",
    "Patient: Refused All",
    "Patient: Stopped Everything",
    "Patient: Discharged Home",
    "Patient: Passed Away",
    "Patient: Take None",
    "Patient: Allergic Sulfa",
    "Patient: Sam Sample Deceased",
    "Patient: Missing Doses",
    "Profile: Finished Course",
    "Client: Hold Everything",
    "For: Discarded Pile",
    "Mom Quit",
    "Dad Refuses",
    "Dr. Lee Cancelled",
    "Medications: Old Bottles",
    "Medications: Morning Only",
    "Medications - Safe Disposal",
    "Medication List - Do Not Give",
    "Medication List - Not Taking",
    "Medication List - Stop Taking",
    "Medication List - Throw Away",
    "Medication List - Morning Only",
    "Medication List - Hospital Stay",
    "MEDICATION LIST - SAFE HARBOR",
    "Sam Sample - Medication list",
    "Medications for Returned Bottles",
    "MARIGOLD EXAMPLE PHARMACY - Weekly blister pack",
    "Sunday Pharmacy",
    // Where he had them, and not at home: a place's name passes only where it opens its part of the line.
    "Medications at Cedar Hollow Hospital",
    "Medications in Cedar Hollow Hospital 12/1/2026",
    "Medications taken at Cedar Hollow Hospital",
    // A word before "care", "drugs", "Rx" or "medicine" is no place's name.
    "Acute Care Medications",
    "Critical Care Medications",
    "Intensive Care Medications",
    "Unsafe Drugs",
    "Dangerous Drugs",
    "Harmful Medicine",
    "Obsolete Rx",
    "Duplicate Rx",
    "TRANSFER RX",
    "Historical Drugs",
    // Two words written large after a title are a name only after a person's label.
    "Medications - Adverse Reactions",
    "Medication List - Adverse Reactions",
    "Medications: Known Intolerances",
    "Medications: Contra Indications",
    "Medication List - Earlier Version",
    "Medication List - Obsolete Version",
    "Medication List - Historical Use",
    "Medications - Duplicate Therapy",
    "Medications for Emergency Use",
    "Medications for Comfort Care",
    // Two words written large after a title or "for" may be a name, or what the list is: no shape tells.
    "Medications for Sam Sample",
    "Profile: Sam Sample",
    "Medication record - Sam Sample",
    "Medication Reconciliation - Pat Sample - 10/30/2026",
    "Re: Earlier Version",
    "Patient: Comfort Care",
    // A family's word with a name may be a medicine's ("Father John's Medicine").
    "Uncle Sam - medicines",
    "Grandpa Sam's meds (updated Dec 1)",
    // An hour over the rows says when they are taken.
    "9:00 PM meds",
    "Meds at 9:00 PM",
    "9:00 PM Medications",
    "Medications to take at 8:00 PM",
    "Medications 8:00 AM",
    "Meds at 9:00",
    "Meds at 9",
    "Meds @ 9",
    "Meds for 9",
    "Medications at 2000",
    "Medications to take at 2000",
    "2100 Medications",
    "0800 Meds",
    "Meds @ 2100",
    "Meds for 12/26 8:00 AM",
  ])("ticks nothing under %j", (title) => {
    expect(sure(title, ...THREE)).toEqual([]);
  });

  it("holds a name's line between medicines, where it may head what follows", () => {
    expect(sure(...KEPT, "Patient: Pat Sample", ...GONE)).toEqual([]);
    expect(sure(...KEPT, "BRIARWOOD PHARMACY", ...GONE)).toEqual([]);
  });

  // A medicine no list has, named as a place or a person might be, is never lost as a letterhead: it is a row,
  // or its line holds the page.
  it.each([
    "Bone Health at 8:00 AM",
    "Joint Health at 8:00 AM",
    "Prostate Health 8:00 AM",
    "Father John's Medicine 9:00 PM",
    "Bone Health",
    "Eye Health",
    "Refresh Eye Care",
    "Father John's Medicine",
    "Dr. Tobias Colon Cleanse",
    "Dr. Teal's Epsom",
  ])("loses no %j over the first medicine", (line) => {
    const rows = rowsOf("Mom's medications", line, ...THREE);
    // Its own row, in doubt; or a line that holds every row.
    const own = rows.find(({ source }) => source.split("\n").includes(line));
    if (own) expect(own.doubt).toBeTruthy();
    else {
      expect(rows.flatMap((row) => row.why?.lines ?? [])).toContain(line);
      expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    }
  });

  it("takes no medicine for a letterhead: a listed name or a strength makes the line a medicine's", () => {
    expect(sure("Aspirin Clinic 555-0156", ...THREE)).not.toHaveLength(3);
    const rows = rowsOf("Example Health 500 mg", ...THREE);
    expect(rows).toHaveLength(4);
  });
  // A name can't be told from a word ("Sam Sample", "Pet Rex"; "Corner Pharmacy", "Pet Clinic"), so a line over
  // the list with a word nobody knows holds it: one tap on the list's question. One of each kind three reviews
  // of a rule that tried to tell them found.
  it.each([
    "Archived medications",
    "Neighbor’s medications",
    "Used up",
    "With food",
    "Archived Medications - Sam Sample",
    "Example Pharmacy - Wrong List",
    "Patient Medication History",
    "Medications for Roommate Pat Sample",
    "Pet Rex",
    "Pet Clinic",
  ])("ticks nothing under the title %j, with a name beside it or none", (line) => {
    expect(sure(line, ...THREE)).toEqual([]);
  });
});

describe("the last medicine before a page's end, whose directions don't end as directions do", () => {
  // The next page's first line may be their end, whatever it reads as: a foot, a number to call, a heading, a
  // line met before, another medicine. So the row waits unless its directions end on a word that ends them.
  const paged = (first: string[], second: string[], foot: string[] = ["Page 1 of 2"]) =>
    target.readRows({
      lines: [
        ...[...first, ...foot].map((text) => ({ text, page: 0 })),
        ...second.map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
  const pasted = (first: string[], second: string[]) => rowsOf(...first, "Page 1 of 2", ...second);
  const METFORMIN = "Metformin 500 mg - 1 tablet twice daily";
  const NEXT = ["Lisinopril 10 mg - 1 tablet daily", "Glipizide 5 mg - 1 tablet daily"];
  const CUTS: [string, string[], string, string[]][] = [
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until you have"],
      "follow-up with Dr. Lark",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until her"],
      "next appointment on 1/5/2027",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until all"],
      "Follow-up on 1/5/2027",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until you"],
      "call the clinic at 555-555-0142",
      [],
    ],
    [
      "Warfarin",
      ["Warfarin 5 mg tablet", "Take 1 tablet by mouth daily - if bleeding occurs,"],
      "call 555-555-0142",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until seen"],
      "in clinic 555-555-0142",
      [],
    ],
    [
      "Cetirizine",
      ["Cetirizine 10 mg tablet", "Take 1 tablet by mouth daily as needed for seasonal"],
      "allergies: max 1 per day",
      [],
    ],
    [
      "Omeprazole",
      ["Omeprazole 20 mg capsule", "Take 1 capsule by mouth daily while taking"],
      "naproxen",
      [],
    ],
    [
      "Omeprazole",
      ["Omeprazole 20 mg capsule", "Take 1 capsule by mouth daily while taking"],
      "Naproxen 500 mg",
      [],
    ],
    [
      "Omeprazole",
      ["Omeprazole 20 mg capsule", "Take 1 capsule by mouth daily while taking"],
      "naproxen twice daily",
      [],
    ],
    [
      "Omeprazole",
      ["Omeprazole 20 mg capsule", "Take 1 capsule by mouth daily while taking"],
      "Allergies: Penicillin",
      ["naproxen", "Medication List"],
    ],
  ];
  it.each(CUTS)("holds %s where %j is cut from %j", (name, medicine, rest, more) => {
    for (const rows of [
      paged(["Medication List", METFORMIN, ...medicine], [rest, ...more, ...NEXT]),
      paged(["Medication List", METFORMIN, ...medicine], [rest, ...more, ...NEXT], []),
      pasted(["Medication List", METFORMIN, ...medicine], [rest, ...more, ...NEXT]),
    ])
      expect(rows.find(({ reading }) => reading.values.name === name)?.doubt).toBeTruthy();
  });

  // On one page the same lines stand with nothing between them: no foot, no page's end. The medicine waits by
  // itself (no "No" to a question ticks it), and no medicine after the line is lost under a part it never opened.
  const asking = medicationListTarget({
    matchName: (text: string) => matchDrug(text, names),
    nearestNames: (text: string) => nearestDrugs(text, names),
    genericOf: (name: string) => genericOfDrug(name, names),
    nearName: (text: string) => nearDrug(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
    ask: true,
  });
  const ONE_PAGE: [string, string[], string, string[]][] = [
    ...CUTS,
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until test"],
      "results are back",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until you have"],
      "surgery on 12/27",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until Friday's"],
      "appointment on 12/27",
      [],
    ],
    [
      "Prednisone",
      ["Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until we get"],
      "lab results back",
      [],
    ],
    ["Omeprazole", ["Omeprazole 20 mg capsule", "Take 1 capsule daily for stomach"], "problems", []],
    ["Cetirizine", ["Cetirizine 10 mg tablet", "Take 1 tablet daily for seasonal"], "allergies", []],
  ];
  it.each(ONE_PAGE)("holds %s on one page where %j is cut from %j", (name, medicine, rest, more) => {
    for (const top of ["Medication List", "Cedar Hollow Family Practice"])
      for (const reader of [target, asking]) {
        const rows = reader.readRows({
          lines: [top, METFORMIN, ...medicine, rest, ...more, ...NEXT].map((text) => ({ text })),
          barcodes: [],
        });
        const row = rows.find(({ reading }) => reading.values.name === name);
        expect(row?.doubt).toBeTruthy();
        // Never left to the question's "No": that ticks only rows the page holds.
        expect(row?.doubt === "page" && row.why?.kind === "ask").toBe(false);
      }
  });

  // What stands after the line is a row still, unless the line is a part's own name ("Allergies: Penicillin").
  it.each(ONE_PAGE.filter(([, , rest]) => !/^allergies/i.test(rest)))(
    "loses no medicine after it (%s, %j, %j)",
    (_, medicine, rest, more) => {
      const rows = rowsOf("Medication List", METFORMIN, ...medicine, rest, ...more, ...NEXT);
      const read = rows.map(({ reading }) => reading.values.name);
      expect(read).toContain("Lisinopril");
      expect(read).toContain("Glipizide");
    },
  );

  // And what it costs: under a part's own name, or with directions that end as directions do, nothing waits.
  it.each([
    [["Appointments", "Dr. Example 12/29"]],
    [["Lab Results 12/20/2026", "Sodium 140"]],
    [["Allergies: Penicillin"]],
  ])("keeps the ticks over %j", (after) => {
    const rows = rowsOf(
      "Medication List",
      METFORMIN,
      "Lisinopril 10 mg - 1 tablet daily while taking",
      ...after,
    );
    expect(rows.find(({ reading }) => reading.values.name === "Lisinopril")?.doubt).toBeTruthy();
    const whole = rowsOf("Medication List", METFORMIN, "Lisinopril 10 mg - 1 tablet daily", ...after);
    expect(whole.filter(({ doubt }) => doubt)).toEqual([]);
  });

  // A condition or a limit cut short says something of the medicine that a reason cut short doesn't.
  const WANTS = [
    "if taking",
    "while taking",
    "if blood pressure",
    "if systolic",
    "if fever over",
    "for pain unless",
    "for pain but",
    "for up",
    "for at least",
    "for only",
    "for 3 more",
    "si la presión",
    "para dolor pero",
  ];
  it.each(WANTS)("holds a medicine whose directions stop at %j, and the one straight under it", (end) => {
    for (const top of ["Medication List", "Cedar Hollow Family Practice"])
      for (const reader of [target, asking])
        for (const medicine of [
          ["Omeprazole 20 mg capsule", `Take 1 capsule by mouth daily ${end}`],
          [`Omeprazole 20 mg - 1 capsule daily ${end}`],
          ["Name: Omeprazole 20 mg capsule", `Sig: 1 capsule daily ${end}`],
        ]) {
          const under = medicine[0]!.startsWith("Name:")
            ? ["Name: Naproxen 500 mg", "Sig: twice daily"]
            : ["Naproxen 500 mg twice daily"];
          const read = (...lines: string[]) =>
            reader.readRows({ lines: lines.map((text) => ({ text })), barcodes: [] });
          const held = (rows: ReturnType<typeof read>, name: string) => {
            const row = rows.find(({ reading }) => reading.values.name === name);
            return !!row?.doubt && !(row.doubt === "page" && row.why?.kind === "ask");
          };
          const rows = read(top, METFORMIN, ...medicine, ...under, ...NEXT);
          expect(held(rows, "Omeprazole"), `${top} ${medicine[0]}`).toBe(true);
          if (under.length === 1) expect(held(rows, "Naproxen"), `${top} ${medicine[0]}`).toBe(true);
          // As the page's last line too.
          expect(held(read(top, METFORMIN, ...medicine), "Omeprazole"), `${top} last`).toBe(true);
        }
  });

  // A line under a medicine with no strength and no name the lists know proves no medicine of its own: it may
  // change how the one above is taken, whatever its first word was read as.
  it.each([
    "alternate with 2 tablets",
    "Alternate with 2 tablets",
    "Resume after 1/5",
    "Double with fever",
    "Extra 1 tablet at noon",
    "Skip Sundays",
    "Taper by 1 tablet each week",
    "Hold if dizzy",
    "half a tablet on weekends",
  ])("holds the medicine over %j, and no answer ticks it", (under) => {
    for (const top of ["Medication List", "Cedar Hollow Family Practice"])
      for (const reader of [target, asking])
        for (const medicine of [
          ["Warfarin 5 mg tablet", "Take 1 tablet by mouth daily"],
          ["Warfarin 5 mg - 1 tablet daily"],
          ["2. Warfarin 5 mg tablet: take 1 tablet daily"],
        ]) {
          const rows = reader.readRows({
            lines: [top, METFORMIN, ...medicine, under, ...NEXT].map((text) => ({ text })),
            barcodes: [],
          });
          const row = rows.find(({ reading }) => reading.values.name === "Warfarin");
          const taken = row?.reading.values.directions?.toLowerCase().includes(under.toLowerCase());
          expect(taken || !!row?.doubt, `${top} | ${medicine[0]}`).toBe(true);
          expect(!taken && row?.doubt === "page" && row.why?.kind === "ask", `${top} | ${medicine[0]}`).toBe(
            false,
          );
        }
  });

  it.each(["Fish oil with dinner", "Aspirin 81 mg daily", "Vitamin D 1000 units daily"])(
    "keeps the tick of the medicine over another one, %j",
    (under) => {
      const rows = rowsOf("Medication List", METFORMIN, "Warfarin 5 mg tablet", "Take 1 tablet daily", under);
      expect(rows.find(({ reading }) => reading.values.name === "Warfarin")?.doubt ?? null).toBeNull();
    },
  );

  // And what it costs: directions that end as whole ones do keep their tick, whatever the page goes on with.
  it.each([
    "Take 1 tablet by mouth",
    "Take 1 tablet orally",
    "1 drop in each eye",
    "Inject 10 units under the skin",
    "Apply to affected area",
    "Dissolve 1 tablet under the tongue",
    "1 spray in each nostril",
    "1 tableta por vía oral",
    "1 tableta por la boca",
    "Take 1 tablet daily for diabetes",
    "1 tablet every 6 hours as needed for pain",
    "1 tablet at bedtime for sleep",
  ])("keeps the tick of %j, whatever follows", (directions) => {
    for (const after of [
      [],
      NEXT,
      ["Questions? Call 555-555-0142"],
      ["555-555-0142"],
      ["Allergies: Penicillin"],
    ])
      for (const medicine of [
        ["Losartan 50 mg tablet", directions],
        [`Losartan 50 mg - ${directions}`],
        ["Name: Losartan 50 mg tablet", `Sig: ${directions}`],
      ]) {
        const rows = rowsOf("Medication List", METFORMIN, ...medicine, ...after);
        const row = rows.find(({ reading }) => reading.values.name === "Losartan");
        expect(row?.reading.values.directions, `${medicine[0]} ${after[0]}`).toBeTruthy();
        expect(row?.doubt ?? null, `${medicine[0]} | ${after[0]}`).toBeNull();
      }
  });

  it("holds it where the end is a line met before, in any letters", () => {
    for (const read of [paged, pasted]) {
      const rows = read(
        [
          "Medications",
          METFORMIN,
          "Levothyroxine 50 mcg tablet",
          "Take 1 tablet by mouth daily 1 hour before other",
        ],
        ["medications", ...NEXT],
      );
      expect(rows.find(({ reading }) => reading.values.name === "Levothyroxine")?.doubt).toBeTruthy();
    }
  });

  it.each([
    ["LEVOTHYROXINE 50 MCG TABLET", "TAKE 1 TABLET BY MOUTH DAILY 1 HOUR BEFORE OTHER", ["MEDICATIONS"]],
    ["CETIRIZINE 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY AS NEEDED FOR SEASONAL", ["ALLERGIES"]],
    ["PREDNISONE 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY UNTIL LAB", ["RESULTS", "MEDICATION LIST"]],
    ["PREDNISONE 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY FOR LUNG", ["PROBLEMS", "MEDICATION LIST"]],
    [
      "PREDNISONE 10 MG TABLET",
      "TAKE 1 TABLET BY MOUTH DAILY STARTING 3 DAYS AFTER EYE",
      ["SURGERY", "MEDICATION LIST"],
    ],
  ])("holds %j in a list all in capitals where %j is cut off", (medicine, directions, top) => {
    for (const read of [paged, pasted]) {
      const rows = read(
        [
          "MEDICATION LIST",
          "METFORMIN 500 MG TABLET TAKE 1 TABLET BY MOUTH TWICE DAILY",
          medicine,
          directions,
        ],
        [
          ...top,
          "LISINOPRIL 10 MG TABLET TAKE 1 TABLET BY MOUTH DAILY",
          "GLIPIZIDE 5 MG TABLET TAKE 1 TABLET BY MOUTH DAILY",
        ],
      );
      expect(rows[1]?.doubt).toBeTruthy();
    }
  });

  // A number ends nothing: "for 10" wants its days, "every 6" its hours.
  it.each(["Take 1 tablet daily for 10", "Take 1 tablet every 6", "Take 2"])(
    "holds %j before a page's end",
    (directions) => {
      const rows = paged(
        ["Medication List", METFORMIN, "Prednisone 10 mg tablet", directions],
        ["Medication List", ...NEXT],
      );
      expect(rows.find(({ reading }) => reading.values.name === "Prednisone")?.doubt).toBeTruthy();
    },
  );

  it("holds a medicine that opens a page in a small letter after directions left open", () => {
    const rows = paged(
      [
        "Medication List",
        METFORMIN,
        "Omeprazole 20 mg capsule",
        "Take 1 capsule by mouth daily while taking",
      ],
      ["naproxen twice daily", ...NEXT],
    );
    expect(rows.find(({ reading }) => reading.values.name === "Naproxen")?.doubt).toBeTruthy();
  });

  // And what it costs: directions that end as directions do keep their tick at a page's end.
  it.each([
    "Take 1 tablet by mouth daily",
    "Take 1 tablet at bedtime",
    "Take 1 tablet twice a day with meals",
    "Take 1 tablet every 8 hours as needed",
    "Take 1 tablet daily for 7 days",
    "Take 1 tablet every morning",
  ])("keeps the tick of %j before a page's end", (directions) => {
    const rows = paged(
      ["Medication List", METFORMIN, "Prednisone 10 mg tablet", directions],
      ["Medication List", ...NEXT],
    );
    expect(rows.filter(({ doubt }) => doubt)).toEqual([]);
  });
});

describe("a row whose words name another row's medicine", () => {
  // "Eliquis … (replaces warfarin)" says something of the warfarin: what, no list of words closes. Both wait.
  const said = (line: string, under?: string) =>
    rowsOf(
      "Lisinopril 10 mg - 1 tablet daily",
      "Warfarin 5 mg - 1 tablet daily",
      line,
      ...(under ? [under] : []),
      "Metformin 500 mg - 1 tablet twice daily",
    );
  it.each([
    ["Eliquis 5 mg - 1 tablet twice daily (replaces warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily, replaces warfarin"],
    ["Eliquis 5 mg - 1 tablet twice daily (replacing warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily (replacement for warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily (instead of warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily (in place of warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily (was on warfarin)"],
    ["Eliquis 5 mg - 1 tablet twice daily - start when warfarin is done"],
    ["Eliquis 5 mg - 1 tablet twice daily. Do not take with warfarin"],
    ["Eliquis 5 mg - 1 tablet twice daily (replaces Coumadin)"],
    ["Eliquis 5 mg tablet", "Take 1 tablet by mouth twice daily. This replaces warfarin."],
    ["Eliquis 5 mg - 1 tablet twice daily", "Replaces: warfarin"],
    // A letter off, as a family types it.
    ["Eliquis 5 mg - 1 tablet twice daily (replaces warfrin)"],
    ["Eliquis 5 mg - 1 tablet twice daily (replaces warfarn)"],
  ])("leaves the warfarin for a look beside %j", (...lines: string[]) => {
    const rows = said(lines[0]!, lines[1]);
    expect(rows.find(({ reading }) => reading.values.name === "Warfarin")?.doubt).toBeTruthy();
    expect(
      rows.find(({ reading }) => /Eliquis|Apixaban/i.test(reading.values.name ?? ""))?.doubt,
    ).toBeTruthy();
  });

  it("leaves the medicine a table's directions name for a look", () => {
    const rows = target.readRows({
      lines: [
        "Medication\tDose\tDirections",
        "Lisinopril\t10 mg\t1 tablet daily",
        "Losartan\t50 mg\t1 tablet daily (instead of lisinopril)",
        "Metformin\t500 mg\t1 tablet twice daily",
      ].map((text) => ({ text })),
      barcodes: [],
    });
    expect(rows.find(({ reading }) => reading.values.name === "Lisinopril")?.doubt).toBeTruthy();
  });

  // By a short name, by a name of two words, by its first word alone, by the generic of the brand listed.
  it.each([
    ["Aspirin 81 mg - 1 tablet daily", "Clopidogrel 75 mg - 1 tablet daily (replaces ASA)"],
    ["ASA 81 mg - 1 tablet daily", "Clopidogrel 75 mg - 1 tablet daily (replaces ASA)"],
    ["Clopidogrel 75 mg - 1 tablet daily (replaces ASA)", "Aspirin 81 mg - 1 tablet daily"],
    [
      "Potassium chloride 20 mEq - 1 tablet daily",
      "Spironolactone 25 mg - 1 tablet daily (replaces potassium chloride)",
    ],
    [
      "Potassium chloride 20 mEq - 1 tablet daily",
      "Spironolactone 25 mg - 1 tablet daily (replaces potassium)",
    ],
    [
      "Isosorbide mononitrate 30 mg - 1 tablet daily",
      "Ranolazine 500 mg - 1 tablet twice daily (replaces isosorbide mononitrate)",
    ],
    [
      "Magnesium oxide 400 mg - 1 tablet daily",
      "Magnesium glycinate 200 mg - 1 capsule daily (replaces magnesium oxide)",
    ],
    [
      "Lantus 100 units/mL - 20 units at bedtime",
      "Tresiba 100 units/mL - 18 units daily (replaces insulin glargine)",
    ],
    ["Folic acid 1 mg - 1 tablet daily", "Eliquis 5 mg - 1 tablet twice daily (replaces folic acid)"],
    ["Fish oil 1000 mg - 1 capsule daily", "Eliquis 5 mg - 1 tablet twice daily (replaces fish oil)"],
    ["Vitamin D3 1000 units - 1 tablet daily", "Eliquis 5 mg - 1 tablet twice daily (replaces vitamin D3)"],
    ["Vitamin B12 1000 mcg - 1 tablet daily", "Eliquis 5 mg - 1 tablet twice daily (replaces B12)"],
    [
      "Ferrous sulfate 325 mg - 1 tablet daily",
      "Eliquis 5 mg - 1 tablet twice daily (replaces ferrous sulfate)",
    ],
    ["Lisinopril 10 mg - 1 tablet daily", "Losartan 50 mg - 1 tablet daily (replaces lisinipril)"],
  ])("leaves the first medicine of %j and %j for a look", (...lines) => {
    const rows = rowsOf("Metformin 500 mg - 1 tablet twice daily", ...lines);
    const first = lines.find((line) => !line.includes("replaces"))!;
    expect(rows.find(({ source }) => source.split("\n").includes(first))?.doubt).toBeTruthy();
    expect(rows[0]?.doubt).toBeFalsy();
  });

  it("leaves both for a look where a table's directions name a medicine by its short name", () => {
    const rows = target.readRows({
      lines: [
        "Medication\tDose\tDirections",
        "Aspirin\t81 mg\t1 tablet daily",
        "Clopidogrel\t75 mg\t1 tablet daily (instead of ASA)",
      ].map((text) => ({ text })),
      barcodes: [],
    });
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it("keeps the ticks of two medicines that share a word of their names", () => {
    expect(
      sure(
        "Vitamin D3 1000 units - 1 tablet daily",
        "Vitamin B12 1000 mcg - 1 tablet daily",
        "Magnesium oxide 400 mg - 1 tablet daily",
        "Magnesium glycinate 200 mg - 1 capsule at bedtime",
      ),
    ).toHaveLength(4);
  });

  it("keeps the ticks of a brand beside its own generic, and of rows that name no other", () => {
    expect(sure("Furosemide (Lasix) 40 mg - 1 tablet daily", ...THREE)).toHaveLength(4);
  });
});

describe("a doctor's name atop the next page that holds a medicine's", () => {
  const read = (line: string, reader = target) =>
    reader.readRows({
      lines: [
        { text: "Lisinopril 10 mg - 1 tablet daily", page: 1 },
        { text: "Metformin 500 mg - 1 tablet twice daily", page: 1 },
        { text: "Appointments", page: 1 },
        { text: line, page: 2 },
      ],
      barcodes: [],
    });

  it.each(["Dr. Lee Coumadin January 5", "Dr. Coumadin January 5", "Dra. Ana Lipitor, January 5"])(
    "%s holds the page before",
    (line) => {
      for (const reader of [target, asking])
        expect(read(line, reader).filter(({ doubt }) => !doubt)).toEqual([]);
    },
  );

  it.each(["Dr. Sam Example, January 5", "Dr. Lee January 5", "Dr. Maria Garcia Lopez January 5"])(
    "%s holds nothing",
    (line) => {
      expect(read(line).map(({ doubt }) => doubt)).toEqual([undefined, undefined]);
    },
  );
});
