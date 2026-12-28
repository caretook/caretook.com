import type { LabFixturePage } from "./labPages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { contactsTarget, weighContacts } from "./contactsTarget";
import { CORPUS } from "./corpus.fixture";
import { drugNames, matchDrug, nearDrug, genericOfDrug, nearestDrugs } from "./drugMatch";
import { FRESH } from "./fresh.fixture";
import { LAB_PAGES } from "./labPages.fixture";
import { labDay, readLabReport as readAsIs } from "./labRules";
import { dayAside } from "./labScore";
import { weighLabs } from "./labTarget";
import { medicationListTarget, weighList } from "./medicationListTarget";
import {
  at,
  CONTACT_PAGES,
  MEDICATION_PAGES,
  OTHER_PAGES,
  PAGE_DRUGS,
  photographed,
  typed,
} from "./pages.fixture";
import { level } from "./scanText";

// Read with the day's proof set aside (`dayAside`): these pages are about what a row holds. Whether a day is
// proved is asked of `readAsIs`.
const readLabReport = (text: Parameters<typeof readAsIs>[0]) => dayAside(readAsIs(text));

/** As the phone or the PDF reader hands a page over: turned level. */
const rowsOf = (lines: readonly ScanLine[]) => readLabReport({ lines: level(lines), barcodes: [] });
const asRead = (lines: readonly ScanLine[]) =>
  rowsOf(lines).map(({ reading, doubt }) => {
    // The number a value is in U.S. form is `labNumbers.test.ts`'s; a date asked about as printed is
    // `labUnread.test.ts`'s.
    const {
      resultIs: _,
      lowIs: __,
      highIs: ___,
      dayAsked: ____,
      dayApart: ______,
      dayOffer: _____,
      specimen: _______,
      ...values
    } = reading.values;
    return { values, doubt: doubt ?? null };
  });
const asRight = ({ rows }: LabFixturePage) =>
  rows.map(({ values, doubt }) => ({ values, doubt: doubt ?? null }));
const page = (id: string) => LAB_PAGES.find((one) => one.id === id)!;

describe("labDay", () => {
  it.each([
    ["2026-12-03", null, "2026-12-03"],
    ["2026-12-03 07:55", null, "2026-12-03"],
    ["03-Dec-2026", null, "2026-12-03"],
    ["03-Dec-26", null, "2026-12-03"],
    ["3 Dec 26", null, "2026-12-03"],
    ["3 decide 26", null, null],
    ["3/dic/26", null, "2026-12-03"],
    ["03-Dec-266", null, null],
    ["December 3, 2026", null, "2026-12-03"],
    ["3 de diciembre de 2026", null, "2026-12-03"],
    // In U.S. form, the month first, whatever the page's language.
    ["03/04/2026", false, "2026-03-04"],
    ["04/04/2026", true, "2026-04-04"],
    // One that can't be U.S. is read by what fits; beside any such, one that reads two ways asks.
    ["25/04/2026", false, "2026-04-25"],
    ["25/04/2026", true, "2026-04-25"],
    ["04/25/2026", true, "2026-04-25"],
    ["03/04/2026", true, null],
    ["13/13/2026", false, null],
    ["02/30/2026", false, null],
    ["Sodium 131", false, null],
  ] as const)("reads %s (a date that can't be U.S. was scanned: %s) as %s", (text, foreign, day) => {
    expect(labDay(text, foreign ?? false)).toBe(day);
  });
});

describe("readLabReport", () => {
  it.each(LAB_PAGES.map((one) => [one.id, one] as const))("reads page %s", (_, one) => {
    expect(asRead(one.lines)).toEqual(asRight(one));
  });

  it("reads a date month first, and asks where a date that can't be U.S. or a Spanish word for a date shows another order may be meant", () => {
    const day = (...over: string[]) =>
      readAsIs({
        lines: typed(...over, "Test\tResult\tUnits", "Glucose\t101\tmg/dL"),
        barcodes: [],
      }).map(({ reading }) => [reading.values.day, reading.unsure.join()]);
    expect(day("Collected: 03/04/2026")).toEqual([["2026-03-04", ""]]);
    expect(day("Collected: 25/04/2026")).toEqual([["2026-04-25", ""]]);
    // A birth date no U.S. date can be shows the page writes the day first: 03/04 may be April 3.
    for (const born of ["14/03/1948", "14-03-48", "14.03.1948"])
      expect(day(`DOB: ${born}`, "Collected: 03/04/2026"), born).toEqual([[undefined, "day"]]);
    // A decimal with three parts is no date, and a date month first proves nothing against U.S. form.
    expect(day("Version 14.03.2", "Printed: 03/14/2026", "Collected: 03/04/2026")).toEqual([
      ["2026-03-04", ""],
    ]);
    // Under a Spanish word for a date, the report's or anyone's, a date that reads two ways asks.
    for (const over of [
      ["Fecha de toma: 03/04/2026"],
      ["Fecha de nacimiento: 12/05/1950", "Collected: 03/04/2026"],
      ["Fecha de toma", "03/04/2026"],
      ["Recolectado el 03/04/2026"],
    ])
      expect(day(...over), over.join()).toEqual([[undefined, "day"]]);
    // One that reads one way is read: a number over 12, the year first, a month's name.
    expect(day("Fecha de toma: 25/04/2026")).toEqual([["2026-04-25", ""]]);
    expect(day("Fecha de toma: 04/25/2026")).toEqual([["2026-04-25", ""]]);
    expect(day("Fecha de toma: 3 de abril de 2026")).toEqual([["2026-04-03", ""]]);
    expect(rowsOf(page("L08SpanishPdf").lines)[0]?.reading.values.day).toBeUndefined();
  });

  it("gives no day when a date's order can't be told or nothing names it", () => {
    expect(rowsOf(page("L12UnsureDatePasted").lines).map(({ reading }) => reading.values.day)).toEqual([
      undefined,
      undefined,
    ]);
    const bare = rowsOf(typed("Date: 04/05/2026", "Sodium\t131")).concat(
      rowsOf(typed("Fecha: 04/05/2026", "Test\tResult", "Sodium\t131")),
    );
    // A bare "Date" names no day either: whose date it is, nothing says.
    expect(bare.map(({ reading }) => reading.values.day)).toEqual([undefined]);
  });

  it("reads nothing of the patient, the lab, the doctor or the page's foot", () => {
    const read = JSON.stringify(LAB_PAGES.flatMap((one) => rowsOf(one.lines).map(({ reading }) => reading)));
    expect(read).not.toMatch(/samplewood|1948|placeholder|exampleson|00123456|555-|page \d|made up/i);
  });

  it("gives each row the printed line it came from", () => {
    expect(rowsOf(page("L01TablePdf").lines)[0]?.source).toBe("Sodium 131 L mmol/L 135 - 145");
  });

  it("never drops a row for doubt: a garbled one comes unsure, with its line", () => {
    const rows = rowsOf(
      typed(
        "Test\tResult\tFlag\tUnits\tReference Range",
        "Sodium\t131\tL\tmmol/L\t135 - 145",
        "\t4.1\t\tmmol/L\t3.5 - 5.1",
        "Glucose\t126 see note 4 below\t??\tmg/dL\t70 - 99",
      ),
    );
    expect(rows.map(({ doubt, source }) => [doubt ?? null, source])).toEqual([
      [null, "Sodium 131 L mmol/L 135 - 145"],
      ["unsure", "4.1 mmol/L 3.5 - 5.1"],
      ["unsure", "Glucose 126 see note 4 below ?? mg/dL 70 - 99"],
    ]);
    expect(rows[2]?.reading.values).toMatchObject({ name: "Glucose", result: "126" });
  });

  it("says a cell that stands under two headings is unsure", () => {
    const rows = rowsOf([
      at(0, 0, "Test"),
      at(200, 0, "Result"),
      at(300, 0, "Units"),
      at(0, 1, "Sodium"),
      at(250, 1, "131 mmol/L"),
    ]);
    expect(rows).toMatchObject([{ doubt: "unsure", reading: { values: { name: "Sodium", result: "131" } } }]);
  });

  it("keeps a bound as printed, and a range as numbers only when it is two numbers", () => {
    const [low, words] = rowsOf(typed("Test\tResult\tRange", "CRP\t<5\t<200", "Sodium\t131\t135 - 145"));
    expect(low?.reading.values).toEqual({ name: "CRP", result: "<5", rangeText: "<200" });
    expect(words?.reading.values).toEqual({ name: "Sodium", result: "131", low: "135", high: "145" });
  });

  it("leaves a name or a unit too long for a value whole, and the row unsure", () => {
    const unit = "milligrams per decilitre of whole blood";
    const [row] = rowsOf(typed("Test\tResult\tUnits", `Sodium\t131\t${unit} once more`));
    expect(row).toMatchObject({ doubt: "unsure", reading: { values: { unit: `${unit} once more` } } });
  });
});

