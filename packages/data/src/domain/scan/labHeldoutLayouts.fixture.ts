import type { LabFixturePage } from "./labPages.fixture";

import { at } from "./labPages.fixture";

/*
 * Made-up lab reports held out from the rules, of layouts other than a table with one header. Written by
 * someone who never read the rules, their right rows set down before the first run, never fitted to. Every
 * person, laboratory, portal and value is invented.
 */

/** Lines of "|"-separated cells, each cell at its column's x; an empty cell places nothing. */
function grid(xs: readonly number[], firstRow: number, lines: readonly string[]) {
  return lines.flatMap((line, row) =>
    line.split("|").flatMap((cell, column) => {
      const text = cell.trim();
      return text ? [at(xs[column] ?? 0, firstRow + row, text)] : [];
    }),
  );
}

const LH11_DAY = { day: "2026-03-09" };
const LH12_DAY = { day: "2025-11-18" };
const LH14_TEST = { name: "Hemoglobin A1c", unit: "%", low: "4.0", high: "5.6" };
const LH15_DAY = { day: "2026-05-21" };
const LH16_DAY = { day: "2026-01-27" };
const LH17_DAY = { day: "2025-08-06" };
const LH18_DAY = { day: "2026-04-14" };

const LH13_HGB = { name: "Hemoglobin", unit: "g/dL", low: "12.0", high: "15.5" };
const LH13_CREAT = { name: "Creatinine", unit: "mg/dL", low: "0.57", high: "1.00" };
const LH13_K = { name: "Potassium", unit: "mmol/L", low: "3.5", high: "5.2" };
const LH13_CRP = { name: "C-Reactive Protein", unit: "mg/L", rangeText: "<10" };

