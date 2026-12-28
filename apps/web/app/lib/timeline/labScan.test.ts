import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { LabResult } from "@caretook/data/schema";

import { labTarget } from "@caretook/data/domain";
import { LAB_PAGES } from "@caretook/data/scan-lab-pages";
import { describe, expect, it } from "vitest";
import { editRow, reviewRows } from "../scan/reviewRows";
import { numberMarks } from "./labResultsForm";
import {
  asksDay,
  checkLabRows,
  dayPicks,
  dayReadings,
  isLabHere,
  isTwoWays,
  labDaysAsked,
  labEdited,
  labReportGrows,
  labScanKey,
  labsOnDays,
  numberPicks,
  numberReadings,
  offeredDay,
  planLabSave,
} from "./labScan";

// A scanned report planned into an entry's values. Every value is made up.

const marks = numberMarks("en-US");
const words = {
  thousands: "no thousands",
  notNumber: "not a number",
  generic: "generic",
  tooMany: "too many",
  twoWays: "two ways",
  noDay: "no day",
  here: "here",
};
const SODIUM = {
  name: "Sodium",
  result: "131",
  unit: "mmol/L",
  low: "135",
  high: "145",
  flag: "low",
  day: "2026-12-03",
};
const CRP = { name: "CRP", result: "<5", unit: "mg/L", rangeText: "<10", day: "2026-12-03" };
const STORED: LabResult = { name: "Glucose", value: 92, unit: "mg/dL", low: 70, high: 99 };
const plan = (
  ticked: Record<string, string>[],
  entry: { isNew: boolean; results: LabResult[]; day?: string },
  /** The page's rows, where fewer are ticked. */
  found: Record<string, string>[] = ticked,
) =>
  planLabSave({
    ticked: ticked.map((values) => ({ values })),
    days: found.flatMap(({ day }) => (day ? [day] : [])),
    entry,
    marks,
    words,
  });

describe("planLabSave", () => {
  it("reads the rows as the by-hand form would, and a new entry takes the report's day", () => {
    expect(plan([SODIUM, CRP], { isNew: true, results: [] })).toEqual({
      mine: [
        { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145, flag: "low" },
        { name: "CRP", text: "<5", unit: "mg/L", rangeText: "<10" },
      ],
      mineAdded: 2,
      added: 2,
      day: "2026-12-03",
      others: [],
    });
  });

  it("a page whose day was said in the review saves as a page that named it: its rows carry the day by then", () => {
    const said = { ...SODIUM, day: "2026-03-04" };
    expect(plan([said], { isNew: true, results: [] })).toMatchObject({ day: "2026-03-04" });
    expect(plan([said], { isNew: false, results: [STORED] })).not.toHaveProperty("day");
  });

  it("refuses a ticked row whose day nobody proved or said, on its row: it is never saved on a guess at the day", () => {
    const { day: _, ...undated } = SODIUM;
    const save = (unsure: readonly LabKey[], entry = { isNew: true, results: [] as LabResult[] }) =>
      planLabSave({
        ticked: [{ values: CRP }, { values: undated, unsure }],
        days: [CRP.day],
        entry,
        marks,
        words,
      });
    expect(save(["day"])).toEqual({ failed: "no day", row: 1 });
    // A page with no date on a stored entry had its day said (`labDaySaid`): no doubt is left on it.
    expect(save([])).toMatchObject({ added: 2 });
    // A stored entry has its own day: a row ticked there with its day unproved goes on it, and no date moves.
    const stored = save(["day"], { isNew: false, results: [STORED] });
    expect(stored).toMatchObject({ mineAdded: 2, added: 2, others: [] });
    expect(stored).not.toHaveProperty("day");
  });

  it("dated rows beside rows nobody could date are another date's: a stored entry of another day takes none of them", () => {
    // An older date's column beside a Result column with no day proved: the older values open ticked.
    const older = { ...SODIUM, day: "2026-01-05" };
    const { day: _, ...current } = SODIUM;
    const entry = { isNew: false, results: [STORED], day: "2026-03-09" };
    const save = (ticked: { values: Record<string, string>; unsure?: LabKey[] }[]) =>
      planLabSave({ ticked, days: [older.day], undated: true, entry, marks, words });
    // Saved as it opened: January's value is a report of its own, never this entry's.
    expect(save([{ values: older }])).toMatchObject({
      mine: [STORED],
      mineAdded: 0,
      others: [{ day: "2026-01-05", results: [{ name: "Sodium", value: 131 }] }],
    });
    // The undated one ticked too: it is the entry's, and January's still its own.
    expect(save([{ values: older }, { values: current, unsure: ["day"] }])).toMatchObject({
      mineAdded: 1,
      added: 2,
      others: [{ day: "2026-01-05" }],
    });
    // With every row dated, one date still goes whole into a stored entry of another day.
    expect(
      planLabSave({ ticked: [{ values: older }], days: [older.day], entry, marks, words }),
    ).toMatchObject({
      mineAdded: 1,
      others: [],
    });
  });

  it("adds after a stored entry's values, which stay exactly as stored, and moves no date", () => {
    const got = plan([SODIUM], { isNew: false, results: [STORED] });
    expect(got).toMatchObject({ added: 1 });
    expect("mine" in got && got.mine[0]).toBe(STORED);
    expect(got).not.toHaveProperty("day");
  });

  it("never saves a number still in doubt that may be two: a tick alone picks neither", () => {
    const platelets = { name: "Plaquetas", result: "250.000", unit: "/uL", low: "150.000", high: "400.000" };
    const save = (values: Record<string, string>, unsure: ("result" | "low" | "high")[]) =>
      planLabSave({
        ticked: [{ values: SODIUM }, { values, unsure }],
        days: [],
        entry: { isNew: true, results: [] },
        marks,
        words,
      });
    expect(save(platelets, ["low", "high", "result"])).toEqual({ failed: "two ways", row: 1 });
    expect(save({ ...platelets, result: "250000" }, ["low", "high"])).toEqual({ failed: "two ways", row: 1 });
    // Picked, it is saved as picked.
    const picked = save({ ...platelets, result: "250000", low: "150000", high: "400000" }, []);
    expect("mine" in picked && picked.mine[1]).toMatchObject({ value: 250000, low: 150000, high: 400000 });
    // And a value nobody doubts is the page's own: an English page's 1.020 is 1.02.
    const gravity = save({ name: "Specific gravity", result: "1.020" }, []);
    expect("mine" in gravity && gravity.mine[1]).toMatchObject({ value: 1.02 });
  });

  it("stops at a number the form would refuse, on its row, with the form's message", () => {
    expect(plan([CRP, { ...SODIUM, result: "1,200" }], { isNew: true, results: [] })).toEqual({
      failed: "no thousands",
      row: 1,
    });
    expect(plan([{ ...SODIUM, low: "about 135" }], { isNew: true, results: [] })).toEqual({
      failed: "not a number",
      row: 0,
    });
  });

  it("refuses a test twice, in the scan or against the entry's own, on the later row", () => {
    expect(plan([SODIUM, { ...SODIUM, result: "133" }], { isNew: true, results: [] })).toMatchObject({
      row: 1,
    });
    expect(
      plan([CRP, { name: "glucose", result: "101" }], { isNew: false, results: [STORED] }),
    ).toMatchObject({
      row: 1,
    });
  });

  it("refuses more than a report holds", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `Test ${i}`, result: "1" }));
    expect(plan(many, { isNew: true, results: [] })).toMatchObject({ added: 100 });
    expect(plan(many, { isNew: false, results: [STORED] })).toEqual({ failed: "too many" });
  });
});