describe("a portal's stacked page", () => {
  const values = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.reading.values);

  it("reads a test's block: its name, the value and the range under their own words, a word for the flag", () => {
    const rows = rowsOf(
      typed(
        "Potassium",
        "Your value",
        "5.6 mmol/L",
        "Standard range",
        "3.5 - 5.1 mmol/L",
        "High",
        "Sodium",
        "Your value",
        "138 mmol/L",
        "Standard range",
        "135 - 145 mmol/L",
      ),
    );
    expect(rows.map((row) => row.reading.values)).toEqual([
      { name: "Potassium", result: "5.6", unit: "mmol/L", low: "3.5", high: "5.1", flag: "high" },
      { name: "Sodium", result: "138", unit: "mmol/L", low: "135", high: "145" },
    ]);
    expect(rows.every((row) => !row.doubt)).toBe(true);
    // The printed lines the row came from, for the review to show.
    expect(rows[0]!.source).toBe("Potassium\nYour value\n5.6 mmol/L\nStandard range\n3.5 - 5.1 mmol/L\nHigh");
  });

  it("takes a bar's leftover numbers for nothing, and a range in words as its words", () => {
    expect(
      values(
        "HDL cholesterol",
        "48 mg/dL",
        "Normal range: 40 - 60 mg/dL",
        "In range",
        "40",
        "60",
        "Total cholesterol",
        "212 mg/dL",
        "Normal range: <200 mg/dL",
        "Out of range",
      ),
    ).toEqual([
      { name: "HDL cholesterol", result: "48", unit: "mg/dL", low: "40", high: "60" },
      { name: "Total cholesterol", result: "212", unit: "mg/dL", rangeText: "<200", flag: "abnormal" },
    ]);
  });

  it("reads the unit on its own line under the value, and a name that ends in a number", () => {
    expect(
      values(
        "Free T4",
        "1.1",
        "ng/dL",
        "Normal range: 0.8 - 1.8 ng/dL",
        "TSH",
        "6.8",
        "mIU/L",
        "Normal range: 0.4 - 4.5",
      ),
    ).toEqual([
      { name: "Free T4", result: "1.1", unit: "ng/dL", low: "0.8", high: "1.8" },
      { name: "TSH", result: "6.8", unit: "mIU/L", low: "0.4", high: "4.5" },
    ]);
  });

  it("reads one block alone when its words name the value or the range, and nothing from bare words over numbers", () => {
    expect(values("Hemoglobin A1c", "Your value", "6.9 %", "Standard range", "4.0 - 5.6 %")).toEqual([
      { name: "Hemoglobin A1c", result: "6.9", unit: "%", low: "4.0", high: "5.6" },
    ]);
    expect(values("Room", "12", "Floor", "3", "Visitors", "2")).toEqual([]);
    expect(values("Sodium 138")).toEqual([]);
  });

  it("says a block with a name and a value but no range is unsure, beside ones that have theirs", () => {
    const rows = rowsOf(
      typed(
        "Sodium",
        "138 mmol/L",
        "Normal range: 135 - 145",
        "Urine color",
        "Yellow",
        "Potassium",
        "4.1 mmol/L",
        "Normal range: 3.5 - 5.1",
      ),
    );
    expect(rows.map((row) => [row.reading.values.name, row.reading.values.result, row.doubt])).toEqual([
      ["Sodium", "138", undefined],
      ["Urine color", "Yellow", "unsure"],
      ["Potassium", "4.1", undefined],
    ]);
  });
});

describe("a block by the shape of its lines", () => {
  const read = (...lines: string[]) =>
    rowsOf(typed(...lines)).map((row) => ({ ...row.reading.values, ...(row.doubt && { doubt: row.doubt }) }));

  it("takes a range alone on its line, the unit under the value, and an arrow for the flag", () => {
    expect(
      read("Potassium", "5.4", "mmol/L", "3.5 - 5.1", "↑", "eGFR", "52", "mL/min/1.73m2", "> 59", "↓"),
    ).toEqual([
      { name: "Potassium", result: "5.4", unit: "mmol/L", low: "3.5", high: "5.1", flag: "high" },
      { name: "eGFR", result: "52", unit: "mL/min/1.73m2", rangeText: "> 59", flag: "low" },
    ]);
  });

  it("takes a range after words it has never seen, and a flag after its own word", () => {
    expect(
      read(
        "Magnesium",
        "Result: 1.5 mg/dL",
        "Expected: 1.7 - 2.2 mg/dL",
        "Flag: L",
        "Zinc",
        "71 ug/dL",
        "Our usual: 60 - 120 ug/dL",
      ),
    ).toEqual([
      { name: "Magnesium", result: "1.5", unit: "mg/dL", low: "1.7", high: "2.2", flag: "low" },
      { name: "Zinc", result: "71", unit: "ug/dL", low: "60", high: "120" },
    ]);
  });

  it("never names a row after a label, a date line or a test that isn't back", () => {
    const rows = read(
      "Fecha de toma: 12/02/2026",
      "Potasio",
      "3,3 mmol/L",
      "Intervalo normal: 3,5 - 5,1 mmol/L",
      "Intervalo",
      "3,5 - 5,1",
      "Urocultivo",
      "Pendiente",
      "Lipid panel",
      "Collected Jan 14, 2026",
      "Result pending",
      "Sodio",
      "Collected Jan 14, 2026",
      "139 mmol/L",
      "135 - 145",
    );
    expect(rows.map((row) => row.name)).toEqual(["Potasio", "Sodio"]);
  });

  it("joins a name and value on one line with the range on the next", () => {
    expect(
      read("Hemoglobin: 10.8 g/dL (Low)", "Range: 12.0 - 15.5 g/dL", "MCV: 79 fL (Low)", "80 - 100 fL"),
    ).toEqual([
      { name: "Hemoglobin", result: "10.8", unit: "g/dL", low: "12.0", high: "15.5", flag: "low" },
      { name: "MCV", result: "79", unit: "fL", low: "80", high: "100", flag: "low" },
    ]);
  });

  it("keeps a grade, a titer and words as the value printed", () => {
    expect(
      read("Urine protein", "2+", "Negative", "Abnormal", "ANA", "1:160", "Expected: <1:40", "Flag: A"),
    ).toEqual([
      { name: "Urine protein", result: "2+", rangeText: "Negative", flag: "abnormal" },
      { name: "ANA", result: "1:160", rangeText: "<1:40", flag: "abnormal" },
    ]);
  });

  it("shows blocks that have only a value and a lab's unit, in doubt, and nothing from bare words over numbers", () => {
    expect(read("Sodium", "141 mmol/L", "Potassium", "4.0 mmol/L")).toEqual([
      { name: "Sodium", result: "141", unit: "mmol/L", doubt: "unsure" },
      { name: "Potassium", result: "4.0", unit: "mmol/L", doubt: "unsure" },
    ]);
    expect(read("Room", "12", "Floor", "3", "Visitors", "2")).toEqual([]);
  });
});

describe("a value never shortened, a label never a name", () => {
  const read = (...lines: string[]) =>
    rowsOf(typed(...lines)).map((row) => ({ ...row.reading.values, ...(row.doubt && { doubt: row.doubt }) }));

  it("reads a number with a letter that looks like a digit as the digits it stands for, for a look", () => {
    expect(read("Test\tResult\tUnits", "Glucose\t1O4\tmg/dL", "Potassium\t4.O\tmmol/L")).toEqual([
      { name: "Glucose", result: "104", unit: "mg/dL", doubt: "unsure" },
      { name: "Potassium", result: "4.0", unit: "mmol/L", doubt: "unsure" },
    ]);
    expect(read("Glucose 1O4 mg/dL 70-99", "Sodium 14O mmol/L 135-145")).toEqual([
      { name: "Glucose", result: "104", unit: "mg/dL", low: "70", high: "99", doubt: "unsure" },
      { name: "Sodium", result: "140", unit: "mmol/L", low: "135", high: "145", doubt: "unsure" },
    ]);
  });

  it("keeps a number that runs on into anything else whole, as printed, for a look", () => {
    expect(read("Test\tResult\tUnits", "Cells\t15-20\t/hpf", "Titer\t1:160\t")).toEqual([
      { name: "Cells", result: "15-20", unit: "/hpf", doubt: "unsure" },
      { name: "Titer", result: "1:160" },
    ]);
  });

  it("takes a unit or a flag printed against its number off it", () => {
    expect(read("Sodium 131L mmol/L 135-145", "Glucose 126mg/dL 70-99", "Hematocrit 34% 36-46")).toEqual([
      { name: "Sodium", result: "131", unit: "mmol/L", low: "135", high: "145", flag: "low" },
      { name: "Glucose", result: "126", unit: "mg/dL", low: "70", high: "99" },
      { name: "Hematocrit", result: "34", unit: "%", low: "36", high: "46" },
    ]);
  });

  it("takes a field's label for what it names: the test, its newest value, never an earlier one", () => {
    expect(
      read(
        "Component: Sodium",
        "Latest: 133 mmol/L",
        "Previous: 138 mmol/L",
        "Normal: 135 - 145 mmol/L",
        "Potassium",
        "Latest",
        "4.1 mmol/L",
        "Previous",
        "4.4 mmol/L",
        "3.5 - 5.1 mmol/L",
      ),
    ).toEqual([
      { name: "Sodium", result: "133", unit: "mmol/L", low: "135", high: "145" },
      { name: "Potassium", result: "4.1", unit: "mmol/L", low: "3.5", high: "5.1" },
    ]);
  });

  it("takes a label the page repeats for a label, whatever its words", () => {
    const rows = read(
      "Sodium",
      "Measured: 133 mmol/L",
      "Usual: 135 - 145 mmol/L",
      "Potassium",
      "Measured: 4.1 mmol/L",
      "Usual: 3.5 - 5.1 mmol/L",
    );
    expect(rows.map((row) => [row.name, row.result, row.low])).toEqual([
      ["Sodium", "133", "135"],
      ["Potassium", "4.1", "3.5"],
    ]);
  });

  it("names no row after a date's words, an address, a phone line or a sentence", () => {
    const rows = read(
      "Dec 21",
      "15 dic 2026",
      "12 Sample Lane, Faketown",
      "Call 555-0100 if you have questions",
      "Your result is 2 days old",
      "Sodium 140 mmol/L 135-145",
      "Potassium 4.1 mmol/L 3.5-5.1",
    );
    expect(rows.map((row) => row.name)).toEqual(["Sodium", "Potassium"]);
  });

  it("reads a range that stands over its value, and keeps a value in words it doesn't know, for a look", () => {
    expect(
      read("Ferritin", "15 - 150 ng/mL", "9 ng/mL", "Low", "Urine colour", "Pale straw", "Normal: Yellow"),
    ).toEqual([
      { name: "Ferritin", result: "9", unit: "ng/mL", low: "15", high: "150", flag: "low" },
      { name: "Urine colour", result: "Pale straw", rangeText: "Yellow", doubt: "unsure" },
    ]);
  });
});

