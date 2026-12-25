import type { LabFixturePage, LabFixtureRow } from "./labPages.fixture";
import type { ScanLine } from "./scanText";

import { at, typed } from "./labPages.fixture";

// Made-up lab reports held out from the rules: written before the rules by someone who never read them, their
// right rows set down before the first run, and never fitted to. No real person, lab, portal, doctor, address
// or value. No index exports this, so the app never carries it.

type Values = LabFixtureRow["values"];
type Flag = "high" | "low" | "abnormal";

/** Lines as pasted: a tab between a table's cells. */
const pasted = (text: string) => typed(...text.trim().split("\n"));
/** A page as a PDF gives it: each cell a line at its column's place, a blank line a skipped row. */
const printed = (columns: readonly number[], text: string): ScanLine[] =>
  text
    .replace(/^\n/, "")
    .trimEnd()
    .split("\n")
    .flatMap((line, y) =>
      line.split("|").flatMap((cell, i) => (cell.trim() ? [at(columns[i] ?? 0, y, cell.trim())] : [])),
    );

/** One right value: a range of two numbers is `[low, high]`, any other is the text as printed. */
const v = (
  name: string,
  result: string,
  unit?: string,
  range?: readonly [string, string] | string,
  flag?: Flag,
): Values => ({
  name,
  result,
  ...(unit && { unit }),
  ...(typeof range === "string" ? { rangeText: range } : range && { low: range[0], high: range[1] }),
  ...(flag && { flag }),
});
/** The page's rows, each carrying the page's day when it prints one. */
const rows = (day: string | undefined, ...list: Values[]): LabFixtureRow[] =>
  list.map((values) => ({ values: day ? { ...values, day } : values }));

