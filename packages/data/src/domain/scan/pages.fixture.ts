import type { ScanLine } from "./scanText";
import type { ScanKind } from "./whatIsIt";

// Made-up pages: no real person, clinic, pharmacy, portal or prescription. Each
// is the lines a phone or a paste would give, with the rows that are right. The
// rules' tests read them; no index exports this, so the app never carries it.

export type FixtureRow = {
  /** What's right, as a reading has it. A field left out isn't read, or isn't on the page. */
  values: Record<string, string>;
  /** Fields not settled: empty and marked, or filled and the ones the row's doubt is about. */
  unsure?: readonly string[];
  doubt?: "stopped" | "unsure" | "page";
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
/** A short list as typed, each row read whole: a line added to it that gives no row is what is tried. */
export const TYPED_LIST: readonly string[] = [
  "Medications",
  "Aspirin 81 mg tablet",
  "Take 1 tablet daily",
  "Atorvastatin 20 mg tablet",
  "Take 1 tablet at bedtime",
];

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
    doubt: "page",
  },
  {
    values: {
      name: "Metformin HCl",
      strength: "500 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET BY MOUTH TWICE DAILY WITH MEALS",
    },
    doubt: "page",
  },
  {
    values: {
      name: "Atorvastatin",
      strength: "40 mg",
      form: "tablet",
      directions: "TAKE 1 TABLET AT BEDTIME",
    },
    doubt: "page",
  },
  {
    values: {
      name: "Gabapentin",
      strength: "300 mg",
      form: "capsule",
      directions: "TAKE 1 CAPSULE BY MOUTH THREE TIMES DAILY",
    },
    doubt: "page",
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
    doubt: "page",
  },
  {
    values: {
      name: "Metformin",
      strength: "500 mg",
      form: "tablet",
      directions: "Take 1 tablet by mouth twice daily with breakfast and supper.",
    },
    doubt: "page",
    // "(GLUCOPHAGE)", between the name and its strength, is its brand.
  },
  {
    values: {
      name: "Atorvastatin",
      strength: "40 mg",
      form: "tablet",
      directions: "Take 1 tablet by mouth at bedtime.",
    },
    doubt: "page",
  },
  {
    values: {
      name: "Albuterol",
      strength: "90 mcg",
      form: "inhaler",
      directions: "Inhale 2 puffs every 4 hours as needed for wheezing.",
    },
    doubt: "page",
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
      // No directions where the page's other rows have them: a line may be lost.
      {
        values: { name: "Aspirin", strength: "81 mg", form: "tablet" },
        unsure: ["directions"],
        doubt: "unsure",
      },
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
        doubt: "page",
      },
      {
        values: {
          name: "Sertraline HCl",
          strength: "50 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth once daily",
        },
        doubt: "page",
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
  // A name no list has, a strength misread, a line that is nobody's, and a strength said two ways. Filling
  // first, what was read shows; a row comes in doubt (unticked) only where it can't be made sense of.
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
    // One medicine has no line of directions, so whose each such line is goes unproved: no row is sure.
    rows: [
      {
        values: {
          name: "Losartan",
          strength: "50 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth daily",
        },
        doubt: "page",
      },
      {
        values: {
          nameRead: "Zyxoprane",
          strength: "25 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth at bedtime",
        },
        doubt: "page",
      },
      // "1O" is a nought read as the letter: filled as "10 mg", and the row in doubt for the person to look at.
      {
        values: {
          name: "Lisinopril",
          strength: "10 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth daily",
        },
        unsure: ["strength"],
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
      // A strength said two ways: the first is filled, for the person to see before saving.
      {
        values: {
          name: "Amlodipine",
          strength: "2.5 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every evening",
        },
        doubt: "unsure",
      },
      { values: { name: "Metformin" }, unsure: ["directions"], doubt: "unsure" },
      // Cut off by the page's edge: what was read is filled, for the person to finish.
      {
        values: {
          name: "Atorvastatin",
          strength: "40 mg",
          form: "tablet",
          directions: "Take 1 tablet by mouth every",
        },
        // Directions that end wanting more are the row's own doubt.
        doubt: "unsure",
      },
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
        doubt: "page",
      },
      {
        values: {
          name: "Metformin",
          strength: "500 mg",
          form: "tablet",
          directions: "Tome 1 tableta dos veces al dia con las comidas",
        },
        doubt: "page",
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
      { values: { name: "Aspirin", strength: "81 mg" }, unsure: ["directions"], doubt: "unsure" },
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
          reason: "Blood pressure",
        },
        // What it is for stands whole under a column the list names for it: read into its own value, in no doubt.
      },
      {
        values: {
          name: "Gabapentin",
          strength: "300 mg",
          form: "capsule",
          directions: "Take 1 capsule by mouth three times daily with food",
          reason: "Nerve pain",
        },
      },
      {
        values: {
          name: "Aspirin",
          strength: "81 mg",
          form: "tablet",
          directions: "Take 1 tablet daily",
          reason: "Heart",
        },
      },
    ],
  },
  // How much is taken, not the tablet's strength: read, and left for the person to tick. How often is a part
  // of how it is taken.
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
      // A Dose column's cell is how much is taken: with no count beside it, all the page says of how much.
      { values: { name: "Lisinopril", strength: "10 mg", directions: "Daily" } },
      // "1000 mg" went into no value.
      {
        values: { name: "Metformin", strength: "500 mg", form: "tablet", directions: "Twice daily" },
        doubt: "unsure",
      },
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
  {
    // Sentences that name medicines, on a page that lists none: a row would be made of a mention.
    id: "VisitNote",
    kind: "none",
    lines: typed(
      "Visit summary for Tuesday",
      "She has started lisinopril and feels less dizzy.",
      "Dr. Lark stopped the warfarin after the fall.",
      "We talked about tylenol if her knee hurts.",
      "Care plan: keep the blood pressure log, walk daily.",
      "Next appointment in six weeks.",
    ),
    rows: [],
  },
];