describe("pages that look like a report and are none", () => {
  const names = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.reading.values.name);

  it("reads nothing from a card of vitals with no ranges, nor a fitness summary, nor a room card", () => {
    expect(
      names(
        "Vitals",
        "Blood pressure",
        "128/82 mmHg",
        "Heart rate",
        "72 bpm",
        "Temperature",
        "98.6 °F",
        "Weight",
        "164 lb",
        "BMI",
        "26.4",
      ),
    ).toEqual([]);
    expect(
      names(
        "This week",
        "Steps",
        "8,412",
        "Goal: 10,000",
        "Resting heart rate",
        "58 bpm",
        "Sleep",
        "6 h 40 min",
        "Distance 5.2 km",
        "Calories 2,140 kcal",
      ),
    ).toEqual([]);
    expect(names("Room", "12", "Floor", "3", "Visiting hours", "9 - 5", "Nurse station 555-0100")).toEqual(
      [],
    );
  });

  it("reads no body measure off a scale's export, a pressure log or a visit summary, whatever its unit or range", () => {
    expect(
      names(
        "Body composition",
        "Weight 164.2 lb",
        "BMI 26.4 (18.5 - 24.9) H",
        "Body fat 31.2 % (21 - 33)",
        "Muscle mass 41.0 % (24 - 30) H",
        "Body water 49.8 % (45 - 60)",
      ),
    ).toEqual([]);
    expect(
      names(
        "Blood pressure log",
        "Systolic 128 mmHg (90 - 120) H",
        "Diastolic 82 mmHg (60 - 80) H",
        "Pulse 72",
      ),
    ).toEqual([]);
    expect(
      names(
        "Visit summary",
        "SpO2",
        "97 %",
        "Normal: 95 - 100 %",
        "Respiratory rate",
        "16",
        "Normal: 12 - 20",
        "Sodium",
        "140 mmol/L",
        "Normal: 135 - 145 mmol/L",
      ),
    ).toEqual(["Sodium"]);
    // In a table too, and in Spanish.
    expect(names("Test\tResult\tUnits", "BMI\t26.4\tkg/m2", "Glucose\t101\tmg/dL", "Peso\t74\tkg")).toEqual([
      "Glucose",
    ]);
  });

  it("loses no lab test to a word it shares with a body's measure, in English or Spanish", () => {
    const tests = [
      "Bone-specific alkaline phosphatase",
      "Smooth muscle antibody",
      "Iron saturation",
      "Transferrin saturation",
      "Oxygen saturation",
      "O2 saturation, arterial",
      "Body fluid cell count",
      "Creatine kinase MM",
      "Fosfatasa alcalina ósea",
      "Anticuerpos anti músculo liso",
      "Saturación de transferrina",
      "Saturación de oxígeno",
      "Recuento celular en líquido corporal",
      "Creatina quinasa MM",
      "Peso molecular de la proteína",
      "Temperature-corrected pH",
    ];
    expect(
      names("Test\tResult\tUnits\tReference Range", ...tests.map((test) => `${test}\t12\tU/L\t5 - 40`)),
    ).toEqual(tests);
    expect(names(...tests.map((test) => `${test} 12 U/L 5-40`))).toEqual(tests);
    expect(names(...tests.flatMap((test) => [test, "12 U/L", "5 - 40 U/L"]))).toEqual(tests);
  });

  it("keeps a blood gas's pressures, whose unit is a pressure's, stacked or on a line", () => {
    expect(
      names(
        "pH",
        "7.38",
        "Normal: 7.35 - 7.45",
        "pCO2",
        "41 mmHg",
        "Normal: 35 - 45 mmHg",
        "pO2, arterial",
        "88",
        "mmHg",
        "80 - 100",
      ),
    ).toEqual(["pH", "pCO2", "pO2, arterial"]);
    expect(names("PaCO2 41 mmHg 35-45", "PaO2 88 mmHg 80-100", "Bicarbonate 24 mmol/L 22-26")).toEqual([
      "PaCO2",
      "PaO2",
      "Bicarbonate",
    ]);
    // Any other name over a pressure is a body's still.
    expect(
      names(
        "Morning reading",
        "128 mmHg",
        "Normal: 90 - 120 mmHg",
        "Sodium 140 mmol/L 135-145",
        "Potassium 4.1 mmol/L 3.5-5.1",
      ),
    ).toEqual(["Sodium", "Potassium"]);
  });

  it("reads no watch's measure as a lab value, however it names it", () => {
    expect(
      names(
        "Weekly summary",
        "HRV 42 ms (20 - 60)",
        "VO2 max 38 (35 - 45)",
        "Avg SpO2 96 % (95 - 100)",
        "Blood oxygen (SpO2)",
        "97 %",
        "Normal: 95 - 100 %",
        "Resting heart rate 58 (50 - 90)",
      ),
    ).toEqual([]);
  });

  it("drops a body's measure even beside lab values", () => {
    expect(
      names(
        "Heart rate",
        "72 bpm",
        "60 - 100 bpm",
        "Sodium",
        "140 mmol/L",
        "135 - 145 mmol/L",
        "Weight 164 lb",
      ),
    ).toEqual(["Sodium"]);
  });
});

describe("a photo of a report", () => {
  /** The lines in the order a phone that goes by height alone gives them: no reading order at all. */
  const byHeight = (lines: readonly ScanLine[]) =>
    [...lines].sort((a, b) => (b.box?.height ?? 0) - (a.box?.height ?? 0) || (a.text < b.text ? -1 : 1));
  const placed = LAB_PAGES.filter(
    (one) => one.lines.every((line) => line.box) && !one.lines.some((line) => line.page),
  );

  it.each(placed.map((one) => [one.id, one] as const))(
    "reads page %s the same held at an angle, its rows fanning out",
    (_, one) => {
      expect(asRead(photographed(one.lines, 0.1, 0.0002))).toEqual(asRight(one));
      expect(asRead(photographed(one.lines, -0.07, 0.0003))).toEqual(asRight(one));
    },
  );

  it.each(placed.map((one) => [one.id, one] as const))(
    "reads page %s the same whatever order its lines come in",
    (_, one) => {
      expect(asRead(byHeight(one.lines))).toEqual(asRight(one));
      expect(asRead(byHeight(photographed(one.lines, 0.1, 0.0002)))).toEqual(asRight(one));
    },
  );
});