export const LAB_HELDOUT: readonly LabFixturePage[] = [
  {
    id: "LH01PlainTablePdf",
    layout: "PDF table: Test, Result, Flag, Units, Reference Range; H and L flags; English all-digit date",
    lines: printed(
      [40, 320, 420, 500, 620],
      `
NORTHGATE EXAMPLE LABORATORY
Chemistry Report
Patient: Avery Samplewood
Collected: 11/03/2026 08:10

Test | Result | Flag | Units | Reference Range
Sodium | 131 | L | mmol/L | 135 - 145
Potassium | 4.1 | | mmol/L | 3.5 - 5.1
Chloride | 99 | | mmol/L | 98 - 107
Carbon Dioxide | 24 | | mmol/L | 22 - 29
Urea Nitrogen (BUN) | 31 | H | mg/dL | 7 - 25
Creatinine | 1.42 | H | mg/dL | 0.60 - 1.20
Glucose | 104 | H | mg/dL | 70 - 99
Calcium | 9.2 | | mg/dL | 8.6 - 10.3
eGFR | 48 | L | mL/min/1.73m2 | >=60
`,
    ),
    rows: rows(
      "2026-11-03",
      v("Sodium", "131", "mmol/L", ["135", "145"], "low"),
      v("Potassium", "4.1", "mmol/L", ["3.5", "5.1"]),
      v("Chloride", "99", "mmol/L", ["98", "107"]),
      v("Carbon Dioxide", "24", "mmol/L", ["22", "29"]),
      v("Urea Nitrogen (BUN)", "31", "mg/dL", ["7", "25"], "high"),
      v("Creatinine", "1.42", "mg/dL", ["0.60", "1.20"], "high"),
      v("Glucose", "104", "mg/dL", ["70", "99"], "high"),
      v("Calcium", "9.2", "mg/dL", ["8.6", "10.3"]),
      v("eGFR", "48", "mL/min/1.73m2", ">=60", "low"),
    ),
  },
  {
    id: "LH02PlainTablePasted",
    layout:
      "pasted table: Test Name, Result, Flag, Unit, Reference Interval; High and Low in words; ISO date",
    lines: pasted(`
Brookfield Sample Diagnostics
Complete Blood Count
Date collected: 2025-06-17
Test Name\tResult\tFlag\tUnit\tReference Interval
WBC\t11.8\tHigh\t10^3/uL\t4.0-10.5
RBC\t4.52\t\t10^6/uL\t4.20-5.80
Hemoglobin\t11.9\tLow\tg/dL\t13.0-17.0
Hematocrit\t36.4\tLow\t%\t38.0-50.0
MCV\t88\t\tfL\t80-100
MCH\t29.1\t\tpg\t27.0-33.0
Platelets\t412\tHigh\t10^3/uL\t150-400
Neutrophils\t71\t\t%\t40-75
`),
    rows: rows(
      "2025-06-17",
      v("WBC", "11.8", "10^3/uL", ["4.0", "10.5"], "high"),
      v("RBC", "4.52", "10^6/uL", ["4.20", "5.80"]),
      v("Hemoglobin", "11.9", "g/dL", ["13.0", "17.0"], "low"),
      v("Hematocrit", "36.4", "%", ["38.0", "50.0"], "low"),
      v("MCV", "88", "fL", ["80", "100"]),
      v("MCH", "29.1", "pg", ["27.0", "33.0"]),
      v("Platelets", "412", "10^3/uL", ["150", "400"], "high"),
      v("Neutrophils", "71", "%", ["40", "75"]),
    ),
  },
  {
    id: "LH03ReorderedPanelsPdf",
    layout:
      "PDF table, columns reordered (Code, Test, Reference Range, Result, Units, Flag, Status), panel headings; named-month dates",
    lines: printed(
      [40, 120, 360, 520, 610, 760, 830],
      `
PINE HOLLOW EXAMPLE MEDICAL LABORATORY
Patient: Jordan Testerman | | | DOB: 14-Feb-1952
Collected: 03-Nov-2026 07:42 | | | Reported: 04-Nov-2026 13:05

Code | Test | Reference Range | Result | Units | Flag | Status
Basic Metabolic Panel
C101 | Sodium | 135 - 145 | 138 | mmol/L | | Final
C102 | Potassium | 3.5 - 5.1 | 6.3 | mmol/L | HH | Final
C103 | Chloride | 98 - 107 | 101 | mmol/L | | Final
C104 | Glucose | 70 - 99 | 92 | mg/dL | | Final
C105 | Creatinine | 0.60 - 1.20 | 0.94 | mg/dL | | Final
C106 | eGFR | >=60 | 82 | mL/min/1.73m2 | | Final
C107 | Calcium | 8.6 - 10.3 | 8.1 | mg/dL | L | Final

Lipid Panel
C201 | Cholesterol, Total | <200 | 236 | mg/dL | H | Final
C202 | Triglycerides | <150 | 141 | mg/dL | | Final
C203 | HDL Cholesterol | >40 | 38 | mg/dL | L | Final
C204 | LDL Cholesterol | <100 | 170 | mg/dL | H | Final
C205 | Non-HDL Cholesterol | <130 | 198 | mg/dL | H | Final
`,
    ),
    rows: rows(
      "2026-11-03",
      v("Sodium", "138", "mmol/L", ["135", "145"]),
      v("Potassium", "6.3", "mmol/L", ["3.5", "5.1"], "high"),
      v("Chloride", "101", "mmol/L", ["98", "107"]),
      v("Glucose", "92", "mg/dL", ["70", "99"]),
      v("Creatinine", "0.94", "mg/dL", ["0.60", "1.20"]),
      v("eGFR", "82", "mL/min/1.73m2", ">=60"),
      v("Calcium", "8.1", "mg/dL", ["8.6", "10.3"], "low"),
      v("Cholesterol, Total", "236", "mg/dL", "<200", "high"),
      v("Triglycerides", "141", "mg/dL", "<150"),
      v("HDL Cholesterol", "38", "mg/dL", ">40", "low"),
      v("LDL Cholesterol", "170", "mg/dL", "<100", "high"),
      v("Non-HDL Cholesterol", "198", "mg/dL", "<130", "high"),
    ),
  },
  {
    id: "LH04ReorderedPanelsPasted",
    layout:
      "pasted table, range before value (Component, Standard Range, Your Value, Units, Method, Flag), panel headings; named-month date",
    lines: pasted(`
Lakeshore Example Health - Test Results
Name: Morgan Placeholder
Collected: March 14, 2025 9:20 AM
Resulted: March 15, 2025
Component\tStandard Range\tYour Value\tUnits\tMethod\tFlag
Thyroid Panel
TSH\t0.40-4.50\t6.82\tmIU/L\tImmunoassay\tH
Free T4\t0.8-1.8\t0.7\tng/dL\tImmunoassay\tL
Liver Panel
ALT\t7-52\t34\tU/L\tEnzymatic
AST\t10-40\t29\tU/L\tEnzymatic
Alkaline Phosphatase\t40-129\t162\tU/L\tEnzymatic\tH
Total Bilirubin\t0.2-1.2\t0.6\tmg/dL\tColorimetric
Albumin\t3.5-5.0\t3.2\tg/dL\tColorimetric\tL
Total Protein\t6.0-8.3\t6.8\tg/dL\tColorimetric
Diabetes Monitoring
Hemoglobin A1c\t<5.7\t7.4\t%\tHPLC\tH
Glucose, Fasting\t70-99\t148\tmg/dL\tEnzymatic\tH
`),
    rows: rows(
      "2025-03-14",
      v("TSH", "6.82", "mIU/L", ["0.40", "4.50"], "high"),
      v("Free T4", "0.7", "ng/dL", ["0.8", "1.8"], "low"),
      v("ALT", "34", "U/L", ["7", "52"]),
      v("AST", "29", "U/L", ["10", "40"]),
      v("Alkaline Phosphatase", "162", "U/L", ["40", "129"], "high"),
      v("Total Bilirubin", "0.6", "mg/dL", ["0.2", "1.2"]),
      v("Albumin", "3.2", "g/dL", ["3.5", "5.0"], "low"),
      v("Total Protein", "6.8", "g/dL", ["6.0", "8.3"]),
      v("Hemoglobin A1c", "7.4", "%", "<5.7", "high"),
      v("Glucose, Fasting", "148", "mg/dL", ["70", "99"], "high"),
    ),
  },
  {
    id: "LH05WordsAndBoundsPdf",
    layout:
      "PDF table (Analyte, Result, Abn, Units, Expected): values in words, <5 and >100, A flags; no date",
    lines: printed(
      [40, 320, 480, 560, 680],
      `
CEDAR POINT SAMPLE CLINIC LABORATORY
Urinalysis and Screening
Patient: Riley Mockford

Analyte | Result | Abn | Units | Expected
Color | Yellow | | | Yellow
Specific Gravity | 1.018 | | | 1.005 - 1.030
pH | 6.0 | | | 5.0 - 8.0
Protein | Trace | A | | Negative
Glucose, Urine | Negative | | | Negative
Ketones | Negative | | | Negative
Leukocyte Esterase | Positive | A | | Negative
Nitrite | Not detected | | | Not detected
Urine Albumin | >100 | A | mg/L | <30
C-Reactive Protein | <5 | | mg/L | <5
`,
    ),
    rows: rows(
      undefined,
      v("Color", "Yellow", undefined, "Yellow"),
      v("Specific Gravity", "1.018", undefined, ["1.005", "1.030"]),
      v("pH", "6.0", undefined, ["5.0", "8.0"]),
      v("Protein", "Trace", undefined, "Negative", "abnormal"),
      v("Glucose, Urine", "Negative", undefined, "Negative"),
      v("Ketones", "Negative", undefined, "Negative"),
      v("Leukocyte Esterase", "Positive", undefined, "Negative", "abnormal"),
      v("Nitrite", "Not detected", undefined, "Not detected"),
      v("Urine Albumin", ">100", "mg/L", "<30", "abnormal"),
      v("C-Reactive Protein", "<5", "mg/L", "<5"),
    ),
  },
  {
    id: "LH06FlagInResultPasted",
    layout:
      "pasted table (Test, Result, Units, Ref Range), the flag after the value in the result cell (H, L, HH, LL, A); reported date only",
    lines: pasted(`
Harbor Street Example Lab
Reported: 08/21/2024
Test\tResult\tUnits\tRef Range
Glucose\t152 H\tmg/dL\t70-99
Sodium\t118 LL\tmmol/L\t135-145
Potassium\t3.1 L\tmmol/L\t3.5-5.1
Chloride\t99\tmmol/L\t98-107
Magnesium\t2.0\tmg/dL\t1.6-2.6
Troponin I\t0.52 HH\tng/mL\t<0.04
Hemoglobin\t9.8 L\tg/dL\t12.0-16.0
Influenza A Antigen\tPositive A\t\tNegative
`),
    // A reported date proves no day: it stays unread, and the person says it once for the page.
    rows: rows(
      undefined,
      v("Glucose", "152", "mg/dL", ["70", "99"], "high"),
      v("Sodium", "118", "mmol/L", ["135", "145"], "low"),
      v("Potassium", "3.1", "mmol/L", ["3.5", "5.1"], "low"),
      v("Chloride", "99", "mmol/L", ["98", "107"]),
      v("Magnesium", "2.0", "mg/dL", ["1.6", "2.6"]),
      v("Troponin I", "0.52", "ng/mL", "<0.04", "high"),
      v("Hemoglobin", "9.8", "g/dL", ["12.0", "16.0"], "low"),
      v("Influenza A Antigen", "Positive", undefined, "Negative", "abnormal"),
    ),
  },
  {
    id: "LH07SpanishPdf",
    layout:
      "Spanish PDF table (Examen, Resultado, an unnamed * column, Unidades, Valores de referencia), patient block; day-first all-digit dates",
    lines: printed(
      [40, 330, 420, 470, 600],
      `
LABORATORIO CLÍNICO EJEMPLO DEL VALLE
Paciente: Camila Ejemplar Ficticia
Fecha de nacimiento: 12/05/1950
Fecha de toma: 03/11/2026 | | | | Fecha de informe: 04/11/2026
Médico solicitante: Dr. P. Inventado

Examen | Resultado | | Unidades | Valores de referencia
Glucosa en ayunas | 126 | * | mg/dL | 70 - 100
Urea | 38 | | mg/dL | 15 - 45
Creatinina | 0.9 | | mg/dL | 0.6 - 1.1
Ácido úrico | 7.9 | * | mg/dL | 2.5 - 6.0
Colesterol total | 188 | | mg/dL | <200
Triglicéridos | 210 | * | mg/dL | <150
Hemoglobina | 13.4 | | g/dL | 12.0 - 16.0
Hematocrito | 40 | | % | 36 - 46
Leucocitos | 7200 | | /mm3 | 4500 - 11000

* Resultado fuera del rango de referencia
`,
    ),
    rows: rows(
      "2026-11-03",
      v("Glucosa en ayunas", "126", "mg/dL", ["70", "100"], "abnormal"),
      v("Urea", "38", "mg/dL", ["15", "45"]),
      v("Creatinina", "0.9", "mg/dL", ["0.6", "1.1"]),
      v("Ácido úrico", "7.9", "mg/dL", ["2.5", "6.0"], "abnormal"),
      v("Colesterol total", "188", "mg/dL", "<200"),
      v("Triglicéridos", "210", "mg/dL", "<150", "abnormal"),
      v("Hemoglobina", "13.4", "g/dL", ["12.0", "16.0"]),
      v("Hematocrito", "40", "%", ["36", "46"]),
      v("Leucocitos", "7200", "/mm3", ["4500", "11000"]),
    ),
  },
  {
    id: "LH08SpanishPasted",
    layout:
      "Spanish pasted table (Prueba, Resultado, Unidades, Rango de referencia, Observación with Alto/Bajo); named-month Spanish date",
    lines: pasted(`
Centro de Análisis Muestra del Sur
Paciente: Mateo Prueba Inventada
Fecha de toma de muestra: 9 de abril de 2025
Prueba\tResultado\tUnidades\tRango de referencia\tObservación
Sodio\t140\tmmol/L\t135-145
Potasio\t3.2\tmmol/L\t3.5-5.1\tBajo
TSH\t5.9\tmUI/L\t0.4-4.0\tAlto
Hemoglobina glicosilada (HbA1c)\t5.4\t%\t<5.7
Plaquetas\t250\t10^3/uL\t150-450
Vitamina D (25-OH)\t18\tng/mL\t30-100\tBajo
Antígeno prostático (PSA)\t1.1\tng/mL\t<4.0
Sangre oculta en heces\tNegativo\t\tNegativo
`),
    rows: rows(
      "2025-04-09",
      v("Sodio", "140", "mmol/L", ["135", "145"]),
      v("Potasio", "3.2", "mmol/L", ["3.5", "5.1"], "low"),
      v("TSH", "5.9", "mUI/L", ["0.4", "4.0"], "high"),
      v("Hemoglobina glicosilada (HbA1c)", "5.4", "%", "<5.7"),
      v("Plaquetas", "250", "10^3/uL", ["150", "450"]),
      v("Vitamina D (25-OH)", "18", "ng/mL", ["30", "100"], "low"),
      v("Antígeno prostático (PSA)", "1.1", "ng/mL", "<4.0"),
      v("Sangre oculta en heces", "Negativo", undefined, "Negativo"),
    ),
  },
  {
    id: "LH09FullReportPdf",
    layout:
      "full PDF report: letterhead, patient block (DOB, address, ordering doctor), table with N/H/L flags, a comment between rows, footer; English all-digit dates",
    lines: printed(
      [40, 330, 430, 500, 620],
      `
MAPLE RIDGE EXAMPLE REFERENCE LABORATORY
100 Sample Lane, Faketown, ZZ 00000 | | | | Phone: 555-0100

Patient: Samplewood, Avery | | | | Accession: X0000123
DOB: 04/09/1948   Sex: F | | | | Ordering: Dr. R. Placeholder
Address: 12 Sample Lane, Faketown | | | | Fasting: Yes
Collected: 02/07/2026 09:15 | | | | Received: 02/07/2026 13:40
Reported: 02/08/2026 06:02

Test | Result | Flag | Units | Reference Range
TSH | 2.31 | N | mIU/L | 0.40 - 4.50
Free T4 | 1.2 | N | ng/dL | 0.8 - 1.8
Hemoglobin A1c | 6.3 | H | % | <5.7
Comment: an A1c of 5.7 to 6.4 % suggests an increased risk of diabetes.
Glucose | 118 | H | mg/dL | 70 - 99
Vitamin D, 25-Hydroxy | 22 | L | ng/mL | 30 - 100
Vitamin B12 | 480 | N | pg/mL | 232 - 1245
Ferritin | 9 | L | ng/mL | 16 - 232
Iron | 88 | N | ug/dL | 50 - 170
Magnesium | 2.1 | N | mg/dL | 1.6 - 2.6
Uric Acid | 5.0 | N | mg/dL | 2.5 - 7.0

Flags: N = normal, H = high, L = low
This report is for the ordering provider and is to be read with the full clinical picture.
Laboratory Director: Dr. Q. Nonesuch, MD
Page 1 of 1
`,
    ),
    rows: rows(
      "2026-02-07",
      v("TSH", "2.31", "mIU/L", ["0.40", "4.50"]),
      v("Free T4", "1.2", "ng/dL", ["0.8", "1.8"]),
      v("Hemoglobin A1c", "6.3", "%", "<5.7", "high"),
      v("Glucose", "118", "mg/dL", ["70", "99"], "high"),
      v("Vitamin D, 25-Hydroxy", "22", "ng/mL", ["30", "100"], "low"),
      v("Vitamin B12", "480", "pg/mL", ["232", "1245"]),
      v("Ferritin", "9", "ng/mL", ["16", "232"], "low"),
      v("Iron", "88", "ug/dL", ["50", "170"]),
      v("Magnesium", "2.1", "mg/dL", ["1.6", "2.6"]),
      v("Uric Acid", "5.0", "mg/dL", ["2.5", "7.0"]),
    ),
  },
  {
    id: "LH10PortalFullPasted",
    layout:
      "pasted portal page: patient block, table (Test, Value, Units, Normal Range, Flag) with Normal/Abnormal/High/Low in words, footer; English all-digit dates",
    lines: pasted(`
Willow Creek Example Family Practice - Patient Portal
Lab results for Casey Demoline
Date of birth: 07/22/1961
Ordered by: Dr. L. Makebelieve
Collected: 12/01/2025
Reported: 12/02/2025
Test\tValue\tUnits\tNormal Range\tFlag
Hepatitis C Antibody\tNon-reactive\t\tNon-reactive\tNormal
HIV 1/2 Antigen/Antibody\tNon-reactive\t\tNon-reactive\tNormal
Rheumatoid Factor\t38\tIU/mL\t<14\tAbnormal
ANA Screen\tPositive\t\tNegative\tAbnormal
Sed Rate (ESR)\t42\tmm/hr\t0-20\tHigh
C-Reactive Protein\t12.6\tmg/L\t<8.0\tHigh
Vitamin D, 25-OH\t19\tng/mL\t30-100\tLow
INR\t1.0\t\t0.9-1.1\tNormal
Hemoglobin\t13.9\tg/dL\t12.0-16.0\tNormal
Questions about these results? Send a message to your care team.
These results are for your information only and are not a diagnosis.
Page 1 of 1
`),
    rows: rows(
      "2025-12-01",
      v("Hepatitis C Antibody", "Non-reactive", undefined, "Non-reactive"),
      v("HIV 1/2 Antigen/Antibody", "Non-reactive", undefined, "Non-reactive"),
      v("Rheumatoid Factor", "38", "IU/mL", "<14", "abnormal"),
      v("ANA Screen", "Positive", undefined, "Negative", "abnormal"),
      v("Sed Rate (ESR)", "42", "mm/hr", ["0", "20"], "high"),
      v("C-Reactive Protein", "12.6", "mg/L", "<8.0", "high"),
      v("Vitamin D, 25-OH", "19", "ng/mL", ["30", "100"], "low"),
      v("INR", "1.0", undefined, ["0.9", "1.1"]),
      v("Hemoglobin", "13.9", "g/dL", ["12.0", "16.0"]),
    ),
  },
];
