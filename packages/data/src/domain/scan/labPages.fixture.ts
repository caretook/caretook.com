import type { LabKey } from "./labRules";
import type { ScanLine } from "./scanText";

// Made-up lab reports: no real person, lab, portal, doctor or value. Each is the lines a PDF, a phone or a paste
// would give, with the rows that are right. The rules were written against these; `labHeldout.fixture.ts` holds
// the pages they were never fitted to. No index exports this, so the app never carries it.

/**
 * One value that is right, as a reading has it, each field as printed: `name`, `result` ("131", "<5",
 * "Negative"), `unit`; a range printed as two numbers is `low` and `high` ("135", "145"), any other is
 * `rangeText` as printed ("<200", "Negative"); `flag` is `low`, `high` or `abnormal` only where one is printed;
 * `day` is the report's day (2026-12-03) where the page says one whose order is certain. A field left out isn't
 * on the page.
 */
export type LabFixtureRow = {
  values: Partial<Record<LabKey, string>>;
  /** A row the page itself makes unsure: cells that don't line up, words nothing takes. */
  doubt?: "unsure";
};
export type LabFixturePage = {
  id: string;
  /** What kind of paper or screen it is shaped like, in a few words. */
  layout: string;
  lines: readonly ScanLine[];
  rows: readonly LabFixtureRow[];
};

// As `pages.fixture.ts` has them, written out so that a script can load this file by itself.
/** A line printed at a place on a made-up page: 10 wide a letter, rows 24 apart, 18 high. */
export const at = (x: number, y: number, text: string): ScanLine => ({
  text,
  box: { x, y: y * 24, width: text.length * 10, height: 18 },
});
/** Lines as pasted: no places, a tab between a table's cells. */
export const typed = (...lines: string[]): ScanLine[] => lines.map((text) => ({ text }));

/** A value in a portal's large type: taller than a line, at the same place. */
const big = (x: number, y: number, text: string): ScanLine => ({
  text,
  box: { x, y: y * 24, width: text.length * 18, height: 34 },
});
const pasted = (text: string) => typed(...text.trim().split("\n"));
/** Cells parted by "|", each at its column's place; an empty line skips a row. */
const printed = (columns: readonly number[], text: string): ScanLine[] =>
  text
    .trim()
    .split("\n")
    .flatMap((line, y) =>
      line.split("|").flatMap((cell, i) => (cell.trim() ? [at(columns[i] ?? 0, y, cell.trim())] : [])),
    );
/** A right row: its range as printed ("135 - 145" is low and high), its flag as the reading has it. */
const v = (name: string, result: string, unit = "", range = "", flag = ""): LabFixtureRow => {
  const two = /^(-?[\d.,]+)\s*-\s*(-?[\d.,]+)$/.exec(range);
  return {
    values: {
      name,
      result,
      ...(unit && { unit }),
      ...(two ? { low: two[1]!, high: two[2]! } : range && { rangeText: range }),
      ...(flag && { flag }),
    },
  };
};
const on = (day: string, ...rows: LabFixtureRow[]): LabFixtureRow[] =>
  rows.map((row) => ({ ...row, values: { ...row.values, day } }));
/**
 * Rows under a date the page prints that proves no day: a reported date, a heading's. The day stays unread,
 * and the person says it once for the page.
 */
const unproved = (_printed: string, ...rows: LabFixtureRow[]): LabFixtureRow[] => rows;