describe("a table with a date a column", () => {
  const read = (...lines: string[]) =>
    rowsOf(typed(...lines)).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.day,
      row.doubt ?? null,
    ]);

  it("gives a row for each test and date that has a value, each with its column's day", () => {
    expect(
      read(
        "Test\t12/01/2026\t09/02/2026\t06/03/2026\tUnits",
        "Glucose\t142\t151\t\tmg/dL",
        "Creatinine\t1.1\t-\t1.0\tmg/dL",
      ),
    ).toEqual([
      ["Glucose", "142", "2026-12-01", null],
      ["Glucose", "151", "2026-09-02", null],
      ["Creatinine", "1.1", "2026-12-01", null],
      ["Creatinine", "1.0", "2026-06-03", null],
    ]);
  });

  it("reads a column's date with a named month and a year of two digits", () => {
    expect(read("Test\t03-Dec-26\t01-Sep-26\tUnits", "Glucose\t142\t151\tmg/dL")).toEqual([
      ["Glucose", "142", "2026-12-03", null],
      ["Glucose", "151", "2026-09-01", null],
    ]);
  });

  it("reads a table of dates whose first heading nobody knows, each row for a look", () => {
    expect(
      read("Item\t2026-12-01\t2026-09-02\tUnits", "Glucose\t142\t151\tmg/dL", "Sodium\t\t139\tmmol/L"),
    ).toEqual([
      ["Glucose", "142", "2026-12-01", "unsure"],
      ["Glucose", "151", "2026-09-02", "unsure"],
      ["Sodium", "139", "2026-09-02", "unsure"],
    ]);
    // A heading known for the names leaves them sure, each number with its unit; one date is no such table.
    expect(
      read("Measure\t2026-12-01\t2026-09-02", "Glucose\t142 mg/dL\t151 mg/dL", "Sodium\t140 mmol/L\t139"),
    ).toEqual([
      ["Glucose", "142", "2026-12-01", null],
      ["Glucose", "151", "2026-09-02", null],
      // A number with no unit read is never sure, and one line's values stand or fall together.
      ["Sodium", "140", "2026-12-01", "unsure"],
      ["Sodium", "139", "2026-09-02", "unsure"],
    ]);
    // With no unit, range or flag on any row, a date a column is anybody's log: nothing.
    expect(read("Measure\t2026-12-01\t2026-09-02", "Glucose\t142\t151")).toEqual([]);
    expect(
      read("Medicine\t2026-12-01\t2026-09-02", "Examplol\t10 mg\t20 mg", "Sampletine\t1 tablet\t"),
    ).toEqual([]);
    expect(read("Item\t2026-12-01\tUnits", "Glucose\t142\tmg/dL")).toEqual([]);
  });

  it("reads a column's date month first, and gives no day, in doubt by it alone, beside a column that can't be U.S. or under a Spanish header", () => {
    expect(read("Test\t03/04/2026\t01/15/2026\tUnits", "Glucose\t101\t96\tmg/dL")).toEqual([
      ["Glucose", "101", "2026-03-04", null],
      ["Glucose", "96", "2026-01-15", null],
    ]);
    for (const [test, name, units, second] of [
      ["Test", "Glucose", "Units", "15/01/2026"],
      ["Prueba", "Glucosa", "Unidades", "01/15/2026"],
    ])
      expect(read(`${test}\t03/04/2026\t${second}\t${units}`, `${name}\t101\t96\tmg/dL`)).toEqual([
        [name, "101", undefined, null],
        [name, "96", "2026-01-15", null],
      ]);
    expect(read("Test\t31/12/2026\t13/13/2026\tUnits", "Glucose\t101\t96\tmg/dL")).toEqual([
      ["Glucose", "101", "2026-12-31", null],
      ["Glucose", "96", undefined, null],
    ]);
  });

  it("takes a mark in the cell for that date's flag, and a flag's column for no date's", () => {
    const rows = rowsOf(
      typed("Test\t12/01/2026\t09/02/2026\tFlag\tUnits", "Potassium\t5.3 H\t4.6\tH\tmmol/L"),
    );
    expect(rows.map((row) => row.reading.values.flag)).toEqual(["high", undefined]);
  });

  it("takes a unit in brackets after a test's name for the row's unit, and a medicine's or a body's for no lab value", () => {
    const rows = rowsOf(
      typed(
        "Test\t2026-12-01\t2026-09-02",
        "Iron (ug/dL)\t85\t92",
        "Insulin (units)\t12\t10",
        "Weight (lb)\t164\t166",
        "Potassium (H)\t5.4\t4.4",
      ),
    ).map(({ reading: { values } }) => [values.name, values.result, values.unit, values.day].join(" | "));
    expect(rows).toEqual([
      "Iron | 85 | ug/dL | 2026-12-01",
      "Iron | 92 | ug/dL | 2026-09-02",
      "Potassium (H) | 5.4 |  | 2026-12-01",
      "Potassium (H) | 4.4 |  | 2026-09-02",
    ]);
  });

  it("takes a column headed Target or Goal for the range", () => {
    const rows = rowsOf(
      typed(
        "Test\tResult\tUnits\tTarget",
        "LDL cholesterol\t112\tmg/dL\t<100",
        "Sodium\t140\tmmol/L\t135 - 145",
      ),
    );
    expect(
      rows.map(({ reading: { values }, doubt }) => [
        values.rangeText ?? `${values.low}-${values.high}`,
        doubt ?? null,
      ]),
    ).toEqual([
      ["<100", null],
      ["135-145", null],
    ]);
  });

  it("never takes the earlier result's column for this report's value", () => {
    expect(
      read(
        "Collected: 10/19/2026",
        "Test\tResult\tPrevious Result\tUnits",
        "Sodium\t133\t139\tmmol/L",
        "Magnesium\t\t1.9\tmg/dL",
      ),
    ).toEqual([["Sodium", "133", "2026-10-19", null]]);
  });
});