describe("a number the reader understood by the page's own marks", () => {
  const PLATELETS = {
    name: "Plaquetas",
    result: "312,000",
    resultIs: "312,000\n312000",
    unit: "/uL",
    low: "150,000",
    lowIs: "150,000\n150000",
    high: "400,000",
    highIs: "400,000\n400000",
    day: "2026-01-09",
  };
  const saved = (values: Record<string, string>, locale: string) => {
    const got = planLabSave({
      ticked: [{ values }],
      days: [values.day!],
      entry: { isNew: true, results: [] },
      marks: numberMarks(locale),
      words,
    });
    return "mine" in got ? got.mine[0] : got;
  };

  it("is saved as that number on every device, never read again by the device's own marks", () => {
    for (const locale of ["en-US", "es-ES", "de-DE", "es-MX"])
      expect(saved(PLATELETS, locale)).toMatchObject({ value: 312000, low: 150000, high: 400000 });
  });

  it("gives way to what the person typed over it", () => {
    expect(saved({ ...PLATELETS, result: "250" }, "es-ES")).toMatchObject({ value: 250, low: 150000 });
  });

  it("is no number the form would refuse, and none that reads two ways", () => {
    for (const locale of ["en-US", "es-ES"]) {
      const marks = numberMarks(locale);
      expect(
        checkLabRows([{ reading: { values: PLATELETS, unsure: [] }, source: "" }], marks)[0],
      ).not.toHaveProperty("doubt");
      expect(numberPicks("result", PLATELETS, marks)).toEqual([]);
    }
  });

  it("every made-up page saves the same numbers on an English and a Spanish-Spain device, for each row that opens ticked", () => {
    for (const page of LAB_PAGES) {
      const rows = labTarget.readRows({ lines: page.lines, barcodes: [] });
      const numbers = (locale: string) => {
        const marks = numberMarks(locale);
        return checkLabRows(rows, marks)
          .filter((row) => !row.doubt || (row.byField && row.reading.unsure.every((key) => key === "day")))
          .map(({ reading: { values } }) => {
            const got = planLabSave({
              ticked: [{ values: { ...values, day: "2026-01-09" } }],
              days: ["2026-01-09"],
              entry: { isNew: true, results: [] },
              marks,
              words,
            });
            return "mine" in got
              ? [values.name, got.mine[0]?.value ?? got.mine[0]?.text, got.mine[0]?.low, got.mine[0]?.high]
              : [values.name, "refused"];
          });
      };
      expect(numbers("es-ES"), page.id).toEqual(numbers("en-US"));
    }
  });
});

