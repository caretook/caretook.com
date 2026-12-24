import type { LabFixturePage } from "./labPages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { contactsTarget, weighContacts } from "./contactsTarget";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { LAB_PAGES } from "./labPages.fixture";
import { labDay, readLabReport } from "./labRules";
import { weighLabs } from "./labTarget";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { at, CONTACT_PAGES, MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS, typed } from "./pages.fixture";
import { level } from "./scanText";

/** As the phone or the PDF reader hands a page over: turned level. */
const rowsOf = (lines: readonly ScanLine[]) => readLabReport({ lines: level(lines), barcodes: [] });
const asRead = (lines: readonly ScanLine[]) =>
  rowsOf(lines).map(({ reading, doubt }) => ({ values: reading.values, doubt: doubt ?? null }));
const asRight = ({ rows }: LabFixturePage) =>
  rows.map(({ values, doubt }) => ({ values, doubt: doubt ?? null }));
const page = (id: string) => LAB_PAGES.find((one) => one.id === id)!;

describe("labDay", () => {
  it.each([
    ["2026-12-03", null, "2026-12-03"],
    ["2026-12-03 07:55", null, "2026-12-03"],
    ["03-Dec-2026", null, "2026-12-03"],
    ["December 3, 2026", null, "2026-12-03"],
    ["3 de diciembre de 2026", null, "2026-12-03"],
    ["03/04/2026", false, "2026-03-04"],
    ["03/04/2026", true, "2026-04-03"],
    ["25/04/2026", false, "2026-04-25"],
    ["04/25/2026", true, "2026-04-25"],
    ["03/04/2026", null, null],
    ["02/30/2026", false, null],
    ["Sodium 131", false, null],
  ] as const)("reads %s (Spanish page: %s) as %s", (text, spanish, day) => {
    expect(labDay(text, spanish)).toBe(day);
  });
});

describe("readLabReport", () => {
  it.each(LAB_PAGES.map((one) => [one.id, one] as const))("reads page %s", (_, one) => {
    expect(asRead(one.lines)).toEqual(asRight(one));
  });

  it("reads a Spanish page's date day first", () => {
    expect(rowsOf(page("L08SpanishPdf").lines)[0]?.reading.values.day).toBe("2026-04-03");
  });

  it("gives no day when a date's order can't be told or nothing names it", () => {
    expect(rowsOf(page("L12UnsureDatePasted").lines).map(({ reading }) => reading.values.day)).toEqual([
      undefined,
      undefined,
    ]);
    const bare = rowsOf(typed("Date: 04/05/2026", "Sodium\t131")).concat(
      rowsOf(typed("Fecha: 04/05/2026", "Test\tResult", "Sodium\t131")),
    );
    expect(bare.map(({ reading }) => reading.values.day)).toEqual(["2026-05-04"]);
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

describe("what a page is", () => {
  const names = drugNames(PAGE_DRUGS);
  const list = medicationListTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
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
