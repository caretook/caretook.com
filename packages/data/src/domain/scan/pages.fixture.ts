import type { ScanLine } from "./scanText";
import type { ScanKind } from "./whatIsIt";

// Made-up pages: no real person, clinic, pharmacy, portal or prescription. Each
// is the lines a phone or a paste would give, with the rows that are right. The
// rules' tests read them; no index exports this, so the app never carries it.

export type FixtureRow = {
  /** What's right, as a reading has it. A field left out isn't read, or isn't on the page. */
  values: Record<string, string>;
  /** Fields seen but not settled: empty, and marked. */
  unsure?: readonly string[];
  doubt?: "stopped" | "unsure";
};
export type FixturePage = {
  id: string;
  /** What it is, or `none`: a page nothing here should read. */
  kind: ScanKind | "none";
  lines: readonly ScanLine[];
  rows: readonly FixtureRow[];
};

/** The short list of medicine names these pages are read with. */
export const PAGE_DRUGS: readonly string[] = [
  "Acetaminophen (Tylenol)",
  "Albuterol (Ventolin, ProAir)",
  "Amlodipine (Norvasc)",
  "Aspirin",
  "Atorvastatin (Lipitor)",
  "Furosemide (Lasix)",
  "Gabapentin (Neurontin)",
  "Hydrochlorothiazide",
  "Hydrocodone",
  "Levothyroxine (Synthroid)",
  "Lisinopril (Zestril)",
  "Losartan (Cozaar)",
  "Metformin (Glucophage)",
  "Metoprolol (Lopressor, Toprol)",
  "Omeprazole (Prilosec)",
  "Penicillin",
  "Potassium chloride",
  "Sertraline (Zoloft)",
  "Warfarin (Coumadin)",
];

/** A line printed at a place on a made-up page: 10 wide a letter, rows 24 apart, 18 high. */
export const at = (x: number, y: number, text: string): ScanLine => ({
  text,
  box: { x, y: y * 24, width: text.length * 10, height: 18 },
});
/** Lines as pasted: no places, a tab between a table's cells. */
export const typed = (...lines: string[]): ScanLine[] => lines.map((text) => ({ text }));

/**
 * A page as a phone held at an angle gives it: turned by `turn`, its rows fanning out by `fan` a unit down the
 * page, each line saying its own lean. What `level` (scanText.ts) is given.
 */
export const photographed = (lines: readonly ScanLine[], turn: number, fan: number): ScanLine[] =>
  lines.map((line) => {
    const { x, y, width, height } = line.box!;
    const [cx, cy] = [x + width / 2, y + height / 2];
    const lean = fan * (cy - 200);
    const down = cy + Math.tan(lean) * (cx - 300);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const [px, py] = [cx * cos - down * sin, down * cos + cx * sin];
    return {
      text: line.text,
      tilt: turn + lean,
      box: { x: px - width / 2, y: py - height / 2, width, height },
    };
  });