describe("a number that is not in U.S. form", () => {
  const saved = (rows: ReturnType<typeof labTarget.readRows>, locale: string) => {
    const marks = numberMarks(locale);
    return checkLabRows(rows, marks).map(({ reading: { values } }) => {
      const got = planLabSave({
        ticked: [{ values: { ...values, day: "2026-01-09" } }],
        days: ["2026-01-09"],
        entry: { isNew: true, results: [] },
        marks,
        words,
      });
      return "mine" in got
        ? [got.mine[0]?.value ?? got.mine[0]?.text, got.mine[0]?.low, got.mine[0]?.high]
        : null;
    });
  };

  it("is never saved a thousand times too big, as opened or after Done, on either device", () => {
    const rows = labTarget.readRows({
      lines: [
        "Collected: 2026-01-09",
        "Test\tResult\tUnits\tReference Range",
        "TSH\t2,450\tuIU/mL\t0,400 - 4,000",
        "TSH, repeat\t1,875\tuIU/mL\t0,350 - 4,940",
        "Creatinine\t1,012\tmg/dL\t0,670 - 1,170",
        "Free T4\t2,450\tng/dL\t0,4 - 4,0",
        "Calcium\t1,150\tmmol/L\t0,8 - 1,8",
        "Potassium\t5,200\tmmol/L\t2,4 - 5,7",
      ].map((text) => ({ text })),
      barcodes: [],
    });
    expect(rows).toHaveLength(6);
    for (const locale of ["en-US", "es-ES"]) {
      const marks = numberMarks(locale);
      // As opened: no row is ticked. After Done: the value still asks, for a look settles no such doubt
      // (`rules.holds`), and the review stops the save until one of its two readings is picked.
      for (const row of checkLabRows(rows, marks)) {
        expect(row.doubt, row.reading.values.name).toBe("unsure");
        expect(isTwoWays("result", row.reading.values, marks), row.reading.values.name).toBe(true);
      }
    }
  });

  it("every made-up page rewritten with a comma for the point saves no different number without a pick", () => {
    // Rows of three-digit decimals too, where a comma could pass for thousands.
    const THREE = {
      id: "three digits",
      lines: [
        "Collected: 2026-01-09",
        "Test\tResult\tUnits\tReference Range",
        "TSH\t2.350\tuIU/mL\t0.450 - 4.500",
        "PSA\t1.250\tng/mL\t< 4.000",
        "Calcium\t2.350\tmmol/L\t2.150 - 2.550",
        "Potassium\t4.1\tmmol/L\t3.5 - 5.1",
      ].map((text) => ({ text })),
    };
    let compared = 0;
    let three = 0;
    const refused: string[] = [];
    const skipped: string[] = [];
    // A number by itself only: a unit's own point ("mL/min/1.73m2") is no number of the page.
    for (const page of [...LAB_PAGES, THREE]) {
      const right = saved(labTarget.readRows({ lines: page.lines, barcodes: [] }), "en-US");
      const lines = page.lines.map((line) => ({
        ...line,
        text: line.text.replace(/(?<![\w/.])(\d+)\.(\d+)(?![\w/.])/g, "$1,$2"),
      }));
      if (lines.every((line, at) => line.text === page.lines[at]!.text)) continue;
      const rows = labTarget.readRows({ lines, barcodes: [] });
      // A rewritten page that gives other rows can't be compared row by row: named, never passed over.
      if (rows.length !== right.length) {
        skipped.push(page.id);
        continue;
      }
      for (const locale of ["en-US", "es-ES"]) {
        saved(rows, locale).forEach((got, at) => {
          // A value in words ("<0,01") is saved as printed: only numbers are compared.
          const numbers = (one: readonly unknown[]) => one.map((n) => (typeof n === "number" ? n : null));
          const where = `${page.id} row ${at} on ${locale}`;
          // A row the page's own point form can't save saves nothing with a comma either.
          if (!right[at]) return expect(got, where).toBeNull();
          // A comma row the save refuses until a reading is picked saves no number at all.
          if (!got) return void refused.push(where);
          compared++;
          if (page === THREE) three++;
          expect(numbers(got), where).toEqual(numbers(right[at]));
        });
      }
    }
    expect(skipped).toEqual([]);
    expect(compared).toBeGreaterThan(100);
    // Every row passed over is named. Of all the pages only the three-digit one has any: where a comma could
    // pass for thousands (an English device) its three such rows are refused, and every other row is compared.
    expect(refused).toEqual([0, 1, 2].map((at) => `three digits row ${at} on en-US`));
    expect(three).toBe(5);
  });
});