// ---------------------------------------------------------------------------
// Pages of contacts
// ---------------------------------------------------------------------------

const CARE_TEAM: readonly ScanLine[] = [
  at(0, 0, "Care Team"),
  at(0, 1, "Patient: AVERY SAMPLEWOOD"),
  at(320, 1, "DOB: 03/14/1948"),
  at(0, 3, "Mira Lark, MD"),
  at(0, 4, "Primary Care Provider"),
  at(0, 5, "Maple Example Clinic"),
  at(0, 6, "100 Example St, Suite 2"),
  at(0, 7, "Springfield, EX 00000"),
  at(0, 8, "Phone: (555) 555-0100"),
  at(0, 9, "Fax: (555) 555-0199"),
  at(0, 11, "Dev Okafor, NP"),
  at(0, 12, "Cardiology"),
  at(0, 13, "Maple Example Clinic"),
  at(0, 14, "Phone: 555-555-0142"),
  at(0, 16, "Dr. Ines Sample"),
  at(0, 17, "Neurology"),
  at(0, 18, "Cedar Example Hospital"),
  at(0, 19, "200 Sample Ave"),
  at(0, 20, "Faketown, EX 00001"),
  at(0, 21, "555-555-0177 ext. 214"),
  at(0, 23, "Preferred Pharmacy"),
  at(0, 24, "Maple Example Pharmacy"),
  at(0, 25, "12 Placeholder Rd"),
  at(0, 26, "Faketown, EX 00001"),
  at(0, 27, "(555) 555-0111"),
  at(0, 30, "Questions? Call the clinic at 555-555-0100."),
];
const CARE_TEAM_ROWS: readonly FixtureRow[] = [
  {
    values: {
      kind: "clinician",
      name: "Mira Lark, MD",
      specialty: "Primary Care Provider",
      placeName: "Maple Example Clinic",
      address: "100 Example St, Suite 2\nSpringfield, EX 00000",
      phone: "(555) 555-0100",
    },
  },
  {
    values: {
      kind: "clinician",
      name: "Dev Okafor, NP",
      specialty: "Cardiology",
      placeName: "Maple Example Clinic",
      phone: "555-555-0142",
    },
  },
  {
    values: {
      kind: "clinician",
      name: "Dr. Ines Sample",
      specialty: "Neurology",
      placeName: "Cedar Example Hospital",
      address: "200 Sample Ave\nFaketown, EX 00001",
      phone: "555-555-0177 x214",
    },
  },
  {
    values: {
      kind: "pharmacy",
      name: "Maple Example Pharmacy",
      address: "12 Placeholder Rd\nFaketown, EX 00001",
      phone: "(555) 555-0111",
    },
  },
];