const PHARMACY_TABLE: readonly ScanLine[] = [
  at(0, 0, "MAPLE EXAMPLE PHARMACY"),
  at(0, 1, "Medication profile"),
  at(0, 2, "Patient: AVERY SAMPLEWOOD"),
  at(320, 2, "DOB: 03/14/1948"),
  at(0, 3, "12 Sample Lane, Faketown"),
  at(0, 5, "Medication"),
  at(260, 5, "Strength"),
  at(370, 5, "Directions"),
  at(680, 5, "Prescriber"),
  at(860, 5, "Last filled"),
  at(0, 6, "LISINOPRIL TAB"),
  at(260, 6, "10 MG"),
  at(370, 6, "TAKE 1 TABLET BY MOUTH DAILY"),
  at(680, 6, "PLACEHOLDER, R"),
  at(860, 6, "12/04/2026"),
  at(0, 7, "METFORMIN HCL TAB"),
  at(260, 7, "500 MG"),
  at(370, 7, "TAKE 1 TABLET BY MOUTH TWICE"),
  at(680, 7, "PLACEHOLDER, R"),
  at(860, 7, "11/18/2026"),
  at(370, 8, "DAILY WITH MEALS"),
  at(0, 9, "ATORVASTATIN TAB"),
  at(260, 9, "40 MG"),
  at(370, 9, "TAKE 1 TABLET AT BEDTIME"),
  at(680, 9, "EXAMPLESON, L"),
  at(860, 9, "12/03/2026"),
  at(0, 10, "GABAPENTIN CAP"),
  at(260, 10, "300 MG"),
  at(370, 10, "TAKE 1 CAPSULE BY MOUTH"),
  at(680, 10, "EXAMPLESON, L"),
  at(860, 10, "10/27/2026"),
  at(370, 11, "THREE TIMES DAILY"),
  at(400, 15, "Page 1 of 1"),
];
const PHARMACY_ROWS: readonly FixtureRow[] = [
  {
    values: {
      name: "Lisinopril",
      strength: "10 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET BY MOUTH DAILY",
    },
  },
  {
    values: {
      name: "Metformin HCl",
      strength: "500 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET BY MOUTH TWICE DAILY WITH MEALS",
    },
  },
  {
    values: {
      name: "Atorvastatin",
      strength: "40 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET AT BEDTIME",
    },
  },
  {
    values: {
      name: "Gabapentin",
      strength: "300 mg",
      form: "capsule",
      directions: "TAKE 1 CAPSULE BY MOUTH THREE TIMES DAILY",
    },
  },
];

const PORTAL_LINES = [
  "Your medication list",
  "Printed for Jordan Testerly",
  "lisinopril 10 MG tablet",
  "Commonly known as: ZESTRIL",
  "Take 1 tablet (10 mg total) by mouth daily.",
  "metformin (GLUCOPHAGE) 500 MG tablet",
  "Take 1 tablet by mouth twice daily with",
  "breakfast and supper.",
  "atorvastatin 40 MG tablet",
  "Commonly known as: LIPITOR",
  "Take 1 tablet by mouth at bedtime.",
  "albuterol 90 mcg inhaler",
  "Commonly known as: VENTOLIN",
  "Inhale 2 puffs every 4 hours as needed for wheezing.",
];
const PORTAL_ROWS: readonly FixtureRow[] = [
  {
    values: {
      name: "Lisinopril",
      strength: "10 mg",
      form: "tablet",
      directions: "Take 1 tablet (10 mg total) by mouth daily.",
    },
  },
  {
    values: {
      name: "Metformin",
      strength: "500 mg",
      form: "tablet",
      directions: "Take 1 tablet by mouth twice daily with breakfast and supper.",
    },
  },
  {
    values: {
      name: "Atorvastatin",
      strength: "40 mg",
      form: "tablet",
      directions: "Take 1 tablet by mouth at bedtime.",
    },
  },
  {
    values: {
      name: "Albuterol",
      strength: "90 mcg",
      form: "inhaler",
      directions: "Inhale 2 puffs every 4 hours as needed for wheezing.",
    },
  },
];