describe("planLabSave, a page with several dates", () => {
  const A1C = (day: string, result: string) => ({ name: "Hemoglobin A1c", result, unit: "%", day });
  const page = [
    A1C("2026-12-01", "7.1"),
    A1C("2026-09-02", "7.6"),
    A1C("2026-06-03", "8.2"),
    { name: "Glucose", result: "142", day: "2026-12-01" },
    { name: "Glucose", result: "151", day: "2026-09-02" },
  ];
  const a1c = (value: number) => ({ name: "Hemoglobin A1c", value, unit: "%" });

  it("gives a new entry the newest date and makes a report of every other, oldest first", () => {
    expect(plan(page, { isNew: true, results: [] })).toEqual({
      mine: [a1c(7.1), { name: "Glucose", value: 142 }],
      mineAdded: 2,
      added: 5,
      day: "2026-12-01",
      others: [
        { day: "2026-06-03", results: [a1c(8.2)] },
        { day: "2026-09-02", results: [a1c(7.6), { name: "Glucose", value: 151 }] },
      ],
    });
  });

  it("gives a stored entry the column of its own day, and moves no date", () => {
    // The entry holds Glucose already: in the review that day's Glucose comes unticked, "already here".
    const got = plan(page.slice(0, 4), { isNew: false, results: [STORED], day: "2026-09-02" });
    expect(got).toMatchObject({ mineAdded: 1, added: 4 });
    expect("mine" in got && got.mine).toEqual([STORED, a1c(7.6)]);
    expect("others" in got && got.others.map(({ day }) => day)).toEqual(["2026-06-03", "2026-12-01"]);
    expect(got).not.toHaveProperty("day");
  });

  it("leaves a stored entry of another day as it is, every date a report of its own", () => {
    const got = plan(page, { isNew: false, results: [STORED], day: "2026-01-15" });
    expect(got).toMatchObject({ mine: [STORED], mineAdded: 0, added: 5 });
    expect("others" in got && got.others).toHaveLength(3);
  });

  it("keeps a report a date when only one of the page's dates is still ticked: a stored entry of another day takes none of it", () => {
    const june = [page[2]!];
    const got = plan(june, { isNew: false, results: [STORED], day: "2026-01-15" }, page);
    expect(got).toMatchObject({ mine: [STORED], mineAdded: 0, added: 1 });
    expect("others" in got && got.others).toEqual([{ day: "2026-06-03", results: [a1c(8.2)] }]);
    // Its own day's column is still its own.
    const own = plan(june, { isNew: false, results: [STORED], day: "2026-06-03" }, page);
    expect(own).toMatchObject({ mine: [STORED, a1c(8.2)], mineAdded: 1, others: [] });
    // A new entry takes the one date left, as its day.
    expect(plan(june, { isNew: true, results: [] }, page)).toMatchObject({
      mine: [a1c(8.2)],
      day: "2026-06-03",
      others: [],
    });
  });

  it("puts a one-date report whole into a stored entry of another day", () => {
    const got = plan([SODIUM, CRP], { isNew: false, results: [STORED], day: "2026-01-15" });
    expect(got).toMatchObject({ mineAdded: 2, added: 2, others: [] });
    expect(got).not.toHaveProperty("day");
  });

  it("keeps a row with no day with the entry in hand", () => {
    const got = plan([...page, { name: "Ferritin", result: "88" }], { isNew: true, results: [] });
    expect("mine" in got && got.mine.map(({ name }) => name)).toEqual([
      "Hemoglobin A1c",
      "Glucose",
      "Ferritin",
    ]);
  });

  it("stops on the row another date's report would refuse, and at more than one date holds", () => {
    expect(plan([...page, A1C("2026-06-03", "8.4")], { isNew: true, results: [] })).toMatchObject({ row: 5 });
    const many = Array.from({ length: 101 }, (_, i) => ({
      name: `Test ${i}`,
      result: "1",
      day: "2026-06-03",
    }));
    expect(plan([A1C("2026-12-01", "7.1"), ...many], { isNew: true, results: [] })).toEqual({
      failed: "too many",
      row: 1,
    });
  });
});

describe("checkLabRows", () => {
  it("names a urine panel's bare test as urine's, so that blood's and urine's both save, and nothing else", () => {
    const row = (name: string, specimen?: "urine") => ({
      reading: { values: { name, result: "7", ...(specimen && { specimen }) }, unsure: [] },
      source: `${name} 7`,
    });
    const rows = checkLabRows(
      [row("Glucose"), row("Glucose", "urine"), row("Glucosa", "urine"), row("Color", "urine")],
      marks,
    );
    const names = rows.map(({ reading }) => reading.values.name);
    expect(names).toEqual(["Glucose", "Glucose, Urine", "Glucosa en Orina", "Color"]);
    expect(rows[1]?.source).toBe("Glucose 7");
    expect(
      plan(
        rows.slice(0, 2).map(({ reading }) => reading.values),
        { isNew: true, results: [] },
      ),
    ).toMatchObject({
      mine: [{ name: "Glucose" }, { name: "Glucose, Urine" }],
    });
  });

  it("leaves a row under urine that is plainly blood's its own name, by its unit or its range", () => {
    const row = (name: string, values: Record<string, string>) => ({
      reading: { values: { name, result: "7", specimen: "urine", ...values }, unsure: [] },
      source: "",
    });
    const rows = [
      row("WBC", { unit: "x10E3/uL" }),
      row("WBC", { unit: "/hpf" }),
      row("Glucose", { unit: "mg/dL", low: "70", high: "99" }),
      row("Glucose", { unit: "mg/dL", low: "0", high: "15" }),
    ];
    expect(checkLabRows(rows, marks).map(({ reading }) => reading.values.name)).toEqual([
      ...["WBC", "WBC, Urine", "Glucose", "Glucose, Urine"],
    ]);
  });

  it("asks about a bare name that may be urine's or blood's, unless the row itself tells", () => {
    const row = (name: string, values: Record<string, string>) => ({
      reading: { values: { name, result: "7", specimen: "either", ...values }, unsure: [] },
      source: "",
    });
    const rows = [
      row("Creatinine", { unit: "mg/dL" }),
      row("WBC", { unit: "x10E3/uL" }),
      row("Ferritin", { unit: "ng/mL" }),
      // Not listed as a blood test by this name, yet blood panels print it.
      row("Protein", { unit: "mg/dL" }),
    ];
    expect(
      checkLabRows(rows, marks).map(({ reading, doubt }) => [reading.values.name, reading.unsure, doubt]),
    ).toEqual([
      ["Creatinine", ["name"], "unsure"],
      ["WBC", [], undefined],
      ["Ferritin", [], undefined],
      ["Protein", ["name"], "unsure"],
    ]);
  });

  it("makes a row whose number can't be told unsure, and leaves it as printed", () => {
    const row = (values: Record<string, string>) => ({ reading: { values, unsure: [] }, source: "" });
    const checked = checkLabRows([row(SODIUM), row({ ...SODIUM, result: "1,200" }), row(CRP)], marks);
    expect(checked.map(({ doubt }) => doubt ?? null)).toEqual([null, "unsure", null]);
    // The doubt names its value, and is all its own: retyped, the row is as read.
    expect(checked[1]).toMatchObject({ reading: { unsure: ["result"] }, byField: true });
    expect(checked[1]?.reading.values.result).toBe("1,200");
  });
});