describe("lines with no header row", () => {
  const values = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.reading.values);

  it("reads a line by its shape: the name, the value, a flag's letter, the unit and the range in any order", () => {
    expect(
      values(
        "Sodium 140 mmol/L 135-145",
        "Potassium 5.6 H mmol/L (3.5-5.1)",
        "Hemoglobin A1c 6.9 % (<5.7) H",
        "Hepatitis B surface antigen Negative Negative",
      ),
    ).toEqual([
      { name: "Sodium", result: "140", unit: "mmol/L", low: "135", high: "145" },
      { name: "Potassium", result: "5.6", unit: "mmol/L", low: "3.5", high: "5.1", flag: "high" },
      { name: "Hemoglobin A1c", result: "6.9", unit: "%", rangeText: "<5.7", flag: "high" },
      { name: "Hepatitis B surface antigen", result: "Negative", rangeText: "Negative" },
    ]);
  });

  it("keeps a number that is part of the name in the name", () => {
    expect(values("Vitamin D 25-OH 31 ng/mL (30-100)", "Vitamin B12 412 pg/mL 200-900")).toEqual([
      { name: "Vitamin D 25-OH", result: "31", unit: "ng/mL", low: "30", high: "100" },
      { name: "Vitamin B12", result: "412", unit: "pg/mL", low: "200", high: "900" },
    ]);
  });

  it("takes no heading's date for the day of the rows under it: only a date named as the sample's proves one", () => {
    const days = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.reading.values.day);
    const two = ["Sodium 140 mmol/L 135-145", "Potassium 4.1 mmol/L 3.5-5.1"];
    expect(days("Results from 06/17/2026", ...two)).toEqual([undefined, undefined]);
    expect(days("Lipids 06/17/2026", two[0]!, "Thyroid June 20, 2026", two[1]!)).toEqual([
      undefined,
      undefined,
    ]);
    // A date the page names as the sample's is the day.
    expect(days("Visit 06/17/2026", "Collected: 06/15/2026", ...two)).toEqual(["2026-06-15", "2026-06-15"]);
    // Never the birth date, when it was printed, or a date alone on its line.
    expect(days("Avery Samplewood, born 03/14/1948", "Printed 07/02/2026", "07/03/2026", ...two)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("parts a name from its value at a run of dots, and takes no heading with a duration for a test", () => {
    expect(
      values(
        "Lipids, fasting 12 h",
        "Total cholesterol ........ 188 mg/dL (<200)",
        "HDL cholesterol . . . . 39 mg/dL (40-60) L",
      ),
    ).toEqual([
      { name: "Total cholesterol", result: "188", unit: "mg/dL", rangeText: "<200" },
      { name: "HDL cholesterol", result: "39", unit: "mg/dL", low: "40", high: "60", flag: "low" },
    ]);
  });

  it("reads nothing when fewer than two lines show a range or a flag", () => {
    expect(values("Sodium 140 mmol/L 135-145", "Room 12")).toEqual([]);
    expect(values("Room 12", "Floor 3", "Bed 2")).toEqual([]);
  });

  it("takes no medicine, address or phone line for a value, beside lines that are", () => {
    const rows = values(
      "Sodium 140 mmol/L 135-145",
      "Potassium 4.1 mmol/L 3.5-5.1",
      "Metformin 500 mg twice a day",
      "12 Sample Lane, Faketown",
      "Questions? Call 555-0100 between 8 and 5.",
      "Page 1 of 2",
    );
    expect(rows.map((row) => row.name)).toEqual(["Sodium", "Potassium"]);
  });

  it("says a line with a value and a unit but no range is unsure, beside lines that have theirs", () => {
    const rows = rowsOf(
      typed("Sodium 140 mmol/L 135-145", "Osmolality 291 mOsm/kg", "Potassium 4.1 mmol/L 3.5-5.1"),
    );
    expect(rows.map((row) => [row.reading.values.name, row.reading.values.result, row.doubt])).toEqual([
      ["Sodium", "140", undefined],
      ["Osmolality", "291", "unsure"],
      ["Potassium", "4.1", undefined],
    ]);
  });
});

describe("what a page is", () => {
  const names = drugNames(PAGE_DRUGS);
  const list = medicationListTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
    genericOf: (name) => genericOfDrug(name, names),
    nearName: (text) => nearDrug(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  const contacts = contactsTarget();

  // `Results` is the older fixtures' one lab report: a page no list reader takes, and this one does.
  it.each([...MEDICATION_PAGES, ...CONTACT_PAGES, ...OTHER_PAGES].map((one) => [one.id, one] as const))(
    "page %s is a lab report only when it is one",
    (id, one) => {
      expect(weighLabs(rowsOf(one.lines))).toBe(id === "Results" ? 2 : 0);
    },
  );

  // The medication lists and labels the other readers are scored on: lines of names and numbers that are no
  // lab values, so none may come out as one. One discharge page does print two values among its parts, each
  // with a lab's unit: those two are read, in doubt, and its "Type 2 diabetes" is not.
  it.each([...CORPUS, ...FRESH].map((one) => [one.id, one] as const))(
    "page %s of the medication readers' sets gives no lab value it doesn't print",
    (id, one) => {
      const rows = rowsOf(one.lines).map((row) => [row.reading.values.name, row.doubt]);
      expect(rows).toEqual(
        id === "DischargeOtherParts"
          ? [
              ["Potassium", "unsure"],
              ["Glucose", "unsure"],
            ]
          : [],
      );
    },
  );

  // A report's letterhead names its lab and its doctor, which are contacts to the contacts reader: fewer than
  // the page's values, so the page is a lab report first.
  it.each(LAB_PAGES.map((one) => [one.id, one] as const))(
    "lab page %s is a lab report before all else",
    (_, one) => {
      const text = { lines: level(one.lines), barcodes: [] };
      expect(weighList(list.readRows(text))).toBe(0);
      expect(weighLabs(rowsOf(one.lines))).toBeGreaterThan(weighContacts(contacts.readRows(text)));
    },
  );
});

describe("a date column headed with a result's word too (B-3537)", () => {
  const right = (...days: string[]) =>
    days.map((day, i) => ["Sodium", ["139", "141"][i], "mmol/L", "135", "145", day, null]);
  const read = (...lines: string[]) =>
    asRead(typed(...lines)).map(({ values: v, doubt }) => [
      v.name,
      v.result,
      v.unit,
      v.low,
      v.high,
      v.day,
      doubt,
    ]);

  it.each([
    ["Test\tResult 12/01/2026\tResult 09/02/2026\tUnits\tRange", "139\t141\tmmol/L\t135-145", 2],
    ["Test\tUnits\tRange\tResult 12/01/2026\tResult 09/02/2026", "mmol/L\t135-145\t139\t141", 2],
    ["Test\t12/01/2026 Result\tUnits\tRange", "139\tmmol/L\t135-145", 1],
    ["Test\tResult 12/01/2026\tUnits\tRange", "139\tmmol/L\t135-145", 1],
  ])("reads %s", (head, cells, count) => {
    const days = ["2026-12-01", "2026-09-02"].slice(0, count);
    expect(read(head, `Sodium\t${cells}`)).toEqual(right(...days));
    // With a second row as with one.
    expect(read(head, `Sodium\t${cells}`, `Chloride\t${cells}`).slice(0, count)).toEqual(right(...days));
  });

  it("under a Spanish heading it asks which day it is", () => {
    const [row] = readAsIs({
      lines: typed("Prueba\tResultado 12/01/2026\tUnidades\tRango", "Sodio\t139\tmmol/L\t135-145"),
      barcodes: [],
    });
    expect([row?.reading.values.result, row?.reading.values.dayAsked]).toEqual(["139", "12/01/2026\n0"]);
  });
});

describe("a table with its dates down the side", () => {
  const read = (...lines: string[]) =>
    rowsOf(typed(...lines)).map((row) =>
      [
        row.reading.values.name,
        row.reading.values.result,
        row.reading.values.unit,
        row.reading.values.day,
        row.doubt ?? null,
      ].join(" | "),
    );

  it("gives a value for each test's column and date, with the unit its heading has", () => {
    expect(
      read(
        "Date\tSodium (mmol/L)\tPotassium (mmol/L)\tHemoglobin A1c (%)",
        "2026-12-01\t140\t4.1\t6.8 H",
        "2026-09-02\t138\t-\t7.1",
        "Printed from the portal",
      ),
    ).toEqual([
      "Sodium | 140 | mmol/L | 2026-12-01 | ",
      "Potassium | 4.1 | mmol/L | 2026-12-01 | ",
      "Hemoglobin A1c | 6.8 | % | 2026-12-01 | ",
      "Sodium | 138 | mmol/L | 2026-09-02 | ",
      "Hemoglobin A1c | 7.1 | % | 2026-09-02 | ",
    ]);
  });

  it("takes a row of units and a row of ranges under the header, and leaves a row for a look when its date under a Spanish word reads two ways", () => {
    const rows = readAsIs({
      lines: typed(
        "Fecha\tGlucosa\tCreatinina",
        "\tmg/dL\tmg/dL",
        "Rango\t70 - 99\t0.6 - 1.2",
        "03/04/2026\t101\t1.0",
        "2026-02-05\t96\t0.9",
      ),
      barcodes: [],
    }).map(({ reading, doubt }) => [...Object.values(reading.values), doubt ?? null].join(" | "));
    expect(rows).toEqual([
      "Glucosa | 101 | mg/dL | 70 | 99 | 03/04/2026\n0 | unsure",
      "Creatinina | 1.0 | mg/dL | 0.6 | 1.2 | 03/04/2026\n0 | unsure",
      "Glucosa | 96 | mg/dL | 70 | 99 | 2026-02-05 | ",
      "Creatinina | 0.9 | mg/dL | 0.6 | 1.2 | 2026-02-05 | ",
    ]);
  });

  it("reads nothing where no unit or range shows a lab's table, and leaves a row for a look when its date's order can't be told", () => {
    expect(read("Date\tSodium\tPotassium", "2026-12-01\t140\t4.1")).toEqual([]);
    expect(read("Date\tSodium (mmol/L)\tPotassium (mmol/L)", "13/13/2026\t140\t4.1")).toEqual([
      "Sodium | 140 | mmol/L |  | ",
      "Potassium | 4.1 | mmol/L |  | ",
    ]);
    const [sodium] = readAsIs({
      lines: typed("Date\tSodium (mmol/L)\tPotassium (mmol/L)", "13/13/2026\t140\t4.1"),
      barcodes: [],
    });
    expect([sodium?.doubt, sodium?.reading.unsure]).toEqual(["unsure", ["day"]]);
  });

  it("reads nothing off a diary by the time of day, a pressure log or a medicine's log", () => {
    expect(
      read(
        "Date\tBefore breakfast\tAfter lunch\tBedtime",
        "2026-12-01\t104\t151\t132",
        "2026-12-02\t98\t160\t128",
      ),
    ).toEqual([]);
    expect(read("Date\tTime\tSystolic\tDiastolic\tPulse", "2026-12-01\t08:10\t128\t82\t72")).toEqual([]);
    expect(read("Date\tExamplol\tSampletine", "2026-12-01\t10 mg\t20 mg")).toEqual([]);
  });

  it("reads nothing off a diary with a body's measure or a medicine's amount in a column, beside a lab's or not", () => {
    expect(
      read(
        "Date\tGlucose (mg/dL)\tInsulin (units)\tWeight (lb)",
        "2026-12-01\t104\t12\t164",
        "2026-12-02\t98\t10\t165",
      ),
    ).toEqual([]);
    expect(read("Date\tWeight\tGlucose (mg/dL)\tKetones (mmol/L)", "2026-12-01\t164\t104\t0.4")).toEqual([]);
    expect(read("Date\tpCO2 (mmHg)\tpO2 (mmHg)", "2026-12-01\t41\t88")).toEqual([
      "pCO2 | 41 | mmHg | 2026-12-01 | ",
      "pO2 | 88 | mmHg | 2026-12-01 | ",
    ]);
  });

  it("reads a date with spaces around its month, a date's heading nobody knows, and a gas's pressure in a row of units", () => {
    expect(
      read("Draw day\tSodium (mmol/L)\tPotassium (mmol/L)", "3 Dec 26\t140\t4.1", "03/04/2026\t138\t4.4"),
    ).toEqual([
      // Under a heading nobody knows a date is nobody's proved day: its rows are for a look.
      "Sodium | 140 | mmol/L |  | unsure",
      "Potassium | 4.1 | mmol/L |  | unsure",
      "Sodium | 138 | mmol/L |  | unsure",
      "Potassium | 4.4 | mmol/L |  | unsure",
    ]);
    expect(read("Draw day\tSodium\tPotassium", "3 Dec 26\t140\t4.1")).toEqual([]);
    expect(read("Draw day\tSodium\tPotassium", "\tmmol/L\tmmol/L", "3 Dec 26\t140\t4.1")).toEqual([
      "Sodium | 140 | mmol/L |  | unsure",
      "Potassium | 4.1 | mmol/L |  | unsure",
    ]);
    expect(read("Collected\tSodium mmol/L\tHemoglobin A1c %", "03-Dec-26\t140\t6.8")).toEqual([
      "Sodium | 140 | mmol/L | 2026-12-03 | ",
      "Hemoglobin A1c | 6.8 | % | 2026-12-03 | ",
    ]);
    // A test with no unit by its nature shows a lab's table where no unit can. Its notes are read into nothing,
    // so its rows are for a look.
    expect(read("Date\tINR\tProtime\tNotes", "2026-12-01\t2.4\t26.1\tsteady")).toEqual([
      "INR | 2.4 |  | 2026-12-01 | unsure",
      "Protime | 26.1 |  | 2026-12-01 | unsure",
    ]);
    expect(
      read("Date\tpH\tpCO2\tpO2\tHCO3", "\t\tmmHg\tmmHg\tmmol/L", "2026-12-01\t7.38\t41\t88\t24"),
    ).toEqual([
      "pH | 7.38 |  | 2026-12-01 | ",
      "pCO2 | 41 | mmHg | 2026-12-01 | ",
      "pO2 | 88 | mmHg | 2026-12-01 | ",
      "HCO3 | 24 | mmol/L | 2026-12-01 | ",
    ]);
  });

  it("skips a column that is no test, for a look when it holds words nothing took, and ends at the first row with no date", () => {
    expect(
      read(
        "Collected\tTime\tTSH (mIU/L)\tFree T4 (ng/dL)\tNotes",
        "03-Dec-26\t07:55\t3.2\t1.2\tfasting",
        "Sodium 140 mmol/L 135-145",
        "Potassium 4.1 mmol/L 3.5-5.1",
      ),
    ).toEqual([
      "TSH | 3.2 | mIU/L | 2026-12-03 | unsure",
      "Free T4 | 1.2 | ng/dL | 2026-12-03 | unsure",
      "Sodium | 140 | mmol/L |  | ",
      "Potassium | 4.1 | mmol/L |  | ",
    ]);
  });
});

describe("a test's history under its name", () => {
  const read = (...lines: string[]) =>
    rowsOf(typed(...lines)).map(({ reading: { values }, doubt }) =>
      [
        values.name,
        values.result,
        values.unit,
        values.low ? `${values.low}-${values.high}` : values.rangeText,
        values.flag,
        values.day,
        doubt ?? null,
      ].join(" | "),
    );

  it("gives a row for each line of a date and a value, with the test's range and each line's day", () => {
    expect(
      read(
        "Hemoglobin A1c",
        "Normal range: 4.0 - 5.6 %",
        "2026-12-01  7.1 H",
        "2026-09-02  7.6 H",
        "LDL cholesterol (<100 mg/dL)",
        "Dec 1, 2026 112 mg/dL",
        "Mar 3, 2026 148 mg/dL",
      ),
    ).toEqual([
      "Hemoglobin A1c | 7.1 | % | 4.0-5.6 | high | 2026-12-01 | past",
      "Hemoglobin A1c | 7.6 | % | 4.0-5.6 | high | 2026-09-02 | past",
      "LDL cholesterol | 112 | mg/dL | <100 |  | 2026-12-01 | past",
      "LDL cholesterol | 148 | mg/dL | <100 |  | 2026-03-03 | past",
    ]);
  });

  it("reads the value before its date too, a range alone on its line, and never the range's low end as a value", () => {
    expect(
      read("Potassium", "3.5 - 5.1", "mmol/L", "Date Value", "4.4 12/01/2026", "5.3 H 09/02/2026"),
    ).toEqual([
      "Potassium | 4.4 | mmol/L | 3.5-5.1 |  | 2026-12-01 | past",
      "Potassium | 5.3 | mmol/L | 3.5-5.1 | high | 2026-09-02 | past",
    ]);
  });

  it("gives a line whose date's order can't be told no day, for a look, and a body's measure or a medicine nothing", () => {
    expect(read("Sodium", "135 - 145 mmol/L", "13/13/2026 140", "2026-09-02 139")).toEqual([
      "Sodium | 140 | mmol/L | 135-145 |  |  | past",
      "Sodium | 139 | mmol/L | 135-145 |  | 2026-09-02 | past",
    ]);
    expect(
      read(
        "Weight",
        "2026-12-01 164 lb",
        "2026-09-02 166 lb",
        "Examplol",
        "2026-12-01 10 mg",
        "2026-09-02 20 mg",
      ),
    ).toEqual([]);
  });

  it("takes a heading over the lines for nobody's name, in one row or stacked, in English or Spanish", () => {
    expect(
      read(
        "Hemoglobin A1c",
        "Normal range: 4.0 - 5.6 %",
        "Trend",
        "2026-12-01  7.1 H",
        "2026-09-02  7.6 H",
        "Ferritin",
        "30 - 400 ng/mL",
        "Past Results",
        "Date",
        "Result",
        "2026-12-01 88",
        "Glucosa",
        "70 - 99 mg/dL",
        "Resultados anteriores",
        "3 de abril de 2026 101 Alto",
      ),
    ).toEqual([
      "Hemoglobin A1c | 7.1 | % | 4.0-5.6 | high | 2026-12-01 | past",
      "Hemoglobin A1c | 7.6 | % | 4.0-5.6 | high | 2026-09-02 | past",
      "Ferritin | 88 | ng/mL | 30-400 |  | 2026-12-01 | past",
      "Glucosa | 101 | mg/dL | 70-99 | high | 2026-04-03 | past",
    ]);
    // A heading with no name over it names nothing, and under a stacked test's value it is no label of one.
    expect(read("History", "2026-12-01 7.1 %", "2026-09-02 7.6 %")).toEqual([]);
    expect(
      read(
        "Glucosa",
        "101 mg/dL",
        "Rango: 70 - 99",
        "Resultados anteriores",
        "Sodio",
        "140 mmol/L",
        "Rango: 135 - 145",
      ),
    ).toEqual(["Glucosa | 101 | mg/dL | 70-99 |  |  | ", "Sodio | 140 | mmol/L | 135-145 |  |  | "]);
  });

  it("names no test after a title over it, a range's label or a bracket, and takes a unit after a comma", () => {
    expect(
      read(
        "Results over time for Alex Sample",
        "Vitamin D",
        "(30 - 100 ng/mL)",
        "2026-12-01 41",
        "Ferritin Ref: 30 - 400 ng/mL",
        "2026-12-01 88",
        "Potassium (Normal 3.5 - 5.1 mmol/L)",
        "5.3 H on 3 Dec 26",
        "Sodium, mmol/L",
        "135 - 145",
        "140 mmol/L on 2026-12-01",
      ),
    ).toEqual([
      "Vitamin D | 41 | ng/mL | 30-100 |  | 2026-12-01 | past",
      "Ferritin | 88 | ng/mL | 30-400 |  | 2026-12-01 | past",
      "Potassium | 5.3 | mmol/L | 3.5-5.1 | high | 2026-12-03 | past",
      "Sodium | 140 | mmol/L | 135-145 |  | 2026-12-01 | past",
    ]);
  });

  it("keeps a range's less than, takes a range's own words for no name, and a bound's unit for the row's", () => {
    expect(
      read(
        "C-reactive protein",
        "Normal is less than 1.0 mg/dL",
        "History",
        "0.6 mg/dL on 2026-12-01",
        "Glucosa",
        "Valores de referencia: 70 - 99 mg/dL",
        "03/04/2026 101",
        "Albumin/creatinine ratio",
        "<30 mg/g",
        "2026-12-01 12",
      ),
    ).toEqual([
      "C-reactive protein | 0.6 | mg/dL | less than 1.0 |  | 2026-12-01 | past",
      "Glucosa | 101 | mg/dL | 70-99 |  | 2026-03-04 | past",
      "Albumin/creatinine ratio | 12 | mg/g | <30 |  | 2026-12-01 | past",
    ]);
  });

  it("reads a range in brackets on its own line, a comment among the lines, and a day with no result that ends nothing", () => {
    expect(
      read(
        "Lipase",
        "(Ref 10-60 U/L)",
        "2026-11-03  72 U/L  HIGH",
        "Comment: repeat in a month",
        "2026-08-12  41 U/L",
        "Potassium 3.5-5.1 mmol/L",
        "2026-11-01: 5.4 H",
        "2026-08-01: see note",
        "2026-05-01: 4.2",
      ),
    ).toEqual([
      "Lipase | 72 | U/L | 10-60 | high | 2026-11-03 | past",
      "Lipase | 41 | U/L | 10-60 |  | 2026-08-12 | past",
      "Potassium | 5.4 | mmol/L | 3.5-5.1 | high | 2026-11-01 | past",
      "Potassium | 4.2 | mmol/L | 3.5-5.1 |  | 2026-05-01 | past",
    ]);
  });

  it("reads a cell a line: the day, its value under it and a flag's mark under that, each with its own day", () => {
    expect(
      read(
        "Ferritin",
        "Reference interval: 30 - 400 ng/mL",
        "Collected",
        "Result",
        "Flag",
        "2026-10-05",
        "22",
        "L",
        "2026-06-01",
        "45",
      ),
    ).toEqual([
      "Ferritin | 22 | ng/mL | 30-400 | low | 2026-10-05 | past",
      "Ferritin | 45 | ng/mL | 30-400 |  | 2026-06-01 | past",
    ]);
    // Under a table, a heading that names its test starts that test's history.
    expect(
      read(
        "Test\tResult\tUnits",
        "Sodium\t139\tmmol/L",
        "Past values for Sodium",
        "2026-09-02",
        "138 mmol/L",
        "2026-06-17",
        "141 mmol/L",
      ),
    ).toEqual([
      "Sodium | 139 | mmol/L |  |  |  | ",
      "Sodium | 138 | mmol/L |  |  | 2026-09-02 | past",
      "Sodium | 141 | mmol/L |  |  | 2026-06-17 | past",
    ]);
  });

  it("reads the value before its day joined by a word or a dash, a flag's word after either, and a range in the name's own words", () => {
    expect(
      read(
        "Magnesium (normal 1.7 to 2.2 mg/dL)",
        "- 1.5 on 28/11/2026",
        "Fósforo (normal 2,5 a 4,5 mg/dL)",
        "- 5,2 el 30/09/2026 (alto)",
        "Ferritin",
        "30 - 400 ng/mL",
        "455 ng/mL (H) — 2026-11-01",
        "LDL cholesterol, goal less than 100 mg/dL",
        "2026-11-01 121",
        "Zinc ug/dL",
        "2026-11-01 64",
      ),
    ).toEqual([
      "Magnesium | 1.5 | mg/dL | 1.7-2.2 |  | 2026-11-28 | past",
      "Fósforo | 5,2 | mg/dL | 2,5-4,5 | high | 2026-09-30 | past",
      "Ferritin | 455 | ng/mL | 30-400 | high | 2026-11-01 | past",
      "LDL cholesterol | 121 | mg/dL | less than 100 |  | 2026-11-01 | past",
      "Zinc | 64 | ug/dL |  |  | 2026-11-01 | past",
    ]);
  });

  it("names the test by the line over its range: never a range's short label, a heading in any words, two languages or a note", () => {
    expect(
      read(
        "Hemoglobin A1c / Hemoglobina A1c",
        "Goal / Meta: <7 %",
        "Earlier results / Resultados anteriores",
        "2026-11-02 — 7.4 % High / Alto",
        "Vitamin D",
        "30 - 100 ng/mL",
        "Lecturas de antes",
        "2026-10-10 24 L",
        "Ácido úrico",
        "VR: 3,5 - 7,5 mg/dL",
        "2026-10-12 8,1",
        "INR",
        "goal 2.0-3.0",
        "2026-11-01 2.4",
        "TSH",
        "0.4 - 4.5 mIU/L",
        "2026-11-01 5.2 H",
        "dose changed after this one",
        "2026-08-01 3.1",
        "Free T4",
        "0.8 - 1.8 ng/dL",
        "2026-11-01 1.1",
      ),
    ).toEqual([
      "Hemoglobin A1c / Hemoglobina A1c | 7.4 | % | <7 | high | 2026-11-02 | past",
      "Vitamin D | 24 | ng/mL | 30-100 | low | 2026-10-10 | past",
      "Ácido úrico | 8,1 | mg/dL | 3,5-7,5 |  | 2026-10-12 | past",
      "INR | 2.4 |  | 2.0-3.0 |  | 2026-11-01 | past",
      "TSH | 5.2 | mIU/L | 0.4-4.5 | high | 2026-11-01 | past",
      "TSH | 3.1 | mIU/L | 0.4-4.5 |  | 2026-08-01 | past",
      "Free T4 | 1.1 | ng/dL | 0.8-1.8 |  | 2026-11-01 | past",
    ]);
  });

  it("names no row by a date: under a table, a history's heading starts the history reader", () => {
    const rows = read(
      "Collected: 2026-12-01",
      "Test\tResult\tUnits\tReference range",
      "Sodium\t140\tmmol/L\t135 - 145",
      "Potassium\t4.1\tmmol/L\t3.5 - 5.1",
      "Result History",
      "Hemoglobin A1c",
      "09/15/2026\t7.1",
      "06/10/2026\t7.6",
    );
    expect(rows).toEqual([
      "Sodium | 140 | mmol/L | 135-145 |  | 2026-12-01 | ",
      "Potassium | 4.1 | mmol/L | 3.5-5.1 |  | 2026-12-01 | ",
      "Hemoglobin A1c | 7.1 |  |  |  | 2026-09-15 | past",
      "Hemoglobin A1c | 7.6 |  |  |  | 2026-06-10 | past",
    ]);
    // And with no heading to end the table, a row that starts with a date is nobody's.
    expect(
      read("Test\tResult\tUnits", "Sodium\t140\tmmol/L", "09/15/2026\t7.1\t%", "2026-06-10\t7.6\t%"),
    ).toEqual(["Sodium | 140 | mmol/L |  |  |  | "]);
  });

  it("reads a heading in two languages, a flag's word in brackets, a bullet, and passes over a comment", () => {
    expect(
      read(
        "Creatinina",
        "0.6 - 1.2 mg/dL",
        "Previous / Anteriores",
        "- 15/12/2026 - 1.2",
        "Comment: repeated",
        "Jun 2, 2026: 1.4 (high)",
        "Potassium (mmol/L)",
        "3.5 - 5.1",
        "Earlier results for this test",
        "5.3 H on 11/15/2026",
        "Colesterol",
        "menor de 200 mg/dL",
        "15/12/2026 231",
      ),
    ).toEqual([
      "Creatinina | 1.2 | mg/dL | 0.6-1.2 |  | 2026-12-15 | past",
      "Creatinina | 1.4 | mg/dL | 0.6-1.2 | high | 2026-06-02 | past",
      "Potassium | 5.3 | mmol/L | 3.5-5.1 | high | 2026-11-15 | past",
      "Colesterol | 231 | mg/dL | menor de 200 |  | 2026-12-15 | past",
    ]);
  });

  it("reads every line of a history beside a report's values, a result's words kept, and a flag's word in any case", () => {
    expect(
      read(
        "Sodium 140 mmol/L 135-145",
        "Potassium 4.1 mmol/L 3.5-5.1",
        "Hepatitis C antibody",
        "History",
        "2026-12-01 Not detected",
        "2026-09-02 Not detected",
        "2026-03-02 Negative",
        "Creatinina (mg/dL)",
        "0.6 - 1.2",
        "15/12/2026 1.4 alto",
      ),
    ).toEqual([
      "Sodium | 140 | mmol/L | 135-145 |  |  | ",
      "Potassium | 4.1 | mmol/L | 3.5-5.1 |  |  | ",
      "Hepatitis C antibody | Not detected |  |  |  | 2026-12-01 | past",
      "Hepatitis C antibody | Not detected |  |  |  | 2026-09-02 | past",
      "Hepatitis C antibody | Negative |  |  |  | 2026-03-02 | past",
      "Creatinina | 1.4 | mg/dL | 0.6-1.2 | high | 2026-12-15 | past",
    ]);
    // Alone on its page, a test's words over dates show no report.
    expect(
      read("Hepatitis C antibody", "History", "2026-12-01 Not detected", "2026-09-02 Not detected"),
    ).toEqual([]);
  });

  it("leaves a stacked test with its date under its value as it was", () => {
    expect(read("Sodium", "140 mmol/L", "Normal range: 135 - 145 mmol/L", "Collected: 2026-12-01")).toEqual([
      "Sodium | 140 | mmol/L | 135-145 |  | 2026-12-01 | ",
    ]);
  });
});

describe("a name against the listed tests", () => {
  const HEADER = [at(40, 1, "Test"), at(400, 1, "Result"), at(520, 1, "Units"), at(640, 1, "Range")];
  /** The first row under a lab's header, its name in these cells, and whether that name is in doubt. */
  const named = (...cells: [number, string][]) => {
    const [row] = readAsIs({
      lines: level([
        ...HEADER,
        ...cells.map(([left, text]) => at(left, 3, text)),
        ...[at(400, 3, "4.1"), at(520, 3, "mg/dL"), at(640, 3, "3.5 - 5.1")],
      ]),
      barcodes: [],
    });
    return [row?.reading.values.name, !!row?.reading.unsure.includes("name")];
  };

  it("takes a listed name in two cells whole, and one of its parts for no second test", () => {
    expect(named([40, "Alkaline"], [150, "Phosphatase"])).toEqual(["Alkaline Phosphatase", false]);
    expect(named([40, "Hemo"], [150, "globin"])).toEqual(["Hemoglobin", false]);
  });

  it("asks about two tests side by side, a ratio's two with no slash printed among them", () => {
    expect(named([40, "Sodium Glucose"])).toEqual(["Sodium Glucose", true]);
    expect(named([40, "BUN"], [150, "Creatinine"])).toEqual(["BUN Creatinine", true]);
    expect(named([40, "PT"], [150, "INR"])).toEqual(["PT INR", true]);
  });

  it("asks about a name that is a listed one misread", () => {
    for (const name of ["Hemo globin A1c", "Hemoglobln A1c", "LDL Cholesteral"])
      expect(named([40, name])).toEqual([name, true]);
    expect(named([40, "Hemoglobin A1c"])).toEqual(["Hemoglobin A1c", false]);
  });
});

describe("whose the rows of a page that says urine are", () => {
  /** Each row's name, a star after urine's and a question mark after one that is asked about. */
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: level(
        pages.flatMap((lines, page) =>
          lines.flatMap((line, i) =>
            line.split(" | ").map((text, k) => ({ ...at([40, 300, 420, 540][k]!, i + 1, text), page })),
          ),
        ),
      ),
      barcodes: [],
    }).map(
      ({ reading: { values } }) =>
        `${values.name}${{ urine: "*", either: "?" }[values.specimen ?? ""] ?? ""}`,
    );
  const HEAD = "Test | Result | Units | Range";
  const [BLOOD, URINE] = ["Glucose | 92 | mg/dL | 70 - 99", "Glucose | 15 | mg/dL | 0 - 15"];
  /** A test both have, whose row tells nothing by itself. */
  const EITHER = "Creatinine | 88 | mg/dL | 20 - 300";

  it("goes by the nearest heading, past a header, a comment and a urinalysis's own parts", () => {
    expect(
      read([
        ...["Metabolic Panel", HEAD, EITHER, "Urinalysis, Complete", HEAD, URINE],
        ...["Comments:", EITHER, "Microscopic", "WBC | 2 | /hpf | 0 - 5"],
        ...["Lipid Panel", HEAD, "Triglycerides | 120 | mg/dL | 0 - 150", EITHER],
      ]),
    ).toEqual(["Creatinine", "Glucose*", "Creatinine*", "WBC*", "Triglycerides", "Creatinine"]);
  });

  const FORMS: ((heading: string) => string[])[] = [
    (heading) => [heading, HEAD],
    (heading) => [HEAD, heading],
    (heading) => [`${heading} | Result | Units | Range`],
    (heading) => [`Order: ${heading}`, HEAD],
    (heading) => [`${heading}: Collected 11/18/2026`, HEAD],
    (heading) => [`${heading} | Collected: 11/18/2026`, HEAD],
  ];
  const PLACES: [string, string[]][] = [
    ["first on its page", []],
    ["after a urinalysis", ["Urinalysis, Complete", HEAD, "Glucose | Negative", "Specific Gravity | 1.015"]],
    ["after a blood panel", ["Lipid Panel", HEAD, "Triglycerides | 120 | mg/dL | 0 - 150"]],
  ];
  /** Tests both have, by rows that tell nothing themselves. */
  const EITHERS = [
    ...["Creatinine | 88 | mg/dL", "Sodium | 100 | mmol/L", "Glucose | 12 | mg/dL"],
    ...["Albumin | 12 | mg/L", "Protein | 12 | mg/dL"],
  ];
  /** The marks of those rows under a heading, each kind once, in every form it is printed in. */
  const marks = (place: string[], heading: string, forms = FORMS) => {
    const names = EITHERS.map((row) => row.split(" | ")[0]!);
    const got = forms.flatMap((form) => {
      const rows = read([...place, ...form(heading), ...EITHERS, "Urine Culture | Pending"]);
      return names.map((name) =>
        rows
          .filter((one) => one.replace(/[*?]$/, "") === name)
          .at(-1)!
          .slice(name.length),
      );
    });
    return [...new Set(got)].sort();
  };
  const each = (headings: string[], of: (heading: string) => unknown) =>
    Object.fromEntries(headings.map((heading) => [heading, of(heading)]));

  const URINES = [
    ...[
      "Urinalysis",
      "URINALYSIS, COMPLETE",
      "Urinalysis:",
      "UA",
      "U/A",
      "Urine Studies",
      "Routine Urinalysis",
    ],
    ...["Urinalysis with Reflex to Culture", "Urine, Random", "24 Hour Urine", "Urine Electrolytes", "Orina"],
    ...[
      "Urinalysis - Final result",
      "Urinalysis w/ Microscopic",
      "Urinalysis 11/18/2026",
      "Análisis de orina",
    ],
    ...["POC Urinalysis", "POCT Urinalysis Dipstick", "Urinalysis, Dipstick Only", "Urinalysis, Office"],
    ...[
      "Urinalysis Macroscopic (POC)",
      "Urinalysis (continued)",
      "Urine Chemistry",
      "Examen general de orina",
    ],
  ];
  /** Urine's too, but not plainly. */
  const MAYBE_URINES = [
    ...[
      "Microalbumin/Creatinine Ratio, Random Urine",
      "Albumin/Creatinine Ratio, Urine",
      "Kidney Profile, Urine",
    ],
    ...[
      "Protein, 24 Hour Urine",
      "Albumin/Creatinine Ratio",
      "Specimen: Urine",
      "urinalysis",
      "Urine Drug Screen",
    ],
  ];
  const BLOODS = [
    ...[
      "Metabolic Panel",
      "Comprehensive Metabolic Panel",
      "LIPID PANEL",
      "CBC With Differential",
      "Hematology",
    ],
    ...["Thyroid", "Liver Function", "Vitamins", "Hormones", "Coagulation", "Química Sanguínea", "Tiroides"],
    ...["Perfil Lipídico", "Hemograma", "Biometría Hemática", "Función Hepática", "Vitaminas", "Coagulación"],
  ];
  const UNKNOWN = [
    ...[
      "Renal",
      "Kidney Tests",
      "Kidney Health",
      "Lytes",
      "Minerals",
      "Microalbumin Panel",
      "Kidney Profile",
    ],
    ...["Drug Screen", "Toxicology", "Chemistry", "Electrolytes", "Química", "Diabetes", "Immunology"],
    ...["Cerebrospinal Fluid", "No urine received", "Urine sample not received", "Urinary tract infection"],
    ...[
      "Urine results reviewed",
      "Kidney stones in urine",
      "Blood and Urine Tests",
      "Performed at Zorb Labs",
    ],
    ...[
      "Zorb9+Extra",
      "Quib-5",
      "Zorbium",
      "zorbium",
      "Quibble Group",
      "Fluid X",
      "Vexil / Morn",
      "Orbis (3)",
    ],
    ...["Level Two", "Section B", "Grupo Zeta", "Otros", "Miscellaneous", "Send Out", "Other", "Marrow Set"],
  ];

  describe.each(PLACES)("%s", (_, place) => {
    it("are urine's under a plain urine heading, and never blood's unasked under any", () => {
      expect(each(URINES, (one) => marks(place, one, FORMS.slice(0, 3)))).toEqual(each(URINES, () => ["*"]));
      expect(each([...URINES, ...MAYBE_URINES], (one) => marks(place, one).includes(""))).toEqual(
        each([...URINES, ...MAYBE_URINES], () => false),
      );
    });

    it("are blood's under a heading of blood's tests, and never urine's unasked", () => {
      expect(each(BLOODS, (one) => marks(place, one, FORMS.slice(0, 3)))).toEqual(each(BLOODS, () => [""]));
      expect(each(BLOODS, (one) => marks(place, one).includes("*"))).toEqual(each(BLOODS, () => false));
    });

    it("are asked about under any other line", () => {
      expect(each(UNKNOWN, (one) => marks(place, one))).toEqual(each(UNKNOWN, () => ["?"]));
    });
  });

  it.each([
    ...[
      "Physical Exam",
      "Chemical",
      "Chemical Examination",
      "Gross Exam",
      "Dipstick",
      "Macroscopic",
      "Sediment",
    ],
    ...["Physical and Chemical Examination", "Examen Físico", "Examen Químico", "Sedimento", "Tira Reactiva"],
    ...["Clean Catch", "Random", "Midstream", "First Morning", "Al Azar", "Specimen: Urine", "Comments:"],
    ...[
      "Results",
      "Reference Range",
      "Page 1 of 2",
      "Specific Gravity",
      "Bacteria",
      "Urine Culture | Pending",
    ],
  ])("stay urine's past %s, which is a urinalysis's own", (line) => {
    expect(read(["Urinalysis, Complete", HEAD, URINE, line, EITHER])).toEqual(["Glucose*", "Creatinine*"]);
  });

  it("asks nothing of a usual urinalysis", () => {
    const rows = [
      ...["Urinalysis, Complete", "Collected: 11/18/2026 8:00 AM", "Specimen: Urine, Clean Catch", HEAD],
      ...[
        "Color | Yellow",
        "Appearance | Clear",
        "Specific Gravity | 1.015",
        "pH | 6.0",
        "Protein | 12 | mg/dL",
      ],
      ...["Glucose | 12 | mg/dL", "Ketones | Negative", "Bilirubin | Negative", "Microscopic Examination"],
      ...["WBC | 2 | /hpf | 0 - 5", "Epithelial Cells (non renal) | 3 | /hpf", "Creatinine | 88 | mg/dL"],
    ];
    expect(read(rows).filter((row) => row.endsWith("?"))).toEqual([]);
    expect(read(rows).at(-1)).toBe("Creatinine*");
  });

  it("asks after a row that is no test of the section's, or that nobody lists", () => {
    for (const row of [
      "Ascorbic Acid | Negative",
      "BUN | 14 | mg/dL | 7 - 20",
      "TSH | 2.1 | uIU/mL | 0.4 - 4.0",
      "Iron and TIBC | 92 | ug/dL | 50 - 170",
      BLOOD,
      "Zorbium | 4",
    ])
      expect(read(["Urinalysis", HEAD, URINE, row, EITHER]).at(-1)).toBe("Creatinine?");
    for (const row of [
      "WBC | 5 | /hpf | 0 - 5",
      "Protein, Urine | 12 | mg/dL",
      "Specific Gravity | 1.015",
      "Zorbium | 4",
    ])
      expect(read(["Lipid Panel", HEAD, row, EITHER, "Urine Culture | Pending"])[1]).toBe("Creatinine?");
  });

  it("goes by what the row itself tells, whatever stands over it", () => {
    const cells = [
      "WBC | 5 | /hpf | 0 - 5",
      "Glucose | Negative | | Negative",
      "WBC | 7.1 | x10E3/uL | 3.4 - 10.8",
    ];
    const told = ["WBC*", "Glucose*", "WBC"];
    for (const over of ["Metabolic Panel", "No urine received", "Urinalysis"])
      for (const [i, row] of cells.entries())
        expect(read(["Urine Culture | Pending", over, HEAD, row])).toEqual([told[i]]);
    // A stool's blood is no urine's.
    expect(read(["No urine received", HEAD, "Occult Blood | Negative"])[0]).not.toBe("Occult Blood*");
  });

  it("says nothing on a page that never says urine, and each page is its own", () => {
    expect(read(["Urinalysis", HEAD, URINE], [HEAD, EITHER, "WBC | 5 | /hpf | 0 - 5"])).toEqual([
      ...["Glucose*", "Creatinine", "WBC"],
    ]);
  });
});