export const MEDICATION_PAGES: readonly FixturePage[] = [
  // A pharmacy's printout in columns, a cell's second line under its first.
  { id: "PharmacyTable", kind: "medicationList", lines: PHARMACY_TABLE, rows: PHARMACY_ROWS },
  // The same page, photographed by a hand that held the phone neither square nor flat to it.
  {
    id: "PharmacyTablePhoto",
    kind: "medicationList",
    lines: photographed(PHARMACY_TABLE, 0.12, 0.0003),
    rows: PHARMACY_ROWS,
  },
  // A portal's list: each medicine a few lines, the brand under the name or in brackets beside it.
  {
    id: "PortalList",
    kind: "medicationList",
    lines: PORTAL_LINES.map((text, y) => at(0, y, text)),
    rows: PORTAL_ROWS,
  },
  { id: "PortalListPasted", kind: "medicationList", lines: typed(...PORTAL_LINES), rows: PORTAL_ROWS },
  // A table copied from a web page: a tab between cells, an empty cell where a medicine has no directions.
  {
    id: "TablePasted",
    kind: "medicationList",
    lines: typed(
      "Medication\tDose\tInstructions\tStatus",
      "Lisinopril 10 mg tablet\t10 mg\tTake 1 tablet by mouth daily\tActive",
      "Aspirin 81 mg tablet\t81 mg\t\tActive",
      "Warfarin 5 mg tablet\t5 mg\t1 tablet by mouth every evening\tDiscontinued",
    ),
    rows: [
      {
        values: {
          name: "Lisinopril",
          strength: "10 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth daily",
        },
      },
      { values: { name: "Aspirin", strength: "81 mg", form: "tablet" } },
      {
        values: {
          name: "Warfarin",
          strength: "5 mg",
          form: "tablet",
          directions: "1 tablet by mouth every evening",
        },
        doubt: "stopped",
      },
    ],
  },
  // Three parts: what is taken, what was stopped, what can't be taken.
  {
    id: "Stopped",
    kind: "medicationList",
    lines: [
      at(0, 0, "Current medications"),
      at(0, 1, "Amlodipine 5 mg tablet"),
      at(20, 2, "Take 1 tablet by mouth every evening"),
      at(0, 3, "Sertraline HCl 50 mg tablet"),
      at(20, 4, "Take 1 tablet by mouth once daily"),
      at(0, 5, "Furosemide 20 mg tablet"),
      at(20, 6, "Take 1 tablet by mouth every morning"),
      at(20, 7, "Status: Discontinued 11/02/2026"),
      at(0, 9, "Discontinued medications"),
      at(0, 10, "Warfarin 5 mg tablet"),
      at(20, 11, "Take 1 tablet by mouth every evening"),
      at(0, 12, "Omeprazole 20 mg capsule"),
      at(20, 13, "Take 1 capsule by mouth before breakfast"),
      at(0, 15, "Allergies"),
      at(0, 16, "Penicillin"),
      at(20, 17, "Reaction: hives"),
      at(0, 18, "Aspirin"),
      at(20, 19, "Reaction: upset stomach"),
    ],
    rows: [
      {
        values: {
          name: "Amlodipine",
          strength: "5 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every evening",
        },
      },
      {
        values: {
          name: "Sertraline HCl",
          strength: "50 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth once daily",
        },
      },
      {
        values: {
          name: "Furosemide",
          strength: "20 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every morning",
        },
        doubt: "stopped",
      },
      {
        values: {
          name: "Warfarin",
          strength: "5 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every evening",
        },
        doubt: "stopped",
      },
      {
        values: {
          name: "Omeprazole",
          strength: "20 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth before breakfast",
        },
        doubt: "stopped",
      },
    ],
  },
  // A name no list has, a strength misread, a line that is nobody's, and a strength said two ways.
  {
    id: "Unsure",
    kind: "medicationList",
    lines: [
      at(0, 0, "Medications"),
      at(0, 1, "Losartan 50 mg tablet"),
      at(20, 2, "Take 1 tablet by mouth daily"),
      at(0, 3, "Zyxoprane 25 mg capsule"),
      at(20, 4, "Take 1 capsule by mouth at bedtime"),
      at(0, 5, "Lisinopril 1O mg tablet"),
      at(20, 6, "Take 1 tablet by mouth daily"),
      at(0, 7, "Gabapentin 300 mg capsule"),
      at(20, 8, "Take 1 capsule by mouth three times daily"),
      at(20, 9, "Qvx brand elixir two spoonfuls"),
      at(0, 10, "Amlodipine 2.5 mg tablet"),
      at(260, 10, "25 mg"),
      at(20, 11, "Take 1 tablet by mouth every evening"),
      at(0, 12, "Metformin"),
      at(0, 13, "Atorvastatin 40 mg tablet"),
      at(20, 14, "Take 1 tablet by mouth every"),
    ],
    rows: [
      {
        values: {
          name: "Losartan",
          strength: "50 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth daily",
        },
      },
      {
        values: {
          nameRead: "Zyxoprane",
          strength: "25 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth at bedtime",
        },
      },
      // "1O" is no number: the strength isn't read, and with it the line isn't known to be this medicine's.
      {
        values: { nameRead: "Lisinopril", form: "tablet", directions: "Take 1 tablet by mouth daily" },
        doubt: "unsure",
      },
      {
        values: {
          name: "Gabapentin",
          strength: "300 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth three times daily",
        },
        doubt: "unsure",
      },
      {
        values: { name: "Amlodipine", form: "tablet", directions: "Take 1 tablet by mouth every evening" },
        unsure: ["strength"],
        doubt: "unsure",
      },
      { values: { name: "Metformin" }, doubt: "unsure" },
      // Cut off by the page's edge: directions that need another word are no directions.
      { values: { name: "Atorvastatin", strength: "40 mg", form: "tablet" }, doubt: "unsure" },
    ],
  },
  {
    id: "Spanish",
    kind: "medicationList",
    lines: [
      at(0, 0, "Lista de medicamentos"),
      at(0, 1, "Omeprazole 20 mg capsula"),
      at(20, 2, "Tome 1 capsula por via oral una vez al dia"),
      at(20, 3, "antes del desayuno"),
      at(0, 4, "Metformin 500 mg tableta"),
      at(20, 5, "Tome 1 tableta dos veces al dia con las comidas"),
      at(0, 7, "Medicamentos suspendidos"),
      at(0, 8, "Furosemide 20 mg tableta"),
      at(20, 9, "Tome 1 tableta cada manana"),
      at(0, 11, "Alergias"),
      at(0, 12, "Penicillin"),
    ],
    rows: [
      {
        values: {
          name: "Omeprazole",
          strength: "20 mg",
          form: "capsule",
          directions: "Tome 1 capsula por via oral una vez al dia antes del desayuno",
        },
      },
      {
        values: {
          name: "Metformin",
          strength: "500 mg",
          form: "tablet",
          directions: "Tome 1 tableta dos veces al dia con las comidas",
        },
      },
      {
        values: {
          name: "Furosemide",
          strength: "20 mg",
          form: "tablet",
          directions: "Tome 1 tableta cada manana",
        },
        doubt: "stopped",
      },
    ],
  },
  // Each medicine and how to take it on one line, a long one going on under itself.
  {
    id: "OneLine",
    kind: "medicationList",
    lines: [
      at(0, 0, "1. Lisinopril 10 mg tablet - take 1 tablet by mouth daily"),
      at(0, 1, "2. Metoprolol succinate ER 25 mg tablet: take 1 tablet by mouth at bedtime"),
      at(0, 2, "3. Potassium chloride ER 10 mEq tablet, take 1 tablet by mouth twice daily"),
      at(30, 3, "with food"),
      at(0, 4, "4. Hydrocodone-acetaminophen 5-325 mg tablet take 1 tablet every 6 hours as needed for pain"),
      at(0, 5, "5. Aspirin 81 mg"),
    ],
    rows: [
      {
        values: {
          name: "Lisinopril",
          strength: "10 mg",
          form: "tablet",
          directions: "take 1 tablet by mouth daily",
        },
      },
      {
        values: {
          name: "Metoprolol succinate ER",
          strength: "25 mg",
          form: "tablet",
          directions: "take 1 tablet by mouth at bedtime",
        },
      },
      {
        values: {
          name: "Potassium chloride ER",
          strength: "10 mEq",
          form: "tablet",
          directions: "take 1 tablet by mouth twice daily with food",
        },
      },
      {
        values: {
          name: "Hydrocodone-acetaminophen",
          strength: "5-325 mg",
          form: "tablet",
          directions: "take 1 tablet every 6 hours as needed for pain",
        },
      },
      { values: { name: "Aspirin", strength: "81 mg" } },
    ],
  },
  // Two lists side by side, their rows level: nothing of one belongs to the other.
  {
    id: "TwoColumns",
    kind: "medicationList",
    lines: [
      at(120, 0, "Medicines taken at home"),
      at(0, 1, "Lisinopril 10 mg tablet"),
      at(500, 1, "Atorvastatin 40 mg tablet"),
      at(0, 2, "Take 1 tablet by mouth daily"),
      at(500, 2, "Take 1 tablet at bedtime"),
      at(0, 3, "Metformin 500 mg tablet"),
      at(500, 3, "Gabapentin 300 mg capsule"),
      at(0, 4, "Take 1 tablet twice daily"),
      at(500, 4, "Take 1 capsule three times daily"),
    ],
    rows: [
      {
        values: {
          name: "Lisinopril",
          strength: "10 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth daily",
        },
      },
      {
        values: {
          name: "Metformin",
          strength: "500 mg",
          form: "tablet",
          directions: "Take 1 tablet twice daily",
        },
      },
      {
        values: {
          name: "Atorvastatin",
          strength: "40 mg",
          form: "tablet",
          directions: "Take 1 tablet at bedtime",
        },
      },
      {
        values: {
          name: "Gabapentin",
          strength: "300 mg",
          form: "capsule",
          directions: "Take 1 capsule three times daily",
        },
      },
    ],
  },
  // A table whose cells are set in the middle of their rows: a name stands beside the middle of its directions.
  {
    id: "MiddleTable",
    kind: "medicationList",
    lines: [
      at(0, 0, "Medicine"),
      at(300, 0, "How to take it"),
      at(600, 0, "Reason"),
      at(300, 1.5, "Take 1 tablet by mouth"),
      at(0, 2, "Lisinopril 10 mg tablet"),
      at(600, 2, "Blood pressure"),
      at(300, 2.5, "every morning"),
      at(300, 4, "Take 1 capsule by mouth"),
      at(0, 5, "Gabapentin 300 mg capsule"),
      at(600, 5, "Nerve pain"),
      at(300, 5, "three times daily"),
      at(300, 6, "with food"),
      at(0, 7.5, "Aspirin 81 mg tablet"),
      at(300, 7.5, "Take 1 tablet daily"),
      at(600, 7.5, "Heart"),
    ],
    rows: [
      {
        values: {
          name: "Lisinopril",
          strength: "10 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every morning",
        },
      },
      {
        values: {
          name: "Gabapentin",
          strength: "300 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth three times daily with food",
        },
      },
      { values: { name: "Aspirin", strength: "81 mg", form: "tablet", directions: "Take 1 tablet daily" } },
    ],
  },
  // How much is taken, not the tablet's strength: read, and left for the person to tick.
  {
    id: "DoseTable",
    kind: "medicationList",
    lines: [
      at(0, 0, "Medication"),
      at(260, 0, "Dose"),
      at(370, 0, "Frequency"),
      at(0, 1, "Lisinopril"),
      at(260, 1, "10 mg"),
      at(370, 1, "Daily"),
      at(0, 2, "Metformin 500 mg tablet"),
      at(260, 2, "1000 mg"),
      at(370, 2, "Twice daily"),
    ],
    rows: [
      { values: { name: "Lisinopril", strength: "10 mg" }, doubt: "unsure" },
      { values: { name: "Metformin", strength: "500 mg", form: "tablet" } },
    ],
  },
];

/** Pages that are none of what a scan reads: nothing may come of them. */
export const OTHER_PAGES: readonly FixturePage[] = [
  {
    id: "Words",
    kind: "none",
    lines: typed(
      "Notes from the visit on Tuesday",
      "The doctor would like to see how the new routine goes",
      "before changing anything. Come back in six weeks.",
      "Bring the blood pressure log and a list of questions.",
    ),
    rows: [],
  },
  {
    id: "Results",
    kind: "none",
    lines: [
      at(0, 0, "Lab results"),
      at(0, 1, "Test"),
      at(200, 1, "Result"),
      at(360, 1, "Range"),
      at(0, 2, "Glucose"),
      at(200, 2, "95 mg/dL"),
      at(360, 2, "70 - 99"),
      at(0, 3, "Potassium chloride"),
      at(200, 3, "4.1 mEq/L"),
      at(360, 3, "3.5 - 5.1"),
    ],
    rows: [],
  },
];