describe("numberReadings", () => {
  const spain = numberMarks("es-ES");
  it("a mark with three digits after it is two numbers, the smaller first, whatever the app's own marks", () => {
    expect(numberReadings("250.000", marks)).toEqual([
      { value: "250", label: "250" },
      { value: "250000", label: "250,000" },
    ]);
    expect(numberReadings("1,234", marks)).toEqual([
      { value: "1.234", label: "1.234" },
      { value: "1234", label: "1,234" },
    ]);
    // Each as its own form reads it for sure: a decimal comma, and no marks.
    expect(numberReadings("1.234", spain)).toEqual([
      { value: "1,234", label: "1,234" },
      { value: "1234", label: "1.234" },
    ]);
  });
  it("a mark that can only be a decimal's is the one number, never the digits run together", () => {
    expect(numberReadings("0,125", marks)).toEqual([{ value: "0.125", label: "0.125" }]);
    expect(numberReadings("4,5", marks)).toEqual([{ value: "4.5", label: "4.5" }]);
    expect(numberReadings("1234,567", marks)).toEqual([{ value: "1234.567", label: "1234.567" }]);
  });
  it("marks that can only part thousands give the one number, and what is no number gives nothing", () => {
    expect(numberReadings("1,234,567.5", marks)).toEqual([{ value: "1234567.5", label: "1234567.5" }]);
    expect(numberReadings("1.234.567", marks)).toEqual([{ value: "1234567", label: "1,234,567" }]);
    expect(numberReadings("-1.234.567", marks)[0]?.value).toBe("-1234567");
    for (const none of ["1.2.3", "139", "<5", "Negative", "1,23,456", "1.234,5.6"])
      expect(numberReadings(none, marks)).toEqual([]);
  });
});

describe("numberPicks", () => {
  it("offers both numbers, and the range's numbers follow the pick", () => {
    const values = { name: "Plaquetas", result: "250.000", low: "150.000", high: "400.000" };
    expect(numberPicks("result", values, marks)).toEqual([
      { label: "250", values: { result: "250", low: "150", high: "400" } },
      { label: "250,000", values: { result: "250000", low: "150000", high: "400000" } },
    ]);
    // A number that is one, or written with the other mark, is left as it is.
    expect(numberPicks("result", { result: "1,234", low: "0.500", high: "4.5" }, marks)).toEqual([
      { label: "1.234", values: { result: "1.234" } },
      { label: "1,234", values: { result: "1234" } },
    ]);
  });
  it("has nothing to pick for a number that is one, or for words", () => {
    expect(numberPicks("result", { result: "0,125" }, marks)).toEqual([]);
    expect(numberPicks("result", { result: "139" }, marks)).toEqual([]);
    expect(numberPicks("rangeText", { rangeText: "1.234" }, marks)).toEqual([]);
  });
});

describe("isLabHere", () => {
  it("knows a test the entry holds by its key, not its letters' case", () => {
    expect(isLabHere({ name: " glucose " }, [STORED])).toBe(true);
    expect(isLabHere({ name: "Glucose, urine" }, [STORED])).toBe(false);
  });

  it("knows a value the group has for that test on that day, in any entry", () => {
    const onDays = labsOnDays([{ name: "Sodium", day: "2026-12-03" }]);
    expect(isLabHere({ name: "sodium", day: "2026-12-03" }, [], onDays)).toBe(true);
    expect(isLabHere({ name: "Sodium", day: "2026-12-04" }, [], onDays)).toBe(false);
    expect(isLabHere({ name: "Sodium" }, [], onDays)).toBe(false);
  });
});

describe("a report the entry was new and empty for as the review opened", () => {
  it("still gives the entry its day, though a value came into it since", () => {
    const entry = { isNew: true, results: [STORED], opened: [], day: "2026-12-20" };
    expect(
      planLabSave({ ticked: [{ values: SODIUM }], days: [SODIUM.day], entry, marks, words }),
    ).toMatchObject({ day: SODIUM.day, mineAdded: 1, mine: [STORED, { name: "Sodium" }] });
  });
});