export const LAB_PAGES: readonly LabFixturePage[] = [
  {
    id: "L01TablePdf",
    layout: "a table as a PDF gives it",
    lines: printed(
      [0, 260, 360, 420, 540],
      `
MAPLE EXAMPLE LABORATORY
Patient: AVERY SAMPLEWOOD | | | | DOB: 03/14/1948
Collected: 12/03/2026 07:55 | | | | Reported: 12/04/2026

Test | Result | Flag | Units | Reference Range
Sodium | 131 | L | mmol/L | 135 - 145
Potassium | 4.1 | | mmol/L | 3.5 - 5.1
Chloride | 101 | | mmol/L | 98 - 107
Glucose | 126 | H | mg/dL | 70 - 99
Creatinine | 0.9 | | mg/dL | 0.6 - 1.2
Calcium | 9.4 | | mg/dL | 8.6 - 10.2
`,
    ),
    rows: on(
      "2026-12-03",
      v("Sodium", "131", "mmol/L", "135 - 145", "low"),
      v("Potassium", "4.1", "mmol/L", "3.5 - 5.1"),
      v("Chloride", "101", "mmol/L", "98 - 107"),
      v("Glucose", "126", "mg/dL", "70 - 99", "high"),
      v("Creatinine", "0.9", "mg/dL", "0.6 - 1.2"),
      v("Calcium", "9.4", "mg/dL", "8.6 - 10.2"),
    ),
  },
  {
    id: "L02TablePasted",
    layout: "a table pasted from a portal, tabs between cells",
    lines: pasted(`
Lab results
Date collected: 2026-11-18
Test\tResult\tFlag\tUnits\tReference Range
Hemoglobin\t11.2\tL\tg/dL\t12.0 - 15.5
Hematocrit\t34.1\tL\t%\t36.0 - 46.0
WBC\t6.8\t\t10^3/uL\t4.0 - 11.0
Platelets\t412\tH\t10^3/uL\t150 - 400
MCV\t88\t\tfL\t80 - 100
`),
    rows: on(
      "2026-11-18",
      v("Hemoglobin", "11.2", "g/dL", "12.0 - 15.5", "low"),
      v("Hematocrit", "34.1", "%", "36.0 - 46.0", "low"),
      v("WBC", "6.8", "10^3/uL", "4.0 - 11.0"),
      v("Platelets", "412", "10^3/uL", "150 - 400", "high"),
      v("MCV", "88", "fL", "80 - 100"),
    ),
  },
  {
    id: "L03OtherOrderPdf",
    layout: "columns in another order, a column nobody knows, panel headings",
    lines: printed(
      [0, 240, 400, 480, 580, 660],
      `
Collected: 03-Dec-2026

Component | Reference Range | Result | Units | Flag | Lab
LIPID PANEL
Cholesterol, Total | <200 | 228 | mg/dL | H | EX1
HDL Cholesterol | >40 | 52 | mg/dL | | EX1
LDL Cholesterol | <100 | 151 | mg/dL | H | EX1
Triglycerides | <150 | 124 | mg/dL | | EX1
THYROID
TSH | 0.40 - 4.50 | 5.80 | mIU/L | H | EX2
Free T4 | 0.8 - 1.8 | 1.1 | ng/dL | | EX2
`,
    ),
    rows: on(
      "2026-12-03",
      v("Cholesterol, Total", "228", "mg/dL", "<200", "high"),
      v("HDL Cholesterol", "52", "mg/dL", ">40"),
      v("LDL Cholesterol", "151", "mg/dL", "<100", "high"),
      v("Triglycerides", "124", "mg/dL", "<150"),
      v("TSH", "5.80", "mIU/L", "0.40 - 4.50", "high"),
      v("Free T4", "1.1", "ng/dL", "0.8 - 1.8"),
    ),
  },
  {
    id: "L04OtherOrderPasted",
    layout: "pasted, another order, a status column, a panel heading",
    lines: pasted(`
Name\tYour Value\tStandard Range\tUnits\tStatus
Comprehensive panel
Albumin\t4.2\t3.5 - 5.0\tg/dL\tFinal
Bilirubin, Total\t0.6\t0.1 - 1.2\tmg/dL\tFinal
ALT\t61\t7 - 56\tU/L\tFinal
AST\t33\t10 - 40\tU/L\tFinal
eGFR\t58\t>=60\tmL/min/1.73m2\tFinal
`),
    rows: [
      v("Albumin", "4.2", "g/dL", "3.5 - 5.0"),
      v("Bilirubin, Total", "0.6", "mg/dL", "0.1 - 1.2"),
      v("ALT", "61", "U/L", "7 - 56"),
      v("AST", "33", "U/L", "10 - 40"),
      v("eGFR", "58", "mL/min/1.73m2", ">=60"),
    ],
  },
  {
    id: "L05WordsPdf",
    layout: "values in words and with a bound",
    lines: printed(
      [0, 260, 400, 460, 560],
      `
URINALYSIS
Reported: December 4, 2026

Test | Result | Flag | Units | Reference Range
Color | Yellow | | | Yellow
Glucose, urine | Negative | | | Negative
Protein, urine | Trace | A | | Negative
Nitrite | Positive | * | | Negative
Specific gravity | 1.020 | | | 1.005 - 1.030
C-reactive protein | <5 | | mg/L | <10
Ferritin | >100 | | ng/mL | 20 - 250
`,
    ),
    rows: unproved(
      "2026-12-04",
      v("Color", "Yellow", "", "Yellow"),
      v("Glucose, urine", "Negative", "", "Negative"),
      v("Protein, urine", "Trace", "", "Negative", "abnormal"),
      v("Nitrite", "Positive", "", "Negative", "abnormal"),
      v("Specific gravity", "1.020", "", "1.005 - 1.030"),
      v("C-reactive protein", "<5", "mg/L", "<10"),
      v("Ferritin", ">100", "ng/mL", "20 - 250"),
    ),
  },
  {
    id: "L06FlagsPasted",
    layout: "every way a flag is printed",
    lines: pasted(`
Collected 11/20/2026
Test\tResult\tFlag\tUnits\tRange
Sodium\t128\tLL\tmmol/L\t135-145
Potassium\t6.3\tHH\tmmol/L\t3.5-5.1
BUN\t31\tHigh\tmg/dL\t7-25
Magnesium\t1.4\tLow\tmg/dL\t1.7-2.4
Phosphorus\t3.1\tNormal\tmg/dL\t2.5-4.5
Lactate\t2.9\t*\tmmol/L\t0.5-2.2
Troponin\t0.09\tA\tng/mL\t<0.04
Bicarbonate\t24\tN\tmmol/L\t22-29
`),
    rows: on(
      "2026-11-20",
      v("Sodium", "128", "mmol/L", "135-145", "low"),
      v("Potassium", "6.3", "mmol/L", "3.5-5.1", "high"),
      v("BUN", "31", "mg/dL", "7-25", "high"),
      v("Magnesium", "1.4", "mg/dL", "1.7-2.4", "low"),
      v("Phosphorus", "3.1", "mg/dL", "2.5-4.5"),
      v("Lactate", "2.9", "mmol/L", "0.5-2.2", "abnormal"),
      v("Troponin", "0.09", "ng/mL", "<0.04", "abnormal"),
      v("Bicarbonate", "24", "mmol/L", "22-29"),
    ),
  },
  {
    id: "L07FlagBesideValuePdf",
    layout: "no flag or unit column: both printed in the result's cell",
    lines: printed(
      [0, 280, 460],
      `
Test | Result | Reference
Hemoglobin A1c | 7.4 H % | 4.0 - 5.6
Vitamin D, 25-OH | 22 L ng/mL | 30 - 100
Vitamin B12 | 480 pg/mL | 200 - 900
Hepatitis C antibody | Non-reactive | Non-reactive
`,
    ),
    rows: [
      v("Hemoglobin A1c", "7.4", "%", "4.0 - 5.6", "high"),
      v("Vitamin D, 25-OH", "22", "ng/mL", "30 - 100", "low"),
      v("Vitamin B12", "480", "pg/mL", "200 - 900"),
      v("Hepatitis C antibody", "Non-reactive", "", "Non-reactive"),
    ],
  },
  {
    id: "L08SpanishPdf",
    layout: "a Spanish table, the date day first beside a birth date that shows it",
    lines: printed(
      [0, 260, 380, 500],
      `
LABORATORIO EJEMPLO DEL ARCE
Paciente: AVERY SAMPLEWOOD | | Fecha de nacimiento: 14/03/1948
Fecha de toma: 03/04/2026

Prueba | Resultado | Unidades | Valores de referencia
Glucosa | 112 | mg/dL | 70 - 99
Colesterol total | 185 | mg/dL | <200
Creatinina | 1.0 | mg/dL | 0.6 - 1.2
Hemoglobina | 13.8 | g/dL | 12.0 - 16.0
Ácido úrico | 7.9 | mg/dL | 2.4 - 6.0
`,
    ),
    rows: unproved(
      "03/04/2026 beside a birth date no U.S. date can be",
      v("Glucosa", "112", "mg/dL", "70 - 99"),
      v("Colesterol total", "185", "mg/dL", "<200"),
      v("Creatinina", "1.0", "mg/dL", "0.6 - 1.2"),
      v("Hemoglobina", "13.8", "g/dL", "12.0 - 16.0"),
      v("Ácido úrico", "7.9", "mg/dL", "2.4 - 6.0"),
    ),
  },
  {
    id: "L09SpanishPasted",
    layout: "a Spanish table pasted, a named month, flags in words",
    lines: pasted(`
Fecha de toma de muestra: 3 de diciembre de 2026
Examen\tResultado\tIndicador\tUnidades\tRango de referencia
Sodio\t133\tBajo\tmmol/L\t135 - 145
Potasio\t4.4\t\tmmol/L\t3.5 - 5.1
Triglicéridos\t210\tAlto\tmg/dL\t<150
Sangre oculta\tNegativo\t\t\tNegativo
`),
    rows: on(
      "2026-12-03",
      v("Sodio", "133", "mmol/L", "135 - 145", "low"),
      v("Potasio", "4.4", "mmol/L", "3.5 - 5.1"),
      v("Triglicéridos", "210", "mg/dL", "<150", "high"),
      v("Sangre oculta", "Negativo", "", "Negativo"),
    ),
  },
  {
    id: "L10WholeReportPdf",
    layout: "a whole report: the patient's block, the table, a footer",
    lines: printed(
      [0, 250, 340, 400, 500],
      `
NORTHGATE EXAMPLE LABORATORY
100 Placeholder Road, Faketown | | | | Phone: 555-555-0100
Patient: AVERY SAMPLEWOOD | | | Sex: F
DOB: 03/14/1948 | | | Patient ID: 00123456
Ordering physician: Dr. R. Placeholder | | | Accession: EX-204
Date collected | | Date received | | Date reported
2026-12-01 | | 2026-12-01 | | 2026-12-02

Test | Result | Flag | Units | Reference range
Sodium | 139 | | mmol/L | 135 - 145
Potassium | 3.2 | L | mmol/L | 3.5 - 5.1
Carbon dioxide | 26 | | mmol/L | 22 - 29
Urea nitrogen | 18 | | mg/dL | 7 - 25
Glucose | 94 | | mg/dL | 70 - 99

Comment: Sample was received in good condition.
This report is made up and is for testing only. Results should be read by your own doctor.
Laboratory director: Dr. L. Exampleson | | | | Page 1 of 1
`,
    ),
    rows: on(
      "2026-12-01",
      v("Sodium", "139", "mmol/L", "135 - 145"),
      v("Potassium", "3.2", "mmol/L", "3.5 - 5.1", "low"),
      v("Carbon dioxide", "26", "mmol/L", "22 - 29"),
      v("Urea nitrogen", "18", "mg/dL", "7 - 25"),
      v("Glucose", "94", "mg/dL", "70 - 99"),
    ),
  },
  {
    id: "L11TwoPagesPdf",
    layout: "a table that goes on over a second page, its header again",
    lines: [
      ...printed(
        [0, 260, 360, 460],
        `
Collection Date: 12/15/2026
Test Name | Result | Units | Reference Interval
WBC | 7.2 | 10^3/uL | 4.0 - 11.0
RBC | 4.6 | 10^6/uL | 4.2 - 5.4
Hemoglobin | 13.9 | g/dL | 12.0 - 15.5
Page 1 of 2
`,
      ).map((line) => ({ ...line, page: 0 })),
      ...printed(
        [0, 260, 360, 460],
        `
Test Name | Result | Units | Reference Interval
Neutrophils | 61 | % | 40 - 70
Lymphocytes | 29 | % | 20 - 45
Page 2 of 2
`,
      ).map((line) => ({ ...line, page: 1 })),
    ],
    rows: [
      ...on(
        "2026-12-15",
        v("WBC", "7.2", "10^3/uL", "4.0 - 11.0"),
        v("RBC", "4.6", "10^6/uL", "4.2 - 5.4"),
        v("Hemoglobin", "13.9", "g/dL", "12.0 - 15.5"),
      ),
      ...unproved(
        "no date on the second page: nothing proves it the same report",
        v("Neutrophils", "61", "%", "40 - 70"),
        v("Lymphocytes", "29", "%", "20 - 45"),
      ),
    ],
  },
  {
    id: "L12UnsureDatePasted",
    layout: "a date nothing names, and a bare one whose order no heading tells",
    lines: pasted(`
04/05/2026
Analyte\tValue\tUnits\tNormal range
Iron\t62\tug/dL\t50 - 170
Transferrin\t250\tmg/dL\t200 - 360
`),
    rows: [v("Iron", "62", "ug/dL", "50 - 170"), v("Transferrin", "250", "mg/dL", "200 - 360")],
  },
  {
    id: "L13StackedPasted",
    layout: "a portal's page pasted: each test a block of lines, its value and range under their own words",
    lines: pasted(`
Test results
Basic metabolic panel
Collected on Dec 9, 2026 8:10 AM
Ordered by Dr. R. Placeholder
Sodium
Your value
138 mmol/L
Standard range
135 - 145 mmol/L
Potassium
Your value
5.6 mmol/L
Standard range
3.5 - 5.1 mmol/L
High
Glucose
Your value
91 mg/dL
Standard range
70 - 99 mg/dL
eGFR
Your value
>60 mL/min/1.73m2
Standard range
>=60 mL/min/1.73m2
Calcium
Your value
8.1 mg/dL
Standard range
8.6 - 10.2 mg/dL
Low
`),
    rows: on(
      "2026-12-09",
      v("Sodium", "138", "mmol/L", "135 - 145"),
      v("Potassium", "5.6", "mmol/L", "3.5 - 5.1", "high"),
      v("Glucose", "91", "mg/dL", "70 - 99"),
      v("eGFR", ">60", "mL/min/1.73m2", ">=60"),
      v("Calcium", "8.1", "mg/dL", "8.6 - 10.2", "low"),
    ),
  },
  {
    id: "L14StackedBarsPasted",
    layout: "a portal's blocks with the range on one line, a word for the flag and a bar's leftover numbers",
    lines: pasted(`
Northgate Example Health
Lipid panel
Date collected: 11/20/2026
Total cholesterol
212 mg/dL
Normal range: <200 mg/dL
Out of range
HDL cholesterol
48 mg/dL
Normal range: 40 - 60 mg/dL
In range
40
60
Triglycerides
171 mg/dL
Reference range: 0 - 149 mg/dL
High
0
149
171
LDL calculated
130 mg/dL
Normal range: 0 - 99 mg/dL
High
Hepatitis C antibody
Nonreactive
Normal range: Nonreactive
This result was reviewed by your care team.
`),
    rows: on(
      "2026-11-20",
      v("Total cholesterol", "212", "mg/dL", "<200", "abnormal"),
      v("HDL cholesterol", "48", "mg/dL", "40 - 60"),
      v("Triglycerides", "171", "mg/dL", "0 - 149", "high"),
      v("LDL calculated", "130", "mg/dL", "0 - 99", "high"),
      v("Hepatitis C antibody", "Nonreactive", "", "Nonreactive"),
    ),
  },
  {
    id: "L15StackedPdf",
    layout: "a portal's page saved as a PDF: the value in large type on its own line, the unit under it",
    lines: [
      at(40, 0, "Northgate Example Health"),
      at(40, 1, "Thyroid and iron studies"),
      at(40, 2, "Collected: 10/06/2026 9:15 AM"),
      at(300, 2, "Resulted: 10/07/2026"),
      at(40, 4, "TSH"),
      big(40, 5, "6.8"),
      at(300, 5, "High"),
      at(40, 7, "mIU/L"),
      at(40, 8, "Normal range: 0.4 - 4.5 mIU/L"),
      at(40, 10, "Free T4"),
      big(40, 11, "1.1"),
      at(40, 13, "ng/dL"),
      at(40, 14, "Normal range: 0.8 - 1.8 ng/dL"),
      at(40, 16, "Ferritin"),
      big(40, 17, "9"),
      at(300, 17, "Low"),
      at(40, 19, "ng/mL"),
      at(40, 20, "Normal range: 15 - 150 ng/mL"),
      at(40, 22, "Iron saturation"),
      big(40, 23, "12"),
      at(300, 23, "Low"),
      at(40, 25, "%"),
      at(40, 26, "Normal range: 20 - 50 %"),
      at(40, 30, "Page 1 of 1"),
    ],
    rows: on(
      "2026-10-06",
      v("TSH", "6.8", "mIU/L", "0.4 - 4.5", "high"),
      v("Free T4", "1.1", "ng/dL", "0.8 - 1.8"),
      v("Ferritin", "9", "ng/mL", "15 - 150", "low"),
      v("Iron saturation", "12", "%", "20 - 50", "low"),
    ),
  },
  {
    id: "L16StackedSpanishPasted",
    layout: "a portal's blocks in Spanish, decimal commas",
    lines: pasted(`
Resultados de laboratorio
Fecha de toma: 05/03/2026
Glucosa
Su resultado
112 mg/dL
Valores de referencia
70 - 99 mg/dL
Alto
Creatinina
Su resultado
0,9 mg/dL
Valores de referencia
0,6 - 1,2 mg/dL
Hemoglobina
Su resultado
11,4 g/dL
Valores de referencia
12,0 - 16,0 g/dL
Bajo
Colesterol total
Su resultado
231 mg/dL
Valores de referencia
<200 mg/dL
Fuera de rango
`),
    rows: unproved(
      "05/03/2026 under a Spanish word: March 5 or May 3",
      v("Glucosa", "112", "mg/dL", "70 - 99", "high"),
      // A decimal comma is no U.S. number: for a look.
      { ...v("Creatinina", "0,9", "mg/dL", "0,6 - 1,2"), doubt: "unsure" as const },
      // A decimal comma is no U.S. number: for a look.
      { ...v("Hemoglobina", "11,4", "g/dL", "12,0 - 16,0", "low"), doubt: "unsure" as const },
      v("Colesterol total", "231", "mg/dL", "<200", "abnormal"),
    ),
  },
  {
    id: "L17NoHeaderPdf",
    layout: "a PDF's lines with no header row: the name, the value, a flag's letter, the unit and the range",
    lines: printed(
      [0, 240, 320, 380, 500],
      `
NORTHGATE EXAMPLE LABORATORY
Patient: AVERY SAMPLEWOOD | | | | DOB: 03/14/1948
Date collected: 09/14/2026 | | | | Date reported: 09/15/2026

COMPREHENSIVE METABOLIC PANEL
Sodium | 140 | | mmol/L | 135-145
Potassium | 5.6 | H | mmol/L | 3.5-5.1
Carbon dioxide | 19 | L | mmol/L | 22-29
Glucose, fasting | 104 | H | mg/dL | 70-99
Creatinine | 0.84 | | mg/dL | 0.60-1.20
eGFR (CKD-EPI 2021) | >90 | | mL/min/1.73m2 | >59
Vitamin B12 | 412 | | pg/mL | 200-900
Page 1 of 1
`,
    ),
    rows: on(
      "2026-09-14",
      v("Sodium", "140", "mmol/L", "135-145"),
      v("Potassium", "5.6", "mmol/L", "3.5-5.1", "high"),
      v("Carbon dioxide", "19", "mmol/L", "22-29", "low"),
      v("Glucose, fasting", "104", "mg/dL", "70-99", "high"),
      v("Creatinine", "0.84", "mg/dL", "0.60-1.20"),
      v("eGFR (CKD-EPI 2021)", ">90", "mL/min/1.73m2", ">59"),
      v("Vitamin B12", "412", "pg/mL", "200-900"),
    ),
  },
  {
    id: "L18NoHeaderPasted",
    layout: "lines pasted with only spaces between: the range in brackets, the flag after the value or last",
    lines: pasted(`
Results for Avery Samplewood
Collected 08/02/2026
Hemoglobin 11.2 g/dL (12.0-15.5) L
Hematocrit 34.1 % (36.0-46.0) L
White blood cells 6.8 10^3/uL (4.0-11.0)
Platelets 412 H 10^3/uL (150-400)
Vitamin D 25-OH 31 ng/mL (30-100)
Hemoglobin A1c 6.9 % (<5.7) H
Hepatitis B surface antigen Negative Negative
TSH 2.1 mIU/L 0.4 - 4.5
Questions? Call 555-0100 between 8 and 5.
`),
    rows: on(
      "2026-08-02",
      v("Hemoglobin", "11.2", "g/dL", "12.0-15.5", "low"),
      v("Hematocrit", "34.1", "%", "36.0-46.0", "low"),
      v("White blood cells", "6.8", "10^3/uL", "4.0-11.0"),
      v("Platelets", "412", "10^3/uL", "150-400", "high"),
      v("Vitamin D 25-OH", "31", "ng/mL", "30-100"),
      v("Hemoglobin A1c", "6.9", "%", "<5.7", "high"),
      v("Hepatitis B surface antigen", "Negative", "", "Negative"),
      v("TSH", "2.1", "mIU/L", "0.4 - 4.5"),
    ),
  },
  {
    id: "L19NoHeaderSpanishPasted",
    layout: "lines in Spanish with no header, decimal commas, the flag in a word",
    lines: pasted(`
Laboratorio Ejemplo del Norte
Fecha de toma: 07/09/2026
Glucosa 112 mg/dL (70 - 99) Alto
Creatinina 0,9 mg/dL (0,6 - 1,2)
Hemoglobina 11,4 g/dL (12,0 - 16,0) Bajo
Colesterol total 185 mg/dL (<200)
`),
    rows: unproved(
      "07/09/2026 under a Spanish word: September 7 or July 9",
      v("Glucosa", "112", "mg/dL", "70 - 99", "high"),
      // A decimal comma is no U.S. number: for a look.
      { ...v("Creatinina", "0,9", "mg/dL", "0,6 - 1,2"), doubt: "unsure" as const },
      // A decimal comma is no U.S. number: for a look.
      { ...v("Hemoglobina", "11,4", "g/dL", "12,0 - 16,0", "low"), doubt: "unsure" as const },
      v("Colesterol total", "185", "mg/dL", "<200"),
    ),
  },
  {
    id: "L20WrappedNamePdf",
    layout: "a table whose long names wrap under their row, a method in small print under another",
    lines: printed(
      [0, 260, 340, 400, 520],
      `
Collected: 06/11/2026 | | | | Reported: 06/12/2026

Test | Result | Flag | Units | Reference Range
Thyroid stimulating hormone, | 5.9 | H | mIU/L | 0.4 - 4.5
third generation
Hemoglobin A1c | 6.1 | H | % | 4.0 - 5.6
HPLC, whole blood
Albumin/creatinine ratio, | 24 | | mg/g | <30
random urine
Ferritin | 88 | | ng/mL | 15 - 150
`,
    ),
    rows: on(
      "2026-06-11",
      // Words under a name may be its end or a remark on it: each such name is for a look.
      {
        ...v("Thyroid stimulating hormone, third generation", "5.9", "mIU/L", "0.4 - 4.5", "high"),
        doubt: "unsure",
      },
      { ...v("Hemoglobin A1c", "6.1", "%", "4.0 - 5.6", "high"), doubt: "unsure" },
      { ...v("Albumin/creatinine ratio, random urine", "24", "mg/g", "<30"), doubt: "unsure" },
      v("Ferritin", "88", "ng/mL", "15 - 150"),
    ),
  },
  {
    id: "L21OneCellPasted",
    layout:
      "the value and its unit in one cell, the range in words, comments and a table of categories under",
    lines: pasted(`
Date collected: 2026-05-19
Component\tYour Value\tStandard Range\tFlag
Hemoglobin A1c\t6.9 %\t4.0 to 5.6 %\tH
Glucose\t131 mg/dL\t70 to 99 mg/dL\tH
Urine protein\tTrace\tNegative\tA
ANA titer\t1:160\t<1:40\tA
Troponin\t<0.01 ng/mL\t<0.04 ng/mL\t
Comment: A1c of 6.5 % or more on two occasions may mean diabetes.
Normal: <5.7
Prediabetes: 5.7 - 6.4
Diabetes: >6.4
`),
    rows: on(
      "2026-05-19",
      { values: { name: "Hemoglobin A1c", result: "6.9", unit: "%", low: "4.0", high: "5.6", flag: "high" } },
      { values: { name: "Glucose", result: "131", unit: "mg/dL", low: "70", high: "99", flag: "high" } },
      v("Urine protein", "Trace", "", "Negative", "abnormal"),
      v("ANA titer", "1:160", "", "<1:40", "abnormal"),
      v("Troponin", "<0.01", "ng/mL", "<0.04"),
    ),
  },
  {
    id: "L22TwoTablesPdf",
    layout: "two panels on a page, each under its own header with its columns at other places",
    lines: [
      ...printed(
        [0, 240, 320, 420],
        `
Specimen collected: 04/22/2026

COMPREHENSIVE METABOLIC PANEL
Test | Result | Units | Reference Range
Sodium | 139 | mmol/L | 135 - 145
Chloride | 109 | mmol/L | 98 - 107
ALT | 22 | U/L | 7 - 56
`,
      ),
      ...printed(
        [0, 200, 300, 360, 480],
        `
CBC WITH DIFFERENTIAL
Component | Value | Flag | Units | Normal Range
Neutrophils % | 71 | H | % | 40 - 70
Neutrophils (absolute) | 5.1 | | 10^3/uL | 1.8 - 7.7
Lymphocytes % | 19 | L | % | 20 - 45
Lymphocytes (absolute) | 1.4 | | 10^3/uL | 1.0 - 4.8
`,
      ).map((line) => ({ ...line, box: { ...line.box!, y: line.box!.y + 9 * 24 } })),
    ],
    rows: on(
      "2026-04-22",
      v("Sodium", "139", "mmol/L", "135 - 145"),
      v("Chloride", "109", "mmol/L", "98 - 107"),
      v("ALT", "22", "U/L", "7 - 56"),
      v("Neutrophils %", "71", "%", "40 - 70", "high"),
      v("Neutrophils (absolute)", "5.1", "10^3/uL", "1.8 - 7.7"),
      v("Lymphocytes %", "19", "%", "20 - 45", "low"),
      v("Lymphocytes (absolute)", "1.4", "10^3/uL", "1.0 - 4.8"),
    ),
  },
  {
    id: "L23BareRangePasted",
    layout:
      "blocks with no word over anything: the name, the value, the unit under it, the range alone, an arrow",
    lines: pasted(`
My results
Renal panel
Avery Samplewood
Sodium
141
mmol/L
136 - 145
Potassium
5.4
mmol/L
3.5 - 5.1
↑
Urea nitrogen
31 mg/dL
7 - 25 mg/dL
↑
Creatinine
1.38 mg/dL
0.60 - 1.20
High
eGFR
52
mL/min/1.73m2
> 59
↓
Phosphorus
3.9 mg/dL
2.5 - 4.5 mg/dL
`),
    rows: [
      // Words alone right over the name (here the patient's) may be its start: for a look.
      { ...v("Sodium", "141", "mmol/L", "136 - 145"), doubt: "unsure" as const },
      v("Potassium", "5.4", "mmol/L", "3.5 - 5.1", "high"),
      v("Urea nitrogen", "31", "mg/dL", "7 - 25", "high"),
      v("Creatinine", "1.38", "mg/dL", "0.60 - 1.20", "high"),
      v("eGFR", "52", "mL/min/1.73m2", "> 59", "low"),
      v("Phosphorus", "3.9", "mg/dL", "2.5 - 4.5"),
    ],
  },
  {
    id: "L24OtherLabelsPasted",
    layout: "blocks whose range and flag stand after words of their own: Expected, Flag, Healthy range",
    lines: pasted(`
Visit summary: laboratory
Drawn 03/09/2026 at 7:42 AM
Magnesium
Result: 1.5 mg/dL
Expected: 1.7 - 2.2 mg/dL
Flag: L
Vitamin D, 25-hydroxy
Result: 22 ng/mL
Expected: 30 - 100 ng/mL
Flag: L
Folate
Result: 14.2 ng/mL
Expected: > 5.9 ng/mL
Flag: N
Uric acid
Result: 8.3 mg/dL
Healthy range 3.5 - 7.2 mg/dL
Flag: H
C-reactive protein
Result: 0.4 mg/dL
Lab's usual values: < 1.0 mg/dL
`),
    rows: on(
      "2026-03-09",
      v("Magnesium", "1.5", "mg/dL", "1.7 - 2.2", "low"),
      v("Vitamin D, 25-hydroxy", "22", "ng/mL", "30 - 100", "low"),
      v("Folate", "14.2", "ng/mL", "> 5.9"),
      v("Uric acid", "8.3", "mg/dL", "3.5 - 7.2", "high"),
      v("C-reactive protein", "0.4", "mg/dL", "< 1.0"),
    ),
  },
  {
    id: "L25DatesInBlocksPasted",
    layout: "each block with its own date line between the name and the value; one test not back yet",
    lines: pasted(`
Recent tests
Hemoglobin A1c
Collected Jan 14, 2026
7.2 %
4.0 - 5.6 %
High
Microalbumin, urine
Collected Jan 14, 2026
2+
Negative
Abnormal
Urine culture
Collected Jan 14, 2026
No growth to date
Lipid panel
Collected Jan 14, 2026
Result pending
TSH
Collected Jan 14, 2026
2.4 mIU/L
0.4 - 4.5 mIU/L
`),
    rows: on(
      "2026-01-14",
      v("Hemoglobin A1c", "7.2", "%", "4.0 - 5.6", "high"),
      v("Microalbumin, urine", "2+", "", "Negative", "abnormal"),
      { values: { name: "Urine culture", result: "No growth to date" }, doubt: "unsure" as const },
      v("TSH", "2.4", "mIU/L", "0.4 - 4.5"),
    ),
  },
  {
    id: "L26NameColonPasted",
    layout:
      "the name and its value on one line after a colon, the flag in brackets, the range on the next line",
    lines: pasted(`
Patient portal: test details
Date of service: 02/03/2026
Hemoglobin: 10.8 g/dL (Low)
Range: 12.0 - 15.5 g/dL
Hematocrit: 33 % (Low)
Range: 36 - 46 %
White blood cell count: 7.4 10^3/uL
Range: 4.0 - 11.0 10^3/uL
Platelet count: 455 10^3/uL (High)
Range: 150 - 400 10^3/uL
Mean cell volume: 79 fL (Low)
80 - 100 fL
`),
    rows: unproved(
      "Date of service: 02/03/2026, a visit's day",
      v("Hemoglobin", "10.8", "g/dL", "12.0 - 15.5", "low"),
      v("Hematocrit", "33", "%", "36 - 46", "low"),
      v("White blood cell count", "7.4", "10^3/uL", "4.0 - 11.0"),
      v("Platelet count", "455", "10^3/uL", "150 - 400", "high"),
      v("Mean cell volume", "79", "fL", "80 - 100", "low"),
    ),
  },
  {
    id: "L27SpanishLabelsPasted",
    layout: "Spanish blocks: Intervalo normal, a date line that is no test, one test still in process",
    lines: pasted(`
Mis resultados
Fecha de toma: 12/02/2026
Fecha de informe: 13/02/2026
Hemoglobina glicosilada
6,8 %
Intervalo normal: 4,0 - 5,6 %
Alto
Potasio
3,3 mmol/L
Intervalo normal: 3,5 - 5,1 mmol/L
Bajo
Urocultivo
Pendiente
Trigliceridos
142 mg/dL
Intervalo normal: < 150 mg/dL
Sodio
139 mmol/L
Intervalo normal: 135 - 145 mmol/L
`),
    rows: unproved(
      "12/02/2026 beside a reported date no U.S. date can be",
      // A decimal comma is no U.S. number: for a look.
      { ...v("Hemoglobina glicosilada", "6,8", "%", "4,0 - 5,6", "high"), doubt: "unsure" as const },
      // A decimal comma is no U.S. number: for a look.
      { ...v("Potasio", "3,3", "mmol/L", "3,5 - 5,1", "low"), doubt: "unsure" as const },
      v("Trigliceridos", "142", "mg/dL", "< 150"),
      v("Sodio", "139", "mmol/L", "135 - 145"),
    ),
  },
  {
    id: "L28HeadingDatePasted",
    layout: "lines with no header under a heading that ends in the date, dots leading to the values",
    lines: pasted(`
Avery Samplewood, born 03/14/1948
Printed 07/02/2026
Lipids, fasting 12 h
Results from 06/17/2026
Total cholesterol ........ 188 mg/dL (<200)
HDL cholesterol .......... 39 mg/dL (40-60) L
Triglycerides ............ 210 mg/dL (0-149) H
LDL, calculated .......... 107 mg/dL (0-99) H
Non-HDL cholesterol ...... 149 mg/dL
Thyroid 06/20/2026
TSH ...................... 3.1 mIU/L (0.4-4.5)
Free T4 .................. 1.2 ng/dL (0.8-1.8)
`),
    rows: [
      ...unproved(
        "2026-06-17",
        v("Total cholesterol", "188", "mg/dL", "<200"),
        v("HDL cholesterol", "39", "mg/dL", "40-60", "low"),
        v("Triglycerides", "210", "mg/dL", "0-149", "high"),
        v("LDL, calculated", "107", "mg/dL", "0-99", "high"),
        { ...v("Non-HDL cholesterol", "149", "mg/dL"), doubt: "unsure" as const },
      ),
      ...unproved("2026-06-20", v("TSH", "3.1", "mIU/L", "0.4-4.5"), v("Free T4", "1.2", "ng/dL", "0.8-1.8")),
    ],
  },
  {
    id: "L29FieldLabelsPasted",
    layout: "each test a card of fields, a label and a colon before each; an earlier value beside the newest",
    lines: pasted(`
Health record: tests
Component: Sodium
Latest: 133 mmol/L
Previous: 138 mmol/L
Normal: 135 - 145 mmol/L
Status: Low
Component: Potassium
Latest: 4.O mmol/L
Previous: 4.4 mmol/L
Normal: 3.5 - 5.1 mmol/L
Component: Glucose
Latest: 1O4 mg/dL
Previous: 98 mg/dL
Normal: 70 - 99 mg/dL
Status: High
Component: Chloride
Latest: 101 mmol/L
Previous: 100 mmol/L
Normal: 98 - 107 mmol/L
`),
    rows: [
      v("Sodium", "133", "mmol/L", "135 - 145", "low"),
      { ...v("Potassium", "4.0", "mmol/L", "3.5 - 5.1"), doubt: "unsure" },
      { ...v("Glucose", "104", "mg/dL", "70 - 99", "high"), doubt: "unsure" },
      v("Chloride", "101", "mmol/L", "98 - 107"),
    ],
  },
  {
    id: "L30NoisePasted",
    layout:
      "blocks among lines that are no test: a short date, an address, sentences; a range over its value",
    lines: pasted(`
Dec 21
Northgate Example Clinic
12 Sample Lane, Faketown
Call 555-0100 if you have questions
Your doctor has reviewed these results.
Ferritin
15 - 150 ng/mL
9 ng/mL
Low
Vitamin B12
200 - 900 pg/mL
512 pg/mL
Next visit
Jan 8
Transferrin saturation
Latest
14 %
20 - 50 %
Low
Urine sediment
15-20 por campo
0 - 5
`),
    rows: [
      v("Ferritin", "9", "ng/mL", "15 - 150", "low"),
      v("Vitamin B12", "512", "pg/mL", "200 - 900"),
      v("Transferrin saturation", "14", "%", "20 - 50", "low"),
      { ...v("Urine sediment", "15-20 por campo", "", "0 - 5"), doubt: "unsure" },
    ],
  },
  {
    id: "L31BareDatesPasted",
    layout:
      "blocks each with a date alone on a line, inside the block or over it; a birth date that is nobody's",
    lines: pasted(`
Avery Samplewood
Date of birth
03/14/1948
Hemoglobin A1c
11/02/2026
7.4 %
4.0 - 5.6 %
High
Hemoglobin A1c
08/04/2026
7.9 %
4.0 - 5.6 %
High
May 6, 2026
LDL cholesterol
121 mg/dL
0 - 99 mg/dL
High
HDL cholesterol
44 mg/dL
40 - 60 mg/dL
`),
    rows: [
      ...on("2026-11-02", v("Hemoglobin A1c", "7.4", "%", "4.0 - 5.6", "high")),
      ...on("2026-08-04", v("Hemoglobin A1c", "7.9", "%", "4.0 - 5.6", "high")),
      ...on(
        "2026-05-06",
        v("LDL cholesterol", "121", "mg/dL", "0 - 99", "high"),
        v("HDL cholesterol", "44", "mg/dL", "40 - 60"),
      ),
    ].map((row) => ({ ...row, doubt: "unsure" as const })),
  },
  {
    id: "L32DatesPdf",
    layout: "a table with a date a column, newest first, a test missing on one date",
    lines: printed(
      [0, 200, 300, 400, 500, 600],
      `
Cumulative results
Test | 12/01/2026 | 09/02/2026 | 06/03/2026 | Units | Reference Range
Hemoglobin A1c | 7.1 | 7.6 | 8.2 | % | 4.0 - 5.6
Glucose | 142 H | 151 H | | mg/dL | 70 - 99
Creatinine | 1.1 | | 1.0 | mg/dL | 0.6 - 1.2
Potassium | 4.4 | 4.6 | 5.3 H | mmol/L | 3.5 - 5.1
`,
    ),
    rows: [
      ...on("2026-12-01", v("Hemoglobin A1c", "7.1", "%", "4.0 - 5.6")),
      ...on("2026-09-02", v("Hemoglobin A1c", "7.6", "%", "4.0 - 5.6")),
      ...on("2026-06-03", v("Hemoglobin A1c", "8.2", "%", "4.0 - 5.6")),
      ...on("2026-12-01", v("Glucose", "142", "mg/dL", "70 - 99", "high")),
      ...on("2026-09-02", v("Glucose", "151", "mg/dL", "70 - 99", "high")),
      ...on("2026-12-01", v("Creatinine", "1.1", "mg/dL", "0.6 - 1.2")),
      ...on("2026-06-03", v("Creatinine", "1.0", "mg/dL", "0.6 - 1.2")),
      ...on("2026-12-01", v("Potassium", "4.4", "mmol/L", "3.5 - 5.1")),
      ...on("2026-09-02", v("Potassium", "4.6", "mmol/L", "3.5 - 5.1")),
      ...on("2026-06-03", v("Potassium", "5.3", "mmol/L", "3.5 - 5.1", "high")),
    ],
  },
  {
    id: "L33DatesPasted",
    layout: "dates in columns pasted with tabs, months in words, newest last, dashes for a test not done",
    lines: pasted(`
Trend
Component\tMar 3, 2026\tJul 14, 2026\tNov 20, 2026\tStandard Range
TSH\t5.9\t4.8\t3.2\t0.4 - 4.5 mIU/L
Free T4\t-\t1.0\t1.2\t0.8 - 1.8 ng/dL
LDL cholesterol\t148\t\t112\t<100 mg/dL
`),
    rows: [
      ...on("2026-03-03", v("TSH", "5.9", "mIU/L", "0.4 - 4.5")),
      ...on("2026-07-14", v("TSH", "4.8", "mIU/L", "0.4 - 4.5")),
      ...on("2026-11-20", v("TSH", "3.2", "mIU/L", "0.4 - 4.5")),
      ...on("2026-07-14", v("Free T4", "1.0", "ng/dL", "0.8 - 1.8")),
      ...on("2026-11-20", v("Free T4", "1.2", "ng/dL", "0.8 - 1.8")),
      ...on("2026-03-03", v("LDL cholesterol", "148", "mg/dL", "<100")),
      ...on("2026-11-20", v("LDL cholesterol", "112", "mg/dL", "<100")),
    ],
  },
  {
    id: "L34PreviousPasted",
    layout: "a column of the earlier result beside this one: never this report's value",
    lines: pasted(`
Collected: 10/19/2026
Test\tResult\tPrevious Result\tUnits\tReference Range
Sodium\t133 L\t139\tmmol/L\t135 - 145
Potassium\t4.2\t5.4 H\tmmol/L\t3.5 - 5.1
Magnesium\t\t1.9\tmg/dL\t1.7 - 2.2
`),
    rows: on(
      "2026-10-19",
      v("Sodium", "133", "mmol/L", "135 - 145", "low"),
      v("Potassium", "4.2", "mmol/L", "3.5 - 5.1"),
    ),
  },
  {
    id: "L35DatesDownPdf",
    layout: "dates down the side, a test a column with its unit in the heading, a test not done on one date",
    lines: printed(
      [0, 140, 340, 540, 740],
      `
Results over time
Date | Sodium (mmol/L) | Potassium (mmol/L) | Creatinine (mg/dL) | Hemoglobin A1c (%)
2026-12-01 | 133 L | 4.4 | 1.1 | 7.1
2026-09-02 | 139 | 5.3 H | | 7.6
2026-06-03 | 140 | 4.6 | 1.0 | -
Page 1 of 1
`,
    ),
    rows: [
      ...on(
        "2026-12-01",
        v("Sodium", "133", "mmol/L", "", "low"),
        v("Potassium", "4.4", "mmol/L"),
        v("Creatinine", "1.1", "mg/dL"),
        v("Hemoglobin A1c", "7.1", "%"),
      ),
      ...on(
        "2026-09-02",
        v("Sodium", "139", "mmol/L"),
        v("Potassium", "5.3", "mmol/L", "", "high"),
        v("Hemoglobin A1c", "7.6", "%"),
      ),
      ...on(
        "2026-06-03",
        v("Sodium", "140", "mmol/L"),
        v("Potassium", "4.6", "mmol/L"),
        v("Creatinine", "1.0", "mg/dL"),
      ),
    ],
  },
  {
    id: "L36DatesDownPasted",
    layout: "dates down the side pasted with tabs, in Spanish, a row of units under the header",
    lines: pasted(`
Historial de resultados
Fecha\tGlucosa\tColesterol total\tTrigliceridos
\tmg/dL\tmg/dL\tmg/dL
14/10/2026\t104\t212\t180
03/04/2026\t98\t\t165
`),
    rows: [
      ...on(
        "2026-10-14",
        v("Glucosa", "104", "mg/dL"),
        v("Colesterol total", "212", "mg/dL"),
        v("Trigliceridos", "180", "mg/dL"),
      ),
      // Under "Fecha", and beside 14/10, 03/04 may be April 3 or March 4: its rows are for a look.
      ...unproved("03/04/2026", v("Glucosa", "98", "mg/dL"), v("Trigliceridos", "165", "mg/dL")).map(
        (row) => ({
          ...row,
          doubt: "unsure" as const,
        }),
      ),
    ],
  },
];