export const LAB_HELDOUT_LAYOUTS: readonly LabFixturePage[] = [
  {
    id: "LH11",
    layout: "stacked blocks, a test to a block",
    lines: [
      at(40, 0, "Example Valley Laboratory"),
      at(40, 1, "Patient: Marlo Testperson"),
      at(440, 1, "DOB: 02/14/1951"),
      at(40, 2, "Collected: 03/09/2026 8:12 AM"),
      at(440, 2, "Reported: 03/10/2026 6:40 AM"),
      at(40, 4, "BASIC METABOLIC PANEL"),

      at(40, 6, "Glucose"),
      at(40, 7, "112 mg/dL"),
      at(40, 8, "Reference range: 65 - 99 mg/dL"),
      at(40, 9, "High"),

      at(40, 11, "Urea Nitrogen (BUN)"),
      at(40, 12, "19 mg/dL"),
      at(40, 13, "Reference range: 7 - 25 mg/dL"),
      at(40, 14, "Normal"),

      at(40, 16, "Creatinine"),
      at(40, 17, "1.31 mg/dL"),
      at(40, 18, "Reference range: 0.70 - 1.28 mg/dL"),
      at(40, 19, "High"),

      at(40, 21, "eGFR"),
      at(40, 22, "56 mL/min/1.73m2"),
      at(40, 23, "Reference range: >59 mL/min/1.73m2"),
      at(40, 24, "Low"),

      at(40, 26, "Sodium"),
      at(40, 27, "139 mmol/L"),
      at(40, 28, "Reference range: 135 - 146 mmol/L"),
      at(40, 29, "Normal"),

      at(40, 31, "Potassium"),
      at(40, 32, "4.4 mmol/L"),
      at(40, 33, "Reference range: 3.5 - 5.3 mmol/L"),
      at(40, 34, "Normal"),

      at(40, 36, "Calcium"),
      at(40, 37, "9.2 mg/dL"),
      at(40, 38, "Reference range: 8.6 - 10.3 mg/dL"),
      at(40, 39, "Normal"),

      at(40, 41, "Fasting reference interval shown for glucose."),
      at(40, 42, "Page 1 of 1"),
    ],
    rows: [
      {
        values: {
          name: "Glucose",
          result: "112",
          unit: "mg/dL",
          low: "65",
          high: "99",
          flag: "high",
          ...LH11_DAY,
        },
      },
      {
        values: {
          name: "Urea Nitrogen (BUN)",
          result: "19",
          unit: "mg/dL",
          low: "7",
          high: "25",
          ...LH11_DAY,
        },
      },
      {
        values: {
          name: "Creatinine",
          result: "1.31",
          unit: "mg/dL",
          low: "0.70",
          high: "1.28",
          flag: "high",
          ...LH11_DAY,
        },
      },
      {
        values: {
          name: "eGFR",
          result: "56",
          unit: "mL/min/1.73m2",
          rangeText: ">59",
          flag: "low",
          ...LH11_DAY,
        },
      },
      { values: { name: "Sodium", result: "139", unit: "mmol/L", low: "135", high: "146", ...LH11_DAY } },
      { values: { name: "Potassium", result: "4.4", unit: "mmol/L", low: "3.5", high: "5.3", ...LH11_DAY } },
      { values: { name: "Calcium", result: "9.2", unit: "mg/dL", low: "8.6", high: "10.3", ...LH11_DAY } },
    ],
  },
  {
    id: "LH12",
    layout: "headerless lines, a test to a line",
    lines: [
      at(40, 0, "PRETEND CREEK CLINIC LAB"),
      at(40, 1, "Name: Quill Exampleton"),
      at(500, 1, "Sex: F   Age: 78"),
      at(40, 2, "Collection Date: 11/18/2025"),
      at(500, 2, "Specimen: Urine, clean catch"),
      at(40, 4, "Urinalysis, Complete"),
      ...grid([40, 320, 440, 500, 680], 5, [
        "Color|Yellow||Yellow",
        "Appearance|Cloudy|A|Clear",
        "Specific Gravity|1.018||1.005 - 1.030",
        "pH|6.5||5.0 - 8.0",
        "Glucose|Negative||Negative",
        "Ketones|Negative||Negative",
        "Protein|1+|A|Negative",
        "Nitrite|Positive|A|Negative",
        "WBC|24|H|0 - 5|/HPF",
        "RBC|2||0 - 3|/HPF",
      ]),
      at(40, 16, "Comment: Culture to follow if indicated."),
      at(40, 18, "Performed at Pretend Creek Clinic Lab, 1 Nowhere Lane"),
    ],
    rows: [
      { values: { name: "Color", result: "Yellow", rangeText: "Yellow", ...LH12_DAY } },
      { values: { name: "Appearance", result: "Cloudy", rangeText: "Clear", flag: "abnormal", ...LH12_DAY } },
      { values: { name: "Specific Gravity", result: "1.018", low: "1.005", high: "1.030", ...LH12_DAY } },
      { values: { name: "pH", result: "6.5", low: "5.0", high: "8.0", ...LH12_DAY } },
      { values: { name: "Glucose", result: "Negative", rangeText: "Negative", ...LH12_DAY } },
      { values: { name: "Ketones", result: "Negative", rangeText: "Negative", ...LH12_DAY } },
      { values: { name: "Protein", result: "1+", rangeText: "Negative", flag: "abnormal", ...LH12_DAY } },
      {
        values: { name: "Nitrite", result: "Positive", rangeText: "Negative", flag: "abnormal", ...LH12_DAY },
      },
      {
        values: { name: "WBC", result: "24", unit: "/HPF", low: "0", high: "5", flag: "high", ...LH12_DAY },
      },
      { values: { name: "RBC", result: "2", unit: "/HPF", low: "0", high: "3", ...LH12_DAY } },
    ],
  },
  {
    id: "LH13",
    layout: "a column of results per date",
    lines: [
      at(40, 0, "Imaginary Harbor Medical Group"),
      at(40, 1, "Cumulative Lab Results"),
      at(40, 2, "Patient: Fennel Madeup"),
      at(580, 2, "MRN: 000-TEST-13"),
      ...grid([40, 300, 440, 580, 740, 940], 4, [
        "Test|01/12/2026|04/20/2026|07/15/2026|Reference Range|Units",
        "Hemoglobin|11.4 L|11.9 L|12.6|12.0 - 15.5|g/dL",
        "Creatinine|0.88|0.94|1.07 H|0.57 - 1.00|mg/dL",
        "Potassium|4.1|3.9|4.6|3.5 - 5.2|mmol/L",
        "C-Reactive Protein|14 H||6|<10|mg/L",
      ]),
      at(40, 10, "L = Low   H = High"),
      at(40, 11, "Printed 07/22/2026"),
      at(740, 11, "Page 1 of 1"),
    ],
    rows: [
      { values: { ...LH13_HGB, result: "11.4", flag: "low", day: "2026-01-12" } },
      { values: { ...LH13_HGB, result: "11.9", flag: "low", day: "2026-04-20" } },
      { values: { ...LH13_HGB, result: "12.6", day: "2026-07-15" } },
      { values: { ...LH13_CREAT, result: "0.88", day: "2026-01-12" } },
      { values: { ...LH13_CREAT, result: "0.94", day: "2026-04-20" } },
      { values: { ...LH13_CREAT, result: "1.07", flag: "high", day: "2026-07-15" } },
      { values: { ...LH13_K, result: "4.1", day: "2026-01-12" } },
      { values: { ...LH13_K, result: "3.9", day: "2026-04-20" } },
      { values: { ...LH13_K, result: "4.6", day: "2026-07-15" } },
      { values: { ...LH13_CRP, result: "14", flag: "high", day: "2026-01-12" } },
      { values: { ...LH13_CRP, result: "6", day: "2026-07-15" } },
    ],
  },
  {
    id: "LH14",
    layout: "one test's history, a line per date",
    lines: [
      at(40, 0, "MyMadeUpHealth"),
      at(40, 1, "Test Results > Past Results"),
      at(40, 3, "Hemoglobin A1c"),
      at(40, 4, "Standard range: 4.0 - 5.6 %"),
      ...grid([40, 280, 440], 6, [
        "Jun 9, 2026|6.8 %|High",
        "Mar 3, 2026|7.1 %|High",
        "Nov 24, 2025|7.4 %|High",
        "Aug 12, 2025|7.9 %|High",
        "Apr 30, 2025|6.2 %|High",
        "Oct 17, 2024|5.6 %",
        "Apr 2, 2024|5.4 %",
      ]),
      at(40, 14, "Showing 7 of 7 results"),
      at(40, 15, "Dates shown are the dates of collection."),
    ],
    rows: [
      { values: { ...LH14_TEST, result: "6.8", flag: "high", day: "2026-06-09" } },
      { values: { ...LH14_TEST, result: "7.1", flag: "high", day: "2026-03-03" } },
      { values: { ...LH14_TEST, result: "7.4", flag: "high", day: "2025-11-24" } },
      { values: { ...LH14_TEST, result: "7.9", flag: "high", day: "2025-08-12" } },
      { values: { ...LH14_TEST, result: "6.2", flag: "high", day: "2025-04-30" } },
      { values: { ...LH14_TEST, result: "5.6", day: "2024-10-17" } },
      { values: { ...LH14_TEST, result: "5.4", day: "2024-04-02" } },
    ],
  },
  {
    id: "LH15",
    layout: "a portal's cards, two across",
    lines: [
      at(40, 0, "Pretend Patient Portal"),
      at(720, 0, "Menu"),
      at(40, 1.5, "Lipid Panel and Thyroid"),
      at(40, 2.5, "Collected on May 21, 2026"),
      at(40, 3.5, "Ordered by Sorrel Invented, MD"),
      ...grid([40, 480], 5.5, [
        "Cholesterol, Total|Triglycerides",
        "214 mg/dL|138 mg/dL",
        "Normal range: <200 mg/dL|Normal range: <150 mg/dL",
        "High",
      ]),
      ...grid([40, 480], 10.5, [
        "HDL Cholesterol|LDL Cholesterol",
        "47 mg/dL|139 mg/dL",
        "Normal range: >39 mg/dL|Normal range: <100 mg/dL",
        "|High",
      ]),
      ...grid([40, 480], 15.5, [
        "TSH|Free T4",
        "5.81 uIU/mL|1.02 ng/dL",
        "Normal range: 0.45 - 4.50 uIU/mL|Normal range: 0.82 - 1.77 ng/dL",
        "High",
      ]),
      at(40, 20.5, "Questions about your results? Message your care team."),
    ],
    rows: [
      {
        values: {
          name: "Cholesterol, Total",
          result: "214",
          unit: "mg/dL",
          rangeText: "<200",
          flag: "high",
          ...LH15_DAY,
        },
      },
      { values: { name: "Triglycerides", result: "138", unit: "mg/dL", rangeText: "<150", ...LH15_DAY } },
      { values: { name: "HDL Cholesterol", result: "47", unit: "mg/dL", rangeText: ">39", ...LH15_DAY } },
      {
        values: {
          name: "LDL Cholesterol",
          result: "139",
          unit: "mg/dL",
          rangeText: "<100",
          flag: "high",
          ...LH15_DAY,
        },
      },
      {
        values: {
          name: "TSH",
          result: "5.81",
          unit: "uIU/mL",
          low: "0.45",
          high: "4.50",
          flag: "high",
          ...LH15_DAY,
        },
      },
      { values: { name: "Free T4", result: "1.02", unit: "ng/dL", low: "0.82", high: "1.77", ...LH15_DAY } },
    ],
  },
  {
    id: "LH16",
    layout: "two columns of tests, each half with its headings",
    lines: [
      at(40, 0, "FICTIONAL RIDGE HOSPITAL"),
      at(620, 0, "Department of Laboratory Medicine"),
      at(40, 1, "Patient: Basil Notreal"),
      at(620, 1, "Accession: TEST-0016"),
      at(40, 2, "Collected: 01/27/2026 06:05"),
      at(620, 2, "Received: 01/27/2026 06:48"),
      at(40, 4, "Comprehensive Metabolic Panel"),
      ...grid([40, 220, 300, 360, 450, 620, 800, 880, 940, 1030], 5, [
        "Test|Result|Flag|Units|Range|Test|Result|Flag|Units|Range",
        "Sodium|133|L|mmol/L|136 - 145|Calcium|8.9||mg/dL|8.5 - 10.5",
        "Potassium|4.7||mmol/L|3.5 - 5.1|Protein, Total|6.4||g/dL|6.0 - 8.3",
        "Chloride|99||mmol/L|98 - 107|Albumin|3.2|L|g/dL|3.5 - 5.0",
        "CO2|26||mmol/L|22 - 29|Bilirubin, Total|0.7||mg/dL|0.2 - 1.2",
        "BUN|31|H|mg/dL|8 - 23|AST|28||U/L|10 - 40",
        "Creatinine|1.12||mg/dL|0.60 - 1.20|ALT|22||U/L|7 - 56",
      ]),
      at(40, 13, "Specimen slightly hemolyzed."),
      at(40, 15, "Final Report"),
      at(620, 15, "Page 1 of 1"),
    ],
    rows: [
      {
        values: {
          name: "Sodium",
          result: "133",
          unit: "mmol/L",
          low: "136",
          high: "145",
          flag: "low",
          ...LH16_DAY,
        },
      },
      { values: { name: "Potassium", result: "4.7", unit: "mmol/L", low: "3.5", high: "5.1", ...LH16_DAY } },
      { values: { name: "Chloride", result: "99", unit: "mmol/L", low: "98", high: "107", ...LH16_DAY } },
      { values: { name: "CO2", result: "26", unit: "mmol/L", low: "22", high: "29", ...LH16_DAY } },
      {
        values: { name: "BUN", result: "31", unit: "mg/dL", low: "8", high: "23", flag: "high", ...LH16_DAY },
      },
      {
        values: { name: "Creatinine", result: "1.12", unit: "mg/dL", low: "0.60", high: "1.20", ...LH16_DAY },
      },
      { values: { name: "Calcium", result: "8.9", unit: "mg/dL", low: "8.5", high: "10.5", ...LH16_DAY } },
      {
        values: { name: "Protein, Total", result: "6.4", unit: "g/dL", low: "6.0", high: "8.3", ...LH16_DAY },
      },
      {
        values: {
          name: "Albumin",
          result: "3.2",
          unit: "g/dL",
          low: "3.5",
          high: "5.0",
          flag: "low",
          ...LH16_DAY,
        },
      },
      {
        values: {
          name: "Bilirubin, Total",
          result: "0.7",
          unit: "mg/dL",
          low: "0.2",
          high: "1.2",
          ...LH16_DAY,
        },
      },
      { values: { name: "AST", result: "28", unit: "U/L", low: "10", high: "40", ...LH16_DAY } },
      { values: { name: "ALT", result: "22", unit: "U/L", low: "7", high: "56", ...LH16_DAY } },
    ],
  },
  {
    id: "LH17",
    layout: "two columns of tests, no headings",
    lines: [
      at(40, 0, "Sample Meadow Family Practice"),
      at(40, 1, "Juniper Placeholder"),
      at(540, 1, "DOB 09/03/1944"),
      at(40, 2, "Drawn 08/06/2025"),
      at(540, 2, "CBC with Differential, Ferritin"),
      ...grid([40, 200, 260, 290, 430, 540, 700, 760, 790, 930], 4, [
        "WBC|6.8||4.0 - 11.0|K/uL|Neutrophils|61||40 - 74|%",
        "RBC|3.62|L|3.80 - 5.20|M/uL|Lymphocytes|27||19 - 48|%",
        "Hemoglobin|10.9|L|11.7 - 15.7|g/dL|Monocytes|8||4 - 12|%",
        "Hematocrit|33.1|L|35.0 - 47.0|%|Eosinophils|3||0 - 7|%",
        "MCV|91||80 - 100|fL|Basophils|1||0 - 2|%",
        "Platelets|248||150 - 400|K/uL|Ferritin|Pending",
      ]),
      at(40, 11, "Reviewed by: T. Imaginary, NP"),
    ],
    rows: [
      { values: { name: "WBC", result: "6.8", unit: "K/uL", low: "4.0", high: "11.0", ...LH17_DAY } },
      {
        values: {
          name: "RBC",
          result: "3.62",
          unit: "M/uL",
          low: "3.80",
          high: "5.20",
          flag: "low",
          ...LH17_DAY,
        },
      },
      {
        values: {
          name: "Hemoglobin",
          result: "10.9",
          unit: "g/dL",
          low: "11.7",
          high: "15.7",
          flag: "low",
          ...LH17_DAY,
        },
      },
      {
        values: {
          name: "Hematocrit",
          result: "33.1",
          unit: "%",
          low: "35.0",
          high: "47.0",
          flag: "low",
          ...LH17_DAY,
        },
      },
      { values: { name: "MCV", result: "91", unit: "fL", low: "80", high: "100", ...LH17_DAY } },
      { values: { name: "Platelets", result: "248", unit: "K/uL", low: "150", high: "400", ...LH17_DAY } },
      { values: { name: "Neutrophils", result: "61", unit: "%", low: "40", high: "74", ...LH17_DAY } },
      { values: { name: "Lymphocytes", result: "27", unit: "%", low: "19", high: "48", ...LH17_DAY } },
      { values: { name: "Monocytes", result: "8", unit: "%", low: "4", high: "12", ...LH17_DAY } },
      { values: { name: "Eosinophils", result: "3", unit: "%", low: "0", high: "7", ...LH17_DAY } },
      { values: { name: "Basophils", result: "1", unit: "%", low: "0", high: "2", ...LH17_DAY } },
    ],
  },
  {
    id: "LH18",
    layout: "Spanish, stacked blocks",
    lines: [
      at(40, 0, "Laboratorio Clínico Valle Ficticio"),
      at(40, 1, "Paciente: Romero Inventado"),
      at(480, 1, "Edad: 71 años"),
      at(40, 2, "Fecha de toma de muestra: 14 de abril de 2026"),
      at(40, 3, "Fecha de informe: 15 de abril de 2026"),
      at(40, 5, "QUÍMICA SANGUÍNEA"),

      at(40, 7, "Glucosa"),
      at(40, 8, "Resultado: 118 mg/dL"),
      at(320, 8, "Alto"),
      at(40, 9, "Valores de referencia: 70 - 100 mg/dL"),

      at(40, 11, "Creatinina"),
      at(40, 12, "Resultado: 0.96 mg/dL"),
      at(40, 13, "Valores de referencia: 0.70 - 1.30 mg/dL"),

      at(40, 15, "Ácido úrico"),
      at(40, 16, "Resultado: 7.9 mg/dL"),
      at(320, 16, "Alto"),
      at(40, 17, "Valores de referencia: 3.5 - 7.2 mg/dL"),

      at(40, 19, "Colesterol total"),
      at(40, 20, "Resultado: 187 mg/dL"),
      at(40, 21, "Valores de referencia: <200 mg/dL"),

      at(40, 23, "Vitamina D, 25-hidroxi"),
      at(40, 24, "Resultado: 22 ng/mL"),
      at(320, 24, "Bajo"),
      at(40, 25, "Valores de referencia: 30 - 100 ng/mL"),

      at(40, 27, "Factor reumatoide"),
      at(40, 28, "Resultado: Negativo"),
      at(40, 29, "Valores de referencia: Negativo"),

      at(40, 31, "Método: espectrofotometría automatizada"),
      at(40, 32, "Consulte estos resultados con su médico."),
      at(40, 33, "Página 1 de 1"),
    ],
    rows: [
      {
        values: {
          name: "Glucosa",
          result: "118",
          unit: "mg/dL",
          low: "70",
          high: "100",
          flag: "high",
          ...LH18_DAY,
        },
      },
      {
        values: { name: "Creatinina", result: "0.96", unit: "mg/dL", low: "0.70", high: "1.30", ...LH18_DAY },
      },
      {
        values: {
          name: "Ácido úrico",
          result: "7.9",
          unit: "mg/dL",
          low: "3.5",
          high: "7.2",
          flag: "high",
          ...LH18_DAY,
        },
      },
      { values: { name: "Colesterol total", result: "187", unit: "mg/dL", rangeText: "<200", ...LH18_DAY } },
      {
        values: {
          name: "Vitamina D, 25-hidroxi",
          result: "22",
          unit: "ng/mL",
          low: "30",
          high: "100",
          flag: "low",
          ...LH18_DAY,
        },
      },
      { values: { name: "Factor reumatoide", result: "Negativo", rangeText: "Negativo", ...LH18_DAY } },
    ],
  },
];