describe("a test the scan knows with or without its accents", () => {
  it("is one test for the twin check, the entry's values and the group's", () => {
    expect(labScanKey("Ácido  úrico")).toBe(labScanKey("ACIDO URICO"));
    expect(labScanKey("Glucose, urine")).not.toBe(labScanKey("Glucose"));
    expect(isLabHere({ name: "ACIDO URICO" }, [{ name: "Ácido úrico", value: 5.1 }])).toBe(true);
    const onDays = labsOnDays([{ name: "Ácido úrico", day: "2026-12-03" }]);
    expect(isLabHere({ name: "Acido urico", day: "2026-12-03" }, [], onDays)).toBe(true);
  });
});

describe("a value that came into the entry while the review was open", () => {
  it("stops the save on the row of the same test, and one that was there as it opened doesn't", () => {
    const entry = { isNew: false, results: [{ name: "Sódium", value: 139 }], day: "2026-12-03" };
    const ticked = [{ values: CRP }, { values: SODIUM }];
    const days = [CRP.day];
    expect(planLabSave({ ticked, days, entry: { ...entry, opened: [] }, marks, words })).toEqual({
      failed: "here",
      row: 1,
    });
    // Known as it opened, the row said "already here" and the tick is the person's.
    expect(
      planLabSave({ ticked, days, entry: { ...entry, opened: entry.results }, marks, words }),
    ).toMatchObject({ mineAdded: 2 });
  });
});