const PASTED_TEAM = [
  "My Care Team",
  "",
  "Mira Lark, MD\tPrimary Care\t(555) 555-0101",
  "Dev Okafor, NP\tCardiology\t(555) 555-0142",
  // Someone of the patient's own, with no role: left out, and the row above can't be sure of its end.
  "Jordan Samplewood\tSon\t(555) 555-0124",
];

export const CONTACT_PAGES: readonly FixturePage[] = [
  // A portal's care team: a block a contact, the place under the person, the patient on top.
  { id: "CareTeam", kind: "contacts", lines: CARE_TEAM, rows: CARE_TEAM_ROWS },
  {
    id: "CareTeamPhoto",
    kind: "contacts",
    lines: photographed(CARE_TEAM, -0.08, 0.0002),
    rows: CARE_TEAM_ROWS,
  },
  // A clinic's staff page: the clinic on top, its people in two columns.
  {
    id: "StaffColumns",
    kind: "contacts",
    lines: [
      at(0, 0, "Maple Example Clinic"),
      at(0, 1, "100 Example St, Springfield, EX 00000"),
      at(0, 2, "Main: (555) 555-0100"),
      at(480, 2, "Fax: (555) 555-0199"),
      at(0, 4, "Our providers"),
      at(0, 5, "Mira Lark, MD"),
      at(480, 5, "Dev Okafor, NP"),
      at(0, 6, "Family Medicine"),
      at(480, 6, "Cardiology"),
      at(0, 7, "(555) 555-0101"),
      at(480, 7, "(555) 555-0142"),
      at(0, 9, "Ines Sample, DO"),
      at(480, 9, "Jordan Placeholder, PA-C"),
      at(0, 10, "Internal Medicine"),
      at(480, 10, "Dermatology"),
      at(0, 11, "(555) 555-0102"),
      at(480, 11, "(555) 555-0143"),
    ],
    rows: [
      {
        values: {
          kind: "practice",
          name: "Maple Example Clinic",
          address: "100 Example St, Springfield, EX 00000",
          phone: "(555) 555-0100",
          phoneLabel: "Main",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Mira Lark, MD",
          specialty: "Family Medicine",
          phone: "(555) 555-0101",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Ines Sample, DO",
          specialty: "Internal Medicine",
          phone: "(555) 555-0102",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Dev Okafor, NP",
          specialty: "Cardiology",
          phone: "(555) 555-0142",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Jordan Placeholder, PA-C",
          specialty: "Dermatology",
          phone: "(555) 555-0143",
        },
      },
    ],
  },
  // A discharge sheet: the patient's details and their own contact on top, then a table with a fax column.
  {
    id: "Discharge",
    kind: "contacts",
    lines: [
      at(0, 0, "Cedar Example Hospital"),
      at(0, 1, "Discharge summary"),
      at(0, 2, "Patient: AVERY SAMPLEWOOD"),
      at(400, 2, "MRN: 00123456"),
      at(0, 3, "DOB: 03/14/1948"),
      at(400, 3, "Home phone: (555) 555-0123"),
      at(0, 4, "12 Sample Lane"),
      at(0, 5, "Faketown, EX 00001"),
      at(0, 6, "Emergency contact: Jordan Samplewood (son) (555) 555-0124"),
      at(0, 8, "Follow-up contacts"),
      at(0, 9, "Name"),
      at(300, 9, "Specialty"),
      at(520, 9, "Phone"),
      at(720, 9, "Fax"),
      at(0, 10, "Ines Sample, DO"),
      at(300, 10, "Internal Medicine"),
      at(520, 10, "(555) 555-0102"),
      at(720, 10, "(555) 555-0198"),
      at(0, 11, "Dev Okafor, NP"),
      at(300, 11, "Cardiology"),
      at(520, 11, "(555) 555-0142"),
      at(720, 11, "(555) 555-0197"),
      at(0, 12, "Robin Example"),
      at(300, 12, "Care Coordinator"),
      at(520, 12, "(555) 555-0150"),
      at(0, 13, "Maple Example Pharmacy"),
      at(520, 13, "(555) 555-0111"),
      at(720, 13, "(555) 555-0196"),
    ],
    rows: [
      // Named, and nothing said of it: for the person to tick or not.
      { values: { kind: "practice", name: "Cedar Example Hospital" }, doubt: "unsure" },
      {
        values: {
          kind: "clinician",
          name: "Ines Sample, DO",
          specialty: "Internal Medicine",
          phone: "(555) 555-0102",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Dev Okafor, NP",
          specialty: "Cardiology",
          phone: "(555) 555-0142",
        },
      },
      {
        values: {
          kind: "person",
          name: "Robin Example",
          specialty: "Care Coordinator",
          phone: "(555) 555-0150",
        },
      },
      { values: { kind: "pharmacy", name: "Maple Example Pharmacy", phone: "(555) 555-0111" } },
    ],
  },
  // A business card: one contact, its fax left out.
  {
    id: "Card",
    kind: "contacts",
    lines: [
      at(0, 0, "Dev Okafor, NP"),
      at(0, 1, "Cardiology"),
      at(0, 2, "Maple Heart Associates"),
      at(0, 3, "12 Placeholder Rd, Suite 300"),
      at(0, 4, "Faketown, EX 00001"),
      at(0, 5, "Tel (555) 555-0142"),
      at(0, 6, "Fax (555) 555-0197"),
      at(0, 7, "dev.okafor@maple.example"),
    ],
    rows: [
      {
        values: {
          kind: "clinician",
          name: "Dev Okafor, NP",
          specialty: "Cardiology",
          placeName: "Maple Heart Associates",
          address: "12 Placeholder Rd, Suite 300\nFaketown, EX 00001",
          phone: "(555) 555-0142",
          email: "dev.okafor@maple.example",
        },
      },
    ],
  },
  // A table copied from a portal: a tab between cells.
  {
    id: "TeamPasted",
    kind: "contacts",
    lines: typed(...PASTED_TEAM),
    rows: [
      {
        values: {
          kind: "clinician",
          name: "Mira Lark, MD",
          specialty: "Primary Care",
          phone: "(555) 555-0101",
        },
      },
      {
        values: {
          kind: "clinician",
          name: "Dev Okafor, NP",
          specialty: "Cardiology",
          phone: "(555) 555-0142",
        },
        doubt: "unsure",
      },
    ],
  },
  // In Spanish, pasted: the title before the name, the place's kind before its own.
  {
    id: "Equipo",
    kind: "contacts",
    lines: typed(
      "Equipo de atención",
      "",
      "Dra. Ana Ejemplo",
      "Cardiología",
      "Clínica Ejemplo del Valle",
      "Teléfono: (555) 555-0160",
      "Fax: (555) 555-0190",
      "",
      "Farmacia Ejemplo",
      "Calle Muestra 12",
      "Tel. (555) 555-0161",
    ),
    rows: [
      {
        values: {
          kind: "clinician",
          name: "Dra. Ana Ejemplo",
          specialty: "Cardiología",
          placeName: "Clínica Ejemplo del Valle",
          phone: "(555) 555-0160",
        },
      },
      {
        values: {
          kind: "pharmacy",
          name: "Farmacia Ejemplo",
          address: "Calle Muestra 12",
          phone: "(555) 555-0161",
        },
      },
    ],
  },
  // What can't be told: two phones, a line that may be someone else's name with a number under it, a bare name.
  {
    id: "ContactsUnsure",
    kind: "contacts",
    lines: typed(
      "Ines Sample, DO",
      "Internal Medicine",
      "Office: (555) 555-0102",
      "Cell: (555) 555-0103",
      "",
      "Robin Placeholder",
      "(555) 555-0150",
      "",
      "Dr. Lark",
    ),
    rows: [
      {
        values: {
          kind: "clinician",
          name: "Ines Sample, DO",
          specialty: "Internal Medicine",
          phone: "(555) 555-0102",
          phoneLabel: "Office",
          phone2: "(555) 555-0103",
          phone2Label: "Cell",
        },
        doubt: "unsure",
      },
      { values: { kind: "clinician", name: "Dr. Lark" }, doubt: "unsure" },
    ],
  },
];