describe("a date that reads two ways", () => {
  const asked = (printed: string, day?: string, page = 0, name = "Sodium") => ({
    reading: {
      values: { name, result: "139", dayAsked: `${printed}\n${page}`, ...(day && { day }) },
      unsure: ["day" as const],
    },
    source: `${name} 139`,
    doubt: "unsure" as const,
    byField: true as const,
  });
  const days = (rows: ReturnType<typeof labDaysAsked>) =>
    rows.map((row) => [row.reading.values.day, asksDay(row), row.doubt ?? null]);

  it("is two days only where both readings are days and differ", () => {
    expect(dayReadings("03/04/2026\n2")).toEqual({
      ways: [
        { way: "us", day: "2026-03-04" },
        { way: "dmy", day: "2026-04-03" },
      ],
      printed: "03/04/2026",
      page: "2",
    });
    const days = (one: string) => dayReadings(one)?.ways.map(({ day }) => day);
    expect(days("05.06.26\n0")).toEqual(["2026-05-06", "2026-06-05"]);
    // Two digits first that are no month may be the year.
    expect(days("26-01-09\n0")).toEqual(["2009-01-26", "2026-01-09"]);
    expect(days("25/12/26\n0")).toEqual(["2026-12-25", "2025-12-26"]);
    for (const one of ["13/04/2026\n0", "04/13/2026\n0", "03/03/2026\n0", "2026-03-04\n0", "", undefined])
      expect(dayReadings(one), String(one)).toBeNull();
  });

  it("no day still to come is a sample's: a row's day after the latest day is taken off and asked, and none is offered", () => {
    const sure = (values: Record<string, string>, unsure: "day"[] = []) => ({
      reading: { values: { name: "Sodium", result: "139", ...values }, unsure },
      source: "Sodium 139",
      ...(unsure.length && { doubt: "unsure" as const, byField: true as const }),
    });
    const [late, today, offered, kept] = labDaysAsked(
      [
        sure({ day: "2027-06-14" }),
        sure({ day: "2026-12-25" }),
        sure({ dayOffer: "2027-06-14\nNext visit 06/14/2027" }, ["day"]),
        sure({ dayOffer: "2026-10-02\nDate of Service: 10/02/2026" }, ["day"]),
      ],
      "2026-12-25",
    );
    expect(late).toMatchObject({ reading: { values: { name: "Sodium" }, unsure: ["day"] }, doubt: "unsure" });
    expect(late!.reading.values.day).toBeUndefined();
    expect(today).toMatchObject({ reading: { values: { day: "2026-12-25" }, unsure: [] } });
    expect(today!.doubt).toBeUndefined();
    expect(offered!.reading.values.dayOffer).toBeUndefined();
    expect(kept!.reading.values.dayOffer).toBe("2026-10-02\nDate of Service: 10/02/2026");
  });

  it("a row that asks has no day until it is answered: the one read month first is nobody's to judge by", () => {
    expect(days(labDaysAsked([asked("03/04/2026", "2026-03-04")], "2026-12-25"))).toEqual([
      [undefined, true, "unsure"],
    ]);
  });

  it("where one order alone leaves a page's asked dates in the past, they are read so: unasked, the day still in doubt", () => {
    // Read on 20 March: April 3 hasn't come. Nothing opens ticked on a day worked out.
    expect(days(labDaysAsked([asked("03/04/2026")], "2026-03-20"))).toEqual([
      ["2026-03-04", false, "unsure"],
    ]);
    // The one read month first is the one to come: the row takes the other.
    expect(days(labDaysAsked([asked("12/06/2026", "2026-12-06")], "2026-06-30"))).toEqual([
      ["2026-06-12", false, "unsure"],
    ]);
    // With both past, or both to come, it is asked.
    for (const latest of ["2026-12-25", "2026-01-01"])
      expect(days(labDaysAsked([asked("03/04/2026")], latest)), latest).toEqual([
        [undefined, true, "unsure"],
      ]);
  });

  // The reader set to break it: each date settled alone, two columns of one table landed on one day.
  it("a page's dates are written in one order: where neither order fits them all, every one is asked", () => {
    const columns = [
      asked("05/01/2026", "2026-05-01"),
      asked("01/05/2026", "2026-01-05"),
      asked("03/02/2026"),
    ];
    expect(days(labDaysAsked(columns, "2026-04-01"))).toEqual([
      [undefined, true, "unsure"],
      [undefined, true, "unsure"],
      [undefined, true, "unsure"],
    ]);
    // One order fits all three: read so.
    expect(
      labDaysAsked([asked("05/01/2026"), asked("06/01/2026"), asked("07/01/2026")], "2026-04-01").map(
        (row) => row.reading.values.day,
      ),
    ).toEqual(["2026-01-05", "2026-01-06", "2026-01-07"]);
    // Another page is another report for all anyone knows: its dates don't hold this page's back.
    expect(
      days(
        labDaysAsked([asked("03/04/2026", undefined, 0), asked("01/02/2026", undefined, 1)], "2026-03-20"),
      ),
    ).toEqual([
      ["2026-03-04", false, "unsure"],
      [undefined, true, "unsure"],
    ]);
  });

  it("never offers a day still to come where the other has been, and asks each date where an order can't be both's", () => {
    const { ways } = dayReadings("25/12/26\n0")!;
    expect(dayPicks(ways, "2026-12-01").map(({ day }) => day)).toEqual(["2025-12-26"]);
    expect(dayPicks(ways, "2026-12-31").map(({ day }) => day)).toEqual(["2025-12-26", "2026-12-25"]);
    expect(days(labDaysAsked([asked("25/12/26")], "2026-12-01"))).toEqual([["2025-12-26", false, "unsure"]]);
    // Only day first is an order for both, which proves nothing.
    expect(days(labDaysAsked([asked("26-01-09"), asked("03/04/26")], "2026-12-25"))).toEqual([
      [undefined, true, "unsure"],
      [undefined, true, "unsure"],
    ]);
  });

  it("a row whose own date can't be read is never saved on another day, and is offered none", () => {
    const past = { values: { name: "Potassium", result: "4.1", dayApart: "02/31/2026\n0" }, unsure: [] };
    const report = { values: { name: "Sodium", result: "139", day: "2026-03-09" }, unsure: [] };
    for (const isNew of [true, false])
      expect(
        planLabSave({
          ticked: [report, past],
          days: ["2026-03-09"],
          entry: { isNew, results: [], day: "2026-03-09" },
          marks,
          words,
        }),
      ).toEqual({ failed: "no day", row: 1 });
    const rows = [
      { reading: { values: report.values, unsure: [] }, source: "" },
      { reading: { values: past.values, unsure: ["day" as const] }, source: "", doubt: "past" as const },
    ];
    expect(offeredDay(rows, false)).toEqual({ day: "2026-03-09" });
    expect(offeredDay(rows.slice(1), false)).toBeUndefined();
  });

  it("a row that asks nothing is left as it is", () => {
    const plain = {
      reading: { values: { name: "Sodium", day: "2026-03-04" }, unsure: [] },
      source: "Sodium",
    };
    expect(labDaysAsked([plain], "2026-03-20")).toEqual([plain]);
  });

  it("a page that asks about a date, or follows one that does, is never joined to the report as more of it", () => {
    const scan = (...found: { reading: { values: Record<string, string>; unsure: "day"[] } }[]) => ({
      readings: [{ kind: "labResults", rows: "many", found }],
    });
    const plain = (day?: string) => ({
      reading: { values: { name: "Sodium", ...(day && { day }) }, unsure: [] },
    });
    const asks = asked("03/04/2026");
    expect(labReportGrows(scan(plain("2026-03-04")), scan(plain()))).toBe(true);
    expect(labReportGrows(scan(plain("2026-03-04")), scan(plain("2026-03-04")))).toBe(true);
    expect(labReportGrows(scan(plain("2026-03-04")), scan(plain("2026-03-09")))).toBe(false);
    expect(labReportGrows(scan(asks), scan(plain()))).toBe(false);
    expect(labReportGrows(scan(plain("2026-03-04")), scan(asks))).toBe(false);
  });

  it("a ticked row whose date is still asked about stops the save, on a stored entry too", () => {
    const stored = { isNew: false, results: [STORED], day: "2026-03-09" };
    const row = {
      values: { name: "Sodium", result: "139", dayAsked: "03/04/2026\n0" },
      unsure: ["day" as const],
    };
    expect(planLabSave({ ticked: [row], days: [], entry: stored, marks, words })).toEqual({
      failed: "no day",
      row: 0,
    });
    // Answered, it is saved.
    const answered = { values: { ...row.values, day: "2026-03-04" }, unsure: [] };
    expect(
      planLabSave({ ticked: [answered], days: ["2026-03-04"], entry: stored, marks, words }),
    ).toMatchObject({
      added: 1,
    });
  });
});

describe("offeredDay", () => {
  const row = (
    name: string,
    values: Partial<Record<LabKey, string>> = {},
    doubt?: "unsure" | "past",
  ): ScanRow<LabKey> => ({
    reading: { values: { name, result: "1", ...values }, unsure: values.day ? [] : ["day"] },
    source: name,
    ...(doubt && { doubt }),
  });

  it("offers the one date an undated page prints, where every undated row has the same", () => {
    const found = [
      row("Sodium", { dayOffer: "2026-04-11\nVisit date: 04/11/2026" }),
      row("Potassium", { dayOffer: "2026-04-11\nVisit date: 04/11/2026" }),
    ];
    expect(offeredDay(found, false)).toEqual({ day: "2026-04-11", printed: "Visit date: 04/11/2026" });
    // Two pages with a date each: nobody's to pick.
    expect(
      offeredDay([found[0]!, row("Potassium", { dayOffer: "2026-04-12\nVisit date: 04/12/2026" })], false),
    ).toBeUndefined();
    expect(offeredDay([found[0]!, row("Potassium")], false)).toBeUndefined();
  });

  it("offers nothing where the undated rows' page prints several dates, a dated page's day neither", () => {
    const found = [row("Sodium", { day: "2026-04-11" }), row("Potassium", { dayOffer: "none" })];
    expect(offeredDay(found, false)).toBeUndefined();
    // With no date of its own on the undated page, the dated rows' day is offered, as before.
    expect(offeredDay([found[0]!, row("Potassium")], false)).toEqual({ day: "2026-04-11" });
    // And never beside a date still asked about.
    expect(offeredDay([found[0]!, row("Potassium")], true)).toBeUndefined();
  });

  it("offers a page's own date beside dated rows only where it is their day too", () => {
    const dated = row("Sodium", { day: "2026-04-11" });
    expect(
      offeredDay([dated, row("Potassium", { dayOffer: "2026-04-11\nVisit date: 04/11/2026" })], false),
    ).toEqual({
      day: "2026-04-11",
      printed: "Visit date: 04/11/2026",
    });
    expect(
      offeredDay([dated, row("Potassium", { dayOffer: "2026-04-12\nVisit date: 04/12/2026" })], false),
    ).toBeUndefined();
  });
});

describe("a scanned number set right by hand (B-3687)", () => {
  const CALCIUM = {
    name: "Calcio",
    result: "2,350",
    low: "2,150",
    high: "2,550",
    unit: "mmol/L",
    resultIs: "2,350\n2350",
    lowIs: "2,150\n2150",
    highIs: "2,550\n2550",
  };
  const review = (locale: string) => {
    const marks = numberMarks(locale);
    const rules = {
      name: "name" as const,
      isHere: () => false as const,
      same: () => "",
      edited: (values: Partial<Record<LabKey, string>>, key: LabKey) => labEdited(values, key, marks),
    };
    let rows = reviewRows<LabKey>(
      [{ reading: { values: CALCIUM, unsure: [] }, source: "Calcio 2,350 (2,150 - 2,550)" }],
      rules,
    );
    return {
      row: () => rows[0]!,
      edit: (key: LabKey, typed: string) => (rows = editRow(rows, 0, key, typed, rules)),
      save: () =>
        planLabSave({
          ticked: rows,
          days: [],
          entry: { isNew: false, results: [] },
          marks,
          words,
        }),
    };
  };

  it("typed with the page's thousands mark as a decimal's, both ends of the range are asked about", () => {
    const { row, edit, save } = review("de-DE");
    expect(row().ticked).toBe(true);
    edit("result", "2,4");
    expect(row()).toMatchObject({ ticked: false, doubt: "unsure", byField: true, unsure: ["low", "high"] });
    expect(save()).toEqual({ failed: "two ways", row: 0 });
    // The page's own words typed again are read as this device reads them: asked about too.
    edit("result", "2,350");
    expect([...row().unsure].sort()).toEqual(["high", "low", "result"]);
  });

  it("the same words typed at once after the scan's are the person's, never the reader's number again", () => {
    expect(labEdited({ ...CALCIUM, low: "150", high: "250" }, "result", numberMarks("de-DE"))).toEqual({
      values: {
        name: "Calcio",
        result: "2,350",
        low: "150",
        high: "250",
        unit: "mmol/L",
        lowIs: "2,150\n2150",
        highIs: "2,550\n2550",
      },
      unsure: ["result"],
    });
  });

  it("in the page's own form nothing is asked, and the range stays as it was understood", () => {
    const { row, edit, save } = review("en-US");
    for (const typed of ["2,400", "2400"]) {
      edit("result", typed);
      expect(row(), typed).toMatchObject({ ticked: true, unsure: [], values: { lowIs: "2,150\n2150" } });
    }
    expect(save()).toMatchObject({ mine: [{ name: "Calcio", value: 2400, low: 2150, high: 2550 }] });
  });

  it("an edit of its name or its unit says nothing of the numbers", () => {
    const { row, edit } = review("de-DE");
    edit("unit", "mg/dL");
    edit("name", "Calcio total");
    expect(row()).toMatchObject({
      ticked: true,
      values: { resultIs: CALCIUM.resultIs, lowIs: CALCIUM.lowIs, highIs: CALCIUM.highIs },
    });
  });
});
