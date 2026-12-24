import { describe, expect, it } from "vitest";
import { at, LAB_PAGES } from "./labPages.fixture";
import { labDaySaid, readLabReport as readAsIs } from "./labRules";
import { dayAside } from "./labScore";
import { typed } from "./pages.fixture";
import { level } from "./scanText";

// Read with the day's proof set aside (`dayAside`): these pages are about what a row holds. Whether a day is
// proved is asked of `readAsIs`.
const readLabReport = (text: Parameters<typeof readAsIs>[0]) => dayAside(readAsIs(text));

// A row opens ticked only when nothing on its printed lines was left unread, and each value is one by its
// shape. These are the pages a ticked row once came out wrong on: every row a person would save without a look
// is written down, so a wrong one shows.

type Values = Partial<Record<string, string>>;
const said = (v: Values) =>
  [v.name, v.result, v.unit, v.low && `${v.low}-${v.high}`, v.rangeText, v.flag, v.day]
    .filter(Boolean)
    .join(" ");
/** The rows that open ticked, each in a line. */
const sure = (...lines: string[]) =>
  readLabReport({ lines: typed(...lines), barcodes: [] })
    .filter((row) => !row.doubt)
    .map((row) => said(row.reading.values));

/** As a PDF gives them: each cell at its column's place, each line on its page. */
const sheet = (page: number, ...lines: string[]) =>
  lines.flatMap((line, y) =>
    line.split("|").map((cell, x) => ({ ...at([0, 260, 360, 460][x]!, y, cell.trim()), page })),
  );

describe("a row is sure only when nothing on its lines went unread", () => {
  it("a value over its name, a range over its name, a column at a time: the blocks are out of step, none sure", () => {
    expect(
      sure(
        "131 mmol/L",
        "Sodium",
        "Range: 135-145",
        "4.1 mmol/L",
        "Potassium",
        "Range: 3.5-5.1",
        "101 mmol/L",
        "Chloride",
        "Range: 98-107",
      ),
    ).toEqual([]);
    expect(
      sure("Sodium", "Potassium", "Chloride", "140", "4.1", "101", "135-145", "3.5-5.1", "98-107"),
    ).toEqual([]);
    expect(
      sure(
        "Normal range: 135-145",
        "Sodium",
        "140 mmol/L",
        "Normal range: 3.5-5.1",
        "Potassium",
        "4.1 mmol/L",
        "Normal range: 98-107",
        "Chloride",
        "101 mmol/L",
      ),
    ).toEqual([]);
  });

  it("a column of each row's own date: no row takes another row's day for sure", () => {
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range\tCollected",
        "Sodium\t140\tmmol/L\t135-145\t12/01/2026",
        "Potassium\t4.1\tmmol/L\t3.5-5.1\t09/02/2026",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Date\tTest\tResult\tUnits\tReference Range",
        "12/01/2026\tSodium\t140\tmmol/L\t135-145",
        "09/02/2026\tSodium\t138\tmmol/L\t135-145",
      ),
    ).toEqual([]);
  });

  it("a date that is another day's (the next test, the last one, a policy's) is never the report's day", () => {
    expect(
      sure(
        "Next test date: 12/10/2026",
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(
      sure(
        "Last collected 01/05/2025",
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(
      sure(
        "Policy revised January 5, 2019",
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(
      sure(
        "Medicare effective 01/01/2020",
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(
      sure(
        "Collected: 12/01/2026",
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
        "Next collection date: 03/01/2027",
        "Test\tResult\tUnits\tReference Range",
        "Potassium\t4.1\tmmol/L\t3.5-5.1",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145 2026-12-01", "Potassium 4.1 mmol/L 3.5-5.1 2026-12-01"]);
  });

  it("a page whose own dates show the day comes first is read day first throughout", () => {
    expect(sure("Test\t25/11/2026\t03/12/2026\tUnits\tRange", "Sodium\t140\t138\tmmol/L\t135-145")).toEqual([
      "Sodium 140 mmol/L 135-145 2026-11-25",
      "Sodium 138 mmol/L 135-145 2026-12-03",
    ]);
  });

  it("words or a second number left in a cell, and cells that say two things, leave the row for a look", () => {
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Glucose\t92 (110)\tmg/dL\t70-99",
        "Urea\t18 (prev 20)\tmg/dL\t7-25",
        "Potassium\t5.1 hemolyzed\tmmol/L\t3.5-5.1",
        "Calcium\t7.1 corrected\tmg/dL\t8.5-10.2",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Test\tResult\tReference Range",
        "Glucose\t92 fasting\t70-99",
        "Sodium\t140 mmol/L (136)\t135-145",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range\tFlag",
        "Potassium\t5.1 mmol/L\tmg/dL\t3.5-5.1\t",
        "Glucose\t5.1 mmol/L\t\t70-99 mg/dL\t",
        "Urea\t92 H\tmg/dL\t70-99\tL",
        "Sodium\t140 L\tmmol/L\t135-145\tN",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\t135-145",
        "WBC\t7.1\t4-11\tH",
        "Chloride\t101 98-107",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Hemoglobin\t13\tg/dL\t12.0-15.5 13.0-17.0",
        "Glucose\t92\tmg/dL\t70-99 fasting",
        "Potassium\t4\tmmol/L\t3.5 -",
        "5.1",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range\tComment",
        "Glucose\t92\tmg/dL\t70-99\tHemolyzed, do not use",
        "Sodium\t150\tmmol/L\t135-145\tHigh",
      ),
    ).toEqual([]);
  });

  it("a Result column beside a date's keeps this report's value, and a flag's column a date leaves its rows for a look", () => {
    expect(sure("Test\tResult\t09/02/2026\tUnits\tRange", "Sodium\t140\t138\tmmol/L\t135-145")).toEqual([
      "Sodium 140 mmol/L 135-145",
      "Sodium 138 mmol/L 135-145 2026-09-02",
    ]);
    expect(
      sure(
        "Test\t12/01/2026\tFlag\t09/02/2026\tFlag\tUnits\tRange",
        "Sodium\t150\tH\t138\t\tmmol/L\t135-145",
      ),
    ).toEqual([]);
  });

  it("a lab's table ends at another table's header, and a row that shows nothing of a lab's is for a look", () => {
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
        "Medication\tDose\tFrequency",
        "Metformin\t500 mg\ttwice daily",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135-145",
        "Tetanus\t2024",
        "Next visit\t2 weeks",
        "Room\t204",
        "Diabetes\t>125",
        "Prior\t138\tmmol/L",
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145"]);
  });

  it("a test not back yet is no value", () => {
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Sodium\tPending\tmmol/L\t135-145",
        "Potassium\tTNP",
        "Chloride\tCancelled",
        "Calcium\tSee note",
      ),
    ).toEqual([]);
  });

  it("a name that may run on under its row, or over two lines of a block, is for a look", () => {
    expect(
      sure(
        "Test\tResult\tUnits\tReference Range",
        "Hepatitis B Surface\t12\tmIU/mL\t>10",
        "Antibody",
        "Glomerular Filtration\t80\tmL/min\t>60",
        "Rate, Estimated",
        "Vitamin D\t32\tng/mL\t30-100",
        "hemolyzed sample",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Vitamin D,",
        "25-Hydroxy",
        "32 ng/mL",
        "Normal range: 30-100",
        "Hepatitis B",
        "surface antibody",
        "32 mIU/mL",
        "Normal range: >10",
      ),
    ).toEqual([]);
  });

  it("words after a value on a line or in a block are no unit, and a block's line nobody took leaves it for a look", () => {
    expect(
      sure(
        "Sodium 140 mmol/L 135-145 Final",
        "Iron 80 ug/dL 60-170 N",
        "Calcium 9.1 mg/dL 8.5-10.2 hemolyzed",
        "Chloride 140 (138) mmol/L 135-145",
        "Urea 15 mg/dL 7-20 7-25",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Sodium",
        "Your value: 140 (138) mmol/L",
        "Normal range: 135-145",
        "Potassium",
        "4.1 mmol/L hemolyzed",
        "Normal range: 3.5-5.1",
        "Chloride",
        "Your value: 101 mmol/L repeat",
        "Normal range: 98-107",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Sodium",
        "150 mmol/L",
        "Normal range: 135-145",
        "Flag: High, repeat needed",
        "Potassium",
        "4.1 mmol/L",
        "Units: mEq/L",
        "Normal range: 3.5-5.1",
        "Chloride",
        "101 mmol/L",
        "138",
        "Normal range: 98-107",
        "Calcium",
        "9.1 mg/dL",
        "Normal range: 8.5-10.2",
        "Status: corrected",
      ),
    ).toEqual([]);
    expect(
      sure(
        "Date\tSodium (mmol/L)\tPotassium (mmol/L)",
        "09/02/2026\t138 corrected\t4.2 (4.9)",
        "09/03/2026 repeat\t139\t4.1",
      ),
    ).toEqual([]);
  });

  it("a Spanish page's 250.000 is for a look: the app's own marks would read 250", () => {
    expect(
      sure(
        "Prueba\tResultado\tUnidades\tValores de referencia",
        "Plaquetas\t250.000\t/uL\t150.000 - 400.000",
      ),
    ).toEqual([]);
  });
  it("a past result has its own mark, and a value read badly in one names its field", () => {
    const rows = readLabReport({
      lines: typed(
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t139\tmmol/L\t135 - 145",
        "Result History",
        "Sodium",
        "Reference range: 135 - 145 mmol/L",
        "09/02/2026 138 mmol/L",
        "06/17/2026 141 mmol/L repeat",
      ),
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.result, row.doubt ?? null, row.reading.unsure])).toEqual([
      ["139", null, []],
      ["138", "past", []],
      ["141", "past", ["unit"]],
    ]);
  });

  it("a date holds for its own page: a second page that names only another kind of date proves none, for a look", () => {
    const head = "Test | Result | Units | Reference Range";
    const rows = readAsIs({
      // Turned level, as the PDF reader hands pages over: each wholly under the one before.
      lines: level([
        ...sheet(
          0,
          "Collected: December 3, 2026",
          head,
          "Sodium | 139 | mmol/L | 135 - 145",
          "Calcium | 9.4 | mg/dL | 8.6 - 10.2",
          "Page 1 of 3",
        ),
        ...sheet(
          1,
          "Report date: December 4, 2026",
          head,
          "Potassium | 4.1 | mmol/L | 3.5 - 5.1",
          "Glucose | 92 | mg/dL | 70 - 99",
          "Page 2 of 3",
        ),
        ...sheet(
          2,
          head,
          "Chloride | 101 | mmol/L | 98 - 107",
          "Albumin | 4.2 | g/dL | 3.5 - 5.0",
          "Page 3 of 3",
        ),
      ]),
      barcodes: [],
    });
    expect(rows.map((row) => [said(row.reading.values), row.doubt ?? null, row.reading.unsure])).toEqual([
      ["Sodium 139 mmol/L 135-145 2026-12-03", null, []],
      ["Calcium 9.4 mg/dL 8.6-10.2 2026-12-03", null, []],
      // Whether page 2 is the same report, reported a day later, or another: nothing says.
      ["Potassium 4.1 mmol/L 3.5-5.1", "unsure", ["day"]],
      ["Glucose 92 mg/dL 70-99", "unsure", ["day"]],
      // A page with no date goes on from the page before it.
      ["Chloride 101 mmol/L 98-107", "unsure", ["day"]],
      ["Albumin 4.2 g/dL 3.5-5.0", "unsure", ["day"]],
    ]);
  });

  it("a page with no date goes on from the nearest dated page before it, whatever kind of date that page has (B-3630)", () => {
    const head = "Test | Result | Units | Reference Range";
    const rows = readLabReport({
      lines: level([
        ...sheet(0, "Lipids December 1, 2026", head, "Cholesterol | 180 | mg/dL | 125 - 200", "Page 1 of 3"),
        ...sheet(1, "Collected: December 2, 2026", head, "Sodium | 139 | mmol/L | 135 - 145", "Page 2 of 3"),
        ...sheet(2, head, "Chloride | 101 | mmol/L | 98 - 107", "Page 3 of 3"),
      ]),
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.name, row.reading.values.day])).toEqual([
      // A heading's date proves no day.
      ["Cholesterol", undefined],
      ["Sodium", "2026-12-02"],
      ["Chloride", "2026-12-02"],
    ]);
  });

  it("an English report keeps its month-first dates beside a Spanish report in the same file (B-3631)", () => {
    const english = sheet(
      0,
      "Collected: 12/03/2026",
      "Test | Result | Units | Reference Range",
      "Sodium | 139 | mmol/L | 135 - 145",
      "Page 1 of 2",
    );
    const spanish = sheet(
      1,
      "Fecha de toma: 4 de diciembre de 2026",
      "Prueba | Resultado | Unidades | Valores de referencia",
      "Potasio | 4.1 | mmol/L | 3.5 - 5.1",
      "Página 2 de 2",
    );
    const days = (lines: ReturnType<typeof sheet>) =>
      readLabReport({ lines: level(lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        row.reading.values.day,
      ]);
    // Alone, and beside the other: the same day.
    expect(days(english)).toEqual([["Sodium", "2026-12-03"]]);
    expect(days([...english, ...spanish])).toEqual([
      ["Sodium", "2026-12-03"],
      ["Potasio", "2026-12-04"],
    ]);
  });

  const HEAD = "Test\tResult\tFlag\tUnits\tReference Range";
  const readWith = (reader: typeof readAsIs, lines: string[]) =>
    reader({ lines: typed(...lines), barcodes: [] }).map((row) => ({
      ...row.reading.values,
      doubt: row.doubt ?? null,
      unsure: row.reading.unsure,
    }));
  const read = (...lines: string[]) => readWith(readLabReport, lines);
  /** With the day's own doubt kept. */
  const readDay = (...lines: string[]) => readWith(readAsIs, lines);

  it("collected, received and reported on one line: the collected date by its own label", () => {
    expect(
      read(
        "Collected: 12/01/2026 08:15 Received: 12/01/2026 10:02 Reported: 12/02/2026 14:30",
        HEAD,
        "Sodium\t139\t\tmmol/L\t135 - 145",
      ),
    ).toMatchObject([{ name: "Sodium", day: "2026-12-01", doubt: null }]);
  });

  it("a named date whose order can't be told gives no day, and then no row ticks: the date is for a look", () => {
    // The page's own dates show both orders, so 03/04 is March or April.
    const rows = readDay(
      "Collected: 03/04/2026",
      "Printed 25/12/2026",
      "Faxed 12/26/2026",
      HEAD,
      "Sodium\t139\t\tmmol/L\t135 - 145",
    );
    expect(rows).toMatchObject([{ name: "Sodium", doubt: "unsure", unsure: ["day"] }]);
    expect(rows[0]).not.toHaveProperty("day");
    // A page that names no date at all proves none either.
    expect(readDay(HEAD, "Sodium\t139\t\tmmol/L\t135 - 145")).toMatchObject([
      { name: "Sodium", doubt: "unsure", unsure: ["day"] },
    ]);
  });

  it("a fax's three stamps on one line, short forms with no colon: the collected stamp's date is the day", () => {
    const rows = read(
      "FAX 555-0100 TO 555-0199 P 2/3",
      "RE: MADEUP, PAT  DOB 1950-02-03  SPEC 00-0000",
      "COLL 2026-12-01 0815    RECD 2026-12-01 1002    REPT 2026-12-02",
      "SODIUM ............ 131mmol/L [135-145] L",
      "POTASSIUM ......... 4.1mmol/L [3.5-5.1]",
    );
    expect(rows.map((row) => [row.name, row.result, row.day, row.doubt])).toEqual([
      ["SODIUM", "131", "2026-12-01", null],
      ["POTASSIUM", "4.1", "2026-12-01", null],
    ]);
  });

  it("several dates on a line that nothing names: no day, and no row ticks", () => {
    const rows = readDay(
      "QZXA 2026-12-01 0815    QZXB 2026-12-01 1002    QZXC 2026-12-02",
      "SODIUM ............ 131mmol/L [135-145] L",
      "POTASSIUM ......... 4.1mmol/L [3.5-5.1]",
    );
    expect(rows.map((row) => [row.name, row.day ?? null, row.doubt, row.unsure])).toEqual([
      ["SODIUM", null, "unsure", ["day"]],
      ["POTASSIUM", null, "unsure", ["day"]],
    ]);
  });

  it("a Spanish table with dates across: a cell's A is what the legend under the table says", () => {
    const rows = read(
      "Prueba\t01-dic-2026\t02-sep-2026",
      "Sodio\t150 A\t139",
      "Potasio\t4,1\t5,9 A",
      "A = Alterado",
    );
    expect(rows.map((row) => [row.name, row.result, row.flag ?? null, row.day])).toEqual([
      ["Sodio", "150", "abnormal", "2026-12-01"],
      ["Sodio", "139", null, "2026-09-02"],
      ["Potasio", "4,1", null, "2026-12-01"],
      ["Potasio", "5,9", "abnormal", "2026-09-02"],
    ]);
  });

  it("a unit cut short of the unit the page's other rows print whole is for a look", () => {
    const rows = read(
      "Test\tResult\tUnits\tReference Range",
      "WBC\t7.2\tx10E3/uL\t4.0 - 11.0",
      "Platelets\t250\tx10E3/uL\t150 - 400",
      "Neutrophils\t4.1\tx10E3/u\t1.5 - 7.8",
      "Lymphocytes\t2.0\tx10E3/uL\t1.0 - 4.8",
    );
    expect(rows.map((row) => [row.name, row.doubt, row.unsure])).toEqual([
      ["WBC", null, []],
      ["Platelets", null, []],
      ["Neutrophils", "unsure", ["unit"]],
      ["Lymphocytes", null, []],
    ]);
  });

  it("a flag's letter means what the page's own legend says", () => {
    expect(
      read(HEAD, "Sodium\t131\tH\tmmol/L\t135 - 145", "Potassium\t4.1\t\tmmol/L\t3.5 - 5.1", "H = Abnormal"),
    ).toMatchObject([{ name: "Sodium", flag: "abnormal" }, { name: "Potassium" }]);
    // A Spanish page's A is alto, unless the page says otherwise.
    const spanish = "Prueba\tResultado\tIndicador\tUnidades\tValores de referencia";
    expect(read(spanish, "Sodio\t150\tA\tmmol/L\t135 - 145")).toMatchObject([{ flag: "high" }]);
    expect(
      read(spanish, "Sodio\t150\tA\tmmol/L\t135 - 145", "Indicadores: A = Anormal, C = Crítico"),
    ).toMatchObject([{ flag: "abnormal" }]);
    expect(read(HEAD, "Sodium\t131\tL\tmmol/L\t135 - 145", "L = Low, H = High")).toMatchObject([
      { flag: "low" },
    ]);
  });

  it("a name the reader gave in two pieces is joined when that is a test's name, and is for a look when not", () => {
    const rows = readLabReport({
      lines: level([
        ...sheet(0, "Test | Result | Units | Reference Range", "Sodium | 139 | mmol/L | 135 - 145"),
        // Two pieces in the name's column, as a reader splits a word.
        at(0, 2, "Hemo"),
        at(60, 2, "globin"),
        at(260, 2, "13.9"),
        at(360, 2, "g/dL"),
        at(460, 2, "12.0 - 15.5"),
        at(0, 3, "Zeta"),
        at(60, 3, "quin"),
        at(260, 3, "4.1"),
        at(360, 3, "mg/dL"),
        at(460, 3, "3.5 - 5.1"),
      ]),
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.name, row.doubt ?? null, row.reading.unsure])).toEqual([
      ["Sodium", null, []],
      ["Hemoglobin", null, []],
      ["Zeta quin", "unsure", ["name"]],
    ]);
  });

  it("unflagged and beyond twice its range's top or under half its bottom, a value is for a look; so is a cut unit", () => {
    expect(
      read(
        HEAD,
        "Potassium\t41\t\tmmol/L\t3.5 - 5.1",
        "Calcium\t0.94\t\tmg/dL\t8.6 - 10.2",
        // Its point back, it would still be over its range: a doubt all the same.
        "Neutrophils\t87\t\tx10E3/uL\t1.5 - 7.8",
        "Sodium\t139\t\tmmol/\t135 - 145",
        // Flagged, the page itself says it is out of range: only far further out is it doubted, or when the
        // flag says the other side. A value a little outside is the page's own.
        "Glucose\t310\tH\tmg/dL\t70 - 99",
        "Triglycerides\t1100\tH\tmg/dL\t40 - 150",
        "Ferritin\t450\tL\tng/mL\t30 - 400",
        "Chloride\t110\t\tmmol/L\t98 - 107",
      ).map((row) => [row.name, row.doubt, row.unsure]),
    ).toEqual([
      ["Potassium", "unsure", ["result"]],
      ["Calcium", "unsure", ["result"]],
      ["Neutrophils", "unsure", ["result"]],
      ["Sodium", "unsure", ["unit"]],
      ["Glucose", null, []],
      ["Triglycerides", "unsure", ["result"]],
      ["Ferritin", "unsure", ["result"]],
      // Unflagged and a little outside: the value isn't doubted, the missing flag is (a row against itself).
      ["Chloride", "unsure", ["flag"]],
    ]);
  });

  it("a report's own two dates stay sure, and another date of another day under rows already read proves no day", () => {
    const days = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        row.reading.values.day ?? null,
        row.doubt ?? null,
        row.reading.unsure,
      ]);
    const TABLE = "Test\tResult\tUnits\tReference Range";
    expect(
      days(
        "Collected: December 3, 2026",
        "Reported: December 4, 2026",
        TABLE,
        "Sodium\t139\tmmol/L\t135 - 145",
        "Printed for the family",
        "Report date: December 9, 2026",
        TABLE,
        "Potassium\t4.1\tmmol/L\t3.5 - 5.1",
      ),
    ).toEqual([
      ["Sodium", "2026-12-03", null, []],
      // Another report may have begun under the first: nothing tells the two apart.
      ["Potassium", null, "unsure", ["day"]],
    ]);
  });

  it("a page's 1,234 that isn't Spanish is for a look: an app set to a decimal comma would read 1.234", () => {
    const rows = readLabReport({
      lines: typed("Test\tResult\tUnits\tReference Range", "Platelets\t1,234\t/uL\t1,000 - 4,000"),
      barcodes: [],
    });
    expect(rows.map((row) => [row.doubt, row.byField, row.reading.unsure])).toEqual([
      ["unsure", true, ["low", "high", "result"]],
    ]);
  });

  // A test a page: all of them in one ran past a slow machine's five seconds.
  it.each(LAB_PAGES.map((page) => [page.id, page] as const))(
    "a made-up word in any place of the fitted page %s never leaves a row ticked that the page doesn't have",
    (_, page) => {
      const key = (v: Values, name = v.name) =>
        [name, v.result, v.unit, v.low, v.high, v.rangeText, v.flag].map((one) => one ?? "").join("|");
      const bad: string[] = [];
      const read = (lines: typeof page.lines) => readLabReport({ lines, barcodes: [] });
      const has = new Set(read(page.lines).map((row) => key(row.reading.values)));
      page.lines.forEach((line, at) => {
        const words = line.text.split(/(\s+)/);
        for (let slot = 0; slot < words.length; slot += 2) {
          const text = [...words.slice(0, slot + 1), " qzx", ...words.slice(slot + 1)].join("");
          for (const row of read(page.lines.map((one, i) => (i === at ? { ...one, text } : one)))) {
            if (row.doubt) continue;
            const values = row.reading.values;
            // The word may stand in a name, where the person reads it; the row is otherwise the page's own.
            const named = (values.name ?? "").replace(/\s*qzx\s*/g, " ").trim();
            const own = has.has(key(values)) && !row.source.includes("qzx");
            if (!own && !(/qzx/.test(values.name ?? "") && has.has(key(values, named))))
              bad.push(`${page.id}: ${JSON.stringify(text)} gave ${said(values)}`);
          }
        }
      });
      expect(bad).toEqual([]);
    },
  );
});

// A row ticks only on what is proved: its day by a label for when the sample was taken, its flag by a mark
// whose meaning is known, its value and unit by fitting the page they stand on.
describe("a row ticks only on what is proved", () => {
  const read = (lines: Parameters<typeof readAsIs>[0]["lines"]) =>
    readAsIs({ lines, barcodes: [] }).map((row) => ({
      ...row.reading.values,
      doubt: row.doubt ?? null,
      unsure: row.reading.unsure,
    }));
  const pasted = (...lines: string[]) => read(typed(...lines));
  const placed = (...lines: string[]) => read(level(sheet(0, ...lines)));
  const TABLE = "Test|Result|Units|Reference Range";
  const HEAD = "Test\tResult\tFlag\tUnits\tReference Range";
  const days = (rows: ReturnType<typeof read>) =>
    rows.map((row) => [row.name, row.day ?? null, row.doubt, row.unsure]);

  it("a bare old date beside a person's name is never the day; unlabelled dates prove none, so no row ticks", () => {
    expect(
      days(
        placed(
          "MADEUP, PAT | 03.02.1950",
          "01 Dec 2026 08:15 | 01 Dec 2026 10:02 | 02 Dec 2026",
          TABLE,
          "Sodium | 139 | mmol/L | 135 - 145",
          "Potassium | 4.1 | mmol/L | 3.5 - 5.1",
        ),
      ),
    ).toEqual([
      ["Sodium", null, "unsure", ["day"]],
      ["Potassium", null, "unsure", ["day"]],
    ]);
  });

  it("a Spanish list: the born date is never the day, the extraction stamp's is", () => {
    const rows = pasted(
      "Laboratorio Inventado",
      "MADEUP, PAT · Nacido: 03/02/1950",
      "F. extr.: 01/12/2026 · F. inf.: 02/12/2026",
      "Sodio: 139 mmol/L (135 - 145)",
      "Potasio *: 5,9 mmol/L (3,5 - 5,1) >>",
      "Calcio: 8,1 mg/dL (8,6 - 10,2) <<",
      "* Enviado a laboratorio externo",
      ">> por encima del intervalo, << por debajo del intervalo",
    );
    expect(rows.map((row) => [row.name, row.result, row.flag ?? null, row.day ?? null])).toEqual([
      ["Sodio", "139", null, "2026-12-01"],
      ["Potasio", "5,9", "high", "2026-12-01"],
      ["Calcio", "8,1", "low", "2026-12-01"],
    ]);
  });

  it("a born date with no other date on the page: no day, and no row ticks", () => {
    expect(
      days(
        pasted(
          "MADEUP, PAT · Nacido: 03/02/1950",
          "Sodio: 139 mmol/L (135 - 145)",
          "Potasio: 4,1 mmol/L (3,5 - 5,1)",
        ),
      ),
    ).toEqual([
      ["Sodio", null, "unsure", ["day"]],
      ["Potasio", null, "unsure", ["day"]],
    ]);
  });

  it("short labels with stops on a photo: the collected one's date is the day, never the birth date's", () => {
    const rows = placed(
      "Coll. Dt 01-Dec-26 | Rpt Dt 02-Dec-26 | DOB 03-Feb-50",
      TABLE,
      "Sodium | 149 ^ | mmol/L | 135 - 145",
      "Calcium | 8.1 * | mg/dL | 8.6 - 10.2",
      "Chloride | 101 | mmol/L | 98 - 107",
      "^ = High   * = Low",
    );
    expect(rows.map((row) => [row.name, row.result, row.flag ?? null, row.day ?? null, row.doubt])).toEqual([
      ["Sodium", "149", "high", "2026-12-01", null],
      ["Calcium", "8.1", "low", "2026-12-01", null],
      ["Chloride", "101", null, "2026-12-01", null],
    ]);
  });

  it("a label the reader doesn't know beside the dates: no day, and no row ticks", () => {
    expect(
      days(
        placed(
          "Qzx. Dt 01-Dec-26 | Rpt Dt 02-Dec-26 | DOB 03-Feb-50",
          TABLE,
          "Sodium | 139 | mmol/L | 135 - 145",
        ),
      ),
    ).toEqual([["Sodium", null, "unsure", ["day"]]]);
  });

  it("only a reported date, a bare Date, or no date at all: no day is proved, and no row ticks", () => {
    for (const top of ["Reported: 12/02/2026", "Date: 12/02/2026", "Results"])
      expect(days(pasted(top, HEAD, "Sodium\t139\t\tmmol/L\t135 - 145"))).toEqual([
        ["Sodium", null, "unsure", ["day"]],
      ]);
  });

  it("two reports in one file: a page's own collected date is its rows' day, and a page with none takes the page before's only when it proves it is the same report", () => {
    const table = (name: string) => [TABLE, `${name} | 139 | mmol/L | 135 - 145`];
    const days = (...pages: string[][]) =>
      read(level(pages.flatMap((lines, at) => sheet(at, ...lines)))).map((row) => [
        row.name,
        row.day ?? null,
        row.doubt,
      ]);
    // Its own date, whatever the page before says.
    expect(
      days(["Collected: 25/03/2026", ...table("Sodium")], ["Collected: 04/03/2026", ...table("Potassium")]),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", "2026-03-04", null],
    ]);
    // No date and nothing that ties it to the page before: another report, for all the page says.
    expect(days(["Collected: 25/03/2026", ...table("Sodium")], table("Potassium"))).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", null, "unsure"],
    ]);
    // "Page 2 of 2" after "Page 1 of 2", or the same report number: the same report goes on.
    expect(
      days(
        ["Collected: 25/03/2026", ...table("Sodium"), "Page 1 of 2"],
        [...table("Potassium"), "Page 2 of 2"],
      ),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", "2026-03-25", null],
    ]);
    expect(
      days(
        ["Accession: MADEUP-0001", "Collected: 25/03/2026", ...table("Sodium")],
        ["Accession: MADEUP-0001", ...table("Potassium")],
      ),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", "2026-03-25", null],
    ]);
    // Another report's number: not the same report.
    expect(
      days(
        ["Accession: MADEUP-0001", "Collected: 25/03/2026", ...table("Sodium")],
        ["Accession: MADEUP-0002", ...table("Potassium")],
      ),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", null, "unsure"],
    ]);
  });

  it("a PDF's own lines (words and a page number, no places): each page keeps its own collected date, and an undated page takes none", () => {
    const paged = (...pages: string[][]) =>
      read(level(pages.flatMap((lines, page) => lines.map((text) => ({ text, page }))))).map((row) => [
        row.name,
        row.day ?? null,
        row.doubt,
      ]);
    const HEAD = "Test\tResult\tUnits\tReference range";
    const first = ["Collected: 25/03/2026", HEAD, "Sodium\t140\tmmol/L\t136 - 145"];
    const glucose = "Glucose\t95\tmg/dL\t70 - 99";
    for (const date of ["04/03/2026", "2026-03-04"])
      expect(paged(first, ["Other Example Lab", `Collected: ${date}`, HEAD, glucose])).toEqual([
        ["Sodium", "2026-03-25", null],
        ["Glucose", "2026-03-04", null],
      ]);
    expect(paged(first, ["Harbor Example Clinic", "Patient: Ada Quill", HEAD, glucose])).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Glucose", null, "unsure"],
    ]);
  });

  it("a legend explains its own page's marks, never another report's in the same file", () => {
    const page = (at: number, ...more: string[]) =>
      sheet(
        at,
        "Collected: 12/01/2026",
        TABLE,
        "Sodium | 149 | H | 135 - 145".replace(" | H |", " H | mmol/L |"),
        ...more,
      );
    const rows = read(level([...page(0, "H = Abnormal"), ...page(1)]));
    expect(rows.map((row) => [row.name, row.flag])).toEqual([
      ["Sodium", "abnormal"],
      ["Sodium", "high"],
    ]);
  });

  it("a day said for the rows no day was proved for: each takes it and loses that doubt, and no other", () => {
    const found = readAsIs({
      lines: typed(
        "Reported: 12/02/2026",
        HEAD,
        "Sodium\t139\t\tmmol/L\t135 - 145",
        "Potassium\t41\t\tmmol/L\t3.5 - 5.1",
      ),
      barcodes: [],
    });
    const rows = (said: typeof found) =>
      said.map((row) => [row.reading.values.day ?? null, row.doubt ?? null, row.reading.unsure]);
    expect(rows(found)).toEqual([
      [null, "unsure", ["day"]],
      [null, "unsure", ["day", "result"]],
    ]);
    expect(rows(labDaySaid(found, "2026-03-04"))).toEqual([
      ["2026-03-04", null, []],
      ["2026-03-04", "unsure", ["result"]],
    ]);
    expect(rows(labDaySaid(found))).toEqual([
      [null, null, []],
      [null, "unsure", ["result"]],
    ]);
  });

  it("a mark nobody explains is kept in doubt on the flag, never dropped and never guessed", () => {
    const rows = placed(
      "Collected: 12/01/2026",
      TABLE,
      "Sodium | 149 # | mmol/L | 135 - 145",
      "Chloride | 101 | mmol/L | 98 - 107",
    );
    expect(rows.map((row) => [row.name, row.result, row.doubt, row.unsure])).toEqual([
      ["Sodium", "149", "unsure", ["flag"]],
      ["Chloride", "101", null, []],
    ]);
  });

  it("a sign the legend says was sent to an outside lab is a note, never an abnormal flag; outside the range is one", () => {
    const flags = (sodium: string, legend: string) =>
      placed(
        "Collected: 12/01/2026",
        TABLE,
        `Sodium | ${sodium} ^ | mmol/L | 135 - 145`,
        "Chloride | 101 | mmol/L | 98 - 107",
        legend,
      ).map((row) => [row.name, row.flag ?? null, row.doubt]);
    expect(flags("140", "^ sent to an outside lab")).toEqual([
      ["Sodium", null, null],
      ["Chloride", null, null],
    ]);
    expect(flags("150", "^ outside the reference range")[0]).toEqual(["Sodium", "abnormal", null]);
    expect(flags("150", "^ fuera del rango de referencia")[0]).toEqual(["Sodium", "abnormal", null]);
  });

  it("a comma on a page of points is for a look, and a point on a page of commas", () => {
    expect(
      pasted(
        "Collected: 12/01/2026",
        HEAD,
        "Sodium\t139.2\t\tmmol/L\t135.0 - 145.0",
        "Creatinine\t1,08\t\tmg/dL\t0.60 - 1.20",
        "Calcium\t9.4\t\tmg/dL\t8.6 - 10.2",
      ).map((row) => [row.name, row.doubt, row.unsure]),
    ).toEqual([
      ["Sodium", null, []],
      ["Creatinine", "unsure", ["result"]],
      ["Calcium", null, []],
    ]);
    expect(
      pasted(
        "Fecha de toma: 01/12/2026",
        "Prueba\tResultado\tUnidades\tValores de referencia",
        "Sodio\t139,2\tmmol/L\t135,0 - 145,0",
        "Creatinina\t1.08\tmg/dL\t0,60 - 1,20",
        "Calcio\t9,4\tmg/dL\t8,6 - 10,2",
      ).map((row) => [row.name, row.doubt, row.unsure]),
    ).toEqual([
      ["Sodio", null, []],
      ["Creatinina", "unsure", ["result"]],
      ["Calcio", null, []],
    ]);
  });

  it("flagged or not, a value far outside its range is for a look, a comma range's too", () => {
    expect(
      pasted(
        "Fecha de toma: 01/12/2026",
        "Prueba\tResultado\tIndicador\tUnidades\tValores de referencia",
        "Hematocrito\t354\tB\t%\t36,0 - 46,0",
        "Sodio\t139\t\tmmol/L\t135 - 145",
        "Potasio\t5,9\tA\tmmol/L\t3,5 - 5,1",
      ).map((row) => [row.name, row.doubt, row.unsure]),
    ).toEqual([
      ["Hematocrito", "unsure", ["result"]],
      ["Sodio", null, []],
      ["Potasio", null, []],
    ]);
  });

  it("a unit one letter off the unit other rows print, and a name one letter off a known test, are for a look", () => {
    expect(
      pasted(
        "Collected: 12/01/2026",
        HEAD,
        "Ferritin\t88\t\tng/mL\t30 - 400",
        "Troponin\t0.01\t\tng/mI\t0.00 - 0.04",
        "Vitamin B12\t410\t\tpg/mL\t200 - 900",
        "Folate\t9.1\t\tng/mL\t3.0 - 20.0",
        "Potasium\t4.1\t\tmmol/L\t3.5 - 5.1",
        "Sodium\t139\t\tmmol/L\t135 - 145",
      ).map((row) => [row.name, row.doubt, row.unsure]),
    ).toEqual([
      ["Ferritin", null, []],
      ["Troponin", "unsure", ["unit"]],
      ["Vitamin B12", null, []],
      ["Folate", null, []],
      ["Potasium", "unsure", ["name"]],
      ["Sodium", null, []],
    ]);
  });
});

// A row is weighed against itself and against its page before it ticks: a flag its own range contradicts, a
// unit or a range the page's other rows have and it lacks, a mark the page's legend doesn't explain.
describe("a row against itself", () => {
  const read = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.flag ?? null,
      row.doubt ?? null,
      row.reading.unsure,
    ]);
  const DAY = "Collected: 12/01/2026";
  const HEAD = "Test\tResult\tFlag\tUnits\tReference Range";

  it("outside its range with no flag read, or flagged against its range: the flag is for a look", () => {
    expect(
      read(
        DAY,
        HEAD,
        "Sodium\t131\t\tmmol/L\t135 - 145",
        "Potassium\t4.1\t\tmmol/L\t3.5 - 5.1",
        "Chloride\t110\tH\tmmol/L\t98 - 107",
        "Calcium\t9.5\tH\tmg/dL\t8.5 - 10.5",
        "Iron\t80\tA\tug/dL\t60 - 170",
        "Ferritin\t20\tA\tng/mL\t30 - 400",
        "Glucose\t250\t\tmg/dL\t<200",
        "LDL\t90\t\tmg/dL\t<100",
        "HDL\t35\t\tmg/dL\t>40",
        "CRP\t<5\t\tmg/L\t<10",
        "Albumin\t3.5\t\tg/dL\t3.5 - 5.0",
      ),
    ).toEqual([
      ["Sodium", null, "unsure", ["flag"]],
      ["Potassium", null, null, []],
      ["Chloride", "high", null, []],
      ["Calcium", "high", "unsure", ["flag"]],
      ["Iron", "abnormal", "unsure", ["flag"]],
      ["Ferritin", "abnormal", null, []],
      ["Glucose", null, "unsure", ["flag"]],
      ["LDL", null, null, []],
      ["HDL", null, "unsure", ["flag"]],
      ["CRP", null, null, []],
      ["Albumin", null, null, []],
    ]);
  });

  it("a unit missing where the page's other rows have one is for a look, unless the test has none or its column is blank for it", () => {
    expect(
      read(
        DAY,
        "Test\tResult\tReference Range",
        "Sodium\t140 mmol/L\t135 - 145",
        "Chloride\t101 mmol/L\t98 - 107",
        "Potassium\t4.1\t3.5 - 5.1",
        "INR\t1.0\t0.8 - 1.2",
        "Hepatitis C antibody\tNegative\tNegative",
      ),
    ).toEqual([
      ["Sodium", null, null, []],
      ["Chloride", null, null, []],
      ["Potassium", null, "unsure", ["unit"]],
      ["INR", null, null, []],
      ["Hepatitis C antibody", null, null, []],
    ]);
    // A Units column that is blank for a test says the page gives it none.
    expect(
      read(
        DAY,
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135 - 145",
        "Urine pH\t6.0\t\t5.0 - 8.0",
        "INR\t1.0\t\t0.8 - 1.2",
        "Albumin\t4.0\t\t3.5 - 5.0",
      ).map(([name, , doubt]) => [name, doubt]),
    ).toEqual([
      ["Sodium", null],
      ["Urine pH", null],
      ["INR", null],
      ["Albumin", null],
    ]);
  });

  it("a range missing where the page's other rows have one is for a look", () => {
    expect(
      read(
        DAY,
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t140\tmmol/L\t135 - 145",
        "Potassium\t4.1\tmmol/L\t3.5 - 5.1",
        "Chloride\t101\tmmol/L\t",
        "Calcium\t9.5\tmg/dL\t8.5 - 10.5",
      ),
    ).toEqual([
      ["Sodium", null, null, []],
      ["Potassium", null, null, []],
      ["Chloride", null, "unsure", ["rangeText"]],
      ["Calcium", null, null, []],
    ]);
    // A page that prints no ranges asks for none.
    expect(
      read(DAY, "Test\tResult\tUnits", "Sodium\t140\tmmol/L", "Potassium\t4.1\tmmol/L").map(
        ([, , doubt]) => doubt,
      ),
    ).toEqual([null, null]);
  });

  it("a mark in the flag's place that the page's legend doesn't explain is for a look", () => {
    expect(
      read(
        DAY,
        HEAD,
        "Sodium\t131\tL\tmmol/L\t135 - 145",
        "Potassium\t5.9\tA\tmmol/L\t3.5 - 5.1",
        "Chloride\t110\t*\tmmol/L\t98 - 107",
        "Calcium\t9.5\t\tmg/dL\t8.5 - 10.5",
        "L = Low, H = High",
      ),
    ).toEqual([
      ["Sodium", "low", null, []],
      ["Potassium", null, "unsure", ["flag"]],
      // A legend of letters says nothing of signs: the star keeps its own meaning.
      ["Chloride", "abnormal", null, []],
      ["Calcium", null, null, []],
    ]);
    // And a legend of signs leaves out this one.
    expect(
      read(DAY, HEAD, "Sodium\t131\t*\tmmol/L\t135 - 145", "Potassium\t5.9\t!\tmmol/L\t3.5 - 5.1", "* = Low"),
    ).toEqual([
      ["Sodium", "low", null, []],
      ["Potassium", null, "unsure", ["flag"]],
    ]);
  });

  it("a mark of two signs is read whole, never as one sign: the legend's own for each", () => {
    expect(
      read(
        DAY,
        HEAD,
        "Sodium\t131\t*\tmmol/L\t135 - 145",
        "Potassium\t5.9\t**\tmmol/L\t3.5 - 5.1",
        "Chloride\t110\t++\tmmol/L\t98 - 107",
        "Calcium\t7.9\t--\tmg/dL\t8.5 - 10.5",
        "Glucose\t250\t(+)\tmg/dL\t70 - 99",
        "* = Low, ** = High",
        "++ above the range, -- below the range, (+) = High",
      ),
    ).toEqual([
      ["Sodium", "low", null, []],
      ["Potassium", "high", null, []],
      ["Chloride", "high", null, []],
      ["Calcium", "low", null, []],
      ["Glucose", "high", null, []],
    ]);
    // The same marks against their numbers, in the result's cell.
    expect(
      read(
        DAY,
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t131 *\tmmol/L\t135 - 145",
        "Potassium\t5.9 **\tmmol/L\t3.5 - 5.1",
        "Chloride\t110++\tmmol/L\t98 - 107",
        "* = Low, ** = High, ++ = High",
      ).map(([name, flag, doubt]) => [name, flag, doubt]),
    ).toEqual([
      ["Sodium", "low", null],
      ["Potassium", "high", null],
      ["Chloride", "high", null],
    ]);
    // With no legend, signs nobody explains are for a look by the flag.
    expect(
      read(DAY, HEAD, "Chloride\t110\t++\tmmol/L\t98 - 107", "Calcium\t7.9\t(+)\tmg/dL\t8.5 - 10.5").map(
        ([, flag, doubt, unsure]) => [flag, doubt, unsure],
      ),
    ).toEqual([
      [null, "unsure", ["flag"]],
      [null, "unsure", ["flag"]],
    ]);
  });

  it("a small v for low and a caret for high, as the legend says, in the flag's column or after the number", () => {
    expect(
      read(
        DAY,
        HEAD,
        "Sodium\t131\tv\tmmol/L\t135 - 145",
        "Potassium\t5.9\t^\tmmol/L\t3.5 - 5.1",
        "v = low, ^ = high",
      ),
    ).toEqual([
      ["Sodium", "low", null, []],
      ["Potassium", "high", null, []],
    ]);
    expect(
      read(
        DAY,
        "Test\tResult\tUnits\tReference Range",
        "Sodium\t131 v\tmmol/L\t135 - 145",
        "Potassium\t5.9 ^\tmmol/L\t3.5 - 5.1",
        "v = low, ^ = high",
      ).map(([name, flag, doubt]) => [name, flag, doubt]),
    ).toEqual([
      ["Sodium", "low", null],
      ["Potassium", "high", null],
    ]);
  });

  it("a status line under a stacked block's range, a flag's word with its letter after it: the word's flag", () => {
    expect(
      read(
        "Fecha de toma: 01/12/2026",
        "Sodio",
        "150 mmol/L",
        "Rango de referencia: 135 - 145",
        "ALTO (A)",
        "Potasio",
        "3.1 mmol/L",
        "Rango de referencia: 3.5 - 5.1",
        "BAJO (B)",
        "Cloro",
        "101 mmol/L",
        "Rango de referencia: 98 - 107",
        "NORMAL",
      ),
    ).toEqual([
      ["Sodio", "high", null, []],
      ["Potasio", "low", null, []],
      ["Cloro", null, null, []],
    ]);
  });

  it("a value under a date's column whose date can't be read has no day and is in doubt by it, so a day said reaches it (B-3681)", () => {
    const rows = readAsIs({
      lines: typed(
        "Test\t12/01/2026\t02/31/2026\tUnits\tReference Range",
        "Sodium\t139\t140\tmmol/L\t135 - 145",
      ),
      barcodes: [],
    }).map((row) => [row.reading.values.result, row.reading.values.day ?? null, row.reading.unsure]);
    expect(rows).toEqual([
      ["139", "2026-12-01", []],
      ["140", null, ["day"]],
    ]);
  });

  describe("something of the row on the end of its name", () => {
    const rows = (...lines: string[]) =>
      readAsIs({ lines: typed(DAY, ...lines), barcodes: [] }).map((row) => [
        said(row.reading.values),
        row.reading.unsure.join(",") || (row.doubt ?? null),
      ]);
    const HEAD = "Test\tResult\tUnits";

    it("a range, bracketed or not, is read as the row's range when it has none", () => {
      expect(
        rows(
          HEAD,
          "Sodium (133 - 146)\t139\tmmol/L",
          "Glucose [70-99]\t95\tmg/dL",
          "LDL (<100)\t92\tmg/dL",
          "Potassium 3.5-5.1\t4.1\tmmol/L",
          "Chloride\t101\tmmol/L",
        ),
      ).toEqual([
        ["Sodium 139 mmol/L 133-146 2026-12-01", null],
        ["Glucose 95 mg/dL 70-99 2026-12-01", null],
        ["LDL 92 mg/dL <100 2026-12-01", null],
        ["Potassium 4.1 mmol/L 3.5-5.1 2026-12-01", null],
        // The one row with no range, where the page's others print one.
        ["Chloride 101 mmol/L 2026-12-01", "rangeText"],
      ]);
    });

    it("a table with no header that prints the range before the value: every row read, its range its own", () => {
      const READ = [
        ["Glicemia 92 mg/dL 70-100 2026-01-09", null],
        ["Creatinina 0.9 mg/dL 0.6-1.2 2026-01-09", null],
        ["Colesterol total 185 mg/dL <200 2026-01-09", null],
        ["Urea 30 mg/dL 15-45 2026-01-09", null],
        // Outside its own range with no flag printed: by its flag, as any row.
        ["Sodio 150 mmol/L 135-145 2026-01-09", "flag"],
      ];
      const page = [
        ["Glicemia", "70-100", "92", "mg/dL"],
        ["Creatinina", "0.6-1.2", "0.9", "mg/dL"],
        ["Colesterol total", "<200", "185", "mg/dL"],
        ["Urea", "15 - 45", "30", "mg/dL"],
        ["Sodio", "135-145", "150", "mmol/L"],
      ];
      const SPANISH = "Fecha de toma: 9 de enero de 2026";
      const read = (lines: Parameters<typeof readAsIs>[0]["lines"]) =>
        readAsIs({ lines, barcodes: [] }).map((row) => [
          said(row.reading.values),
          row.reading.unsure.join(",") || (row.doubt ?? null),
        ]);
      expect(read(typed(SPANISH, ...page.map((cells) => cells.join("\t"))))).toEqual(READ);
      expect(read(typed(SPANISH, ...page.map((cells) => cells.join(" "))))).toEqual(READ);
      expect(
        read([
          at(0, 0, SPANISH),
          ...page.flatMap((cells, y) => cells.map((cell, x) => at([0, 200, 320, 420][x]!, y + 2, cell))),
        ]),
      ).toEqual(READ);
    });

    it("the name is in doubt where the row has a range already, or the numbers are no bounds", () => {
      expect(
        rows(
          "Test\tResult\tUnits\tReference Range",
          "Sodium (133 - 146)\t139\tmmol/L\t135 - 145",
          "Glucose (99 - 70)\t95\tmg/dL\t",
          "Chloride\t101\tmmol/L\t98 - 107",
        ),
      ).toEqual([
        ["Sodium (133 - 146) 139 mmol/L 135-145 2026-12-01", "name"],
        ["Glucose (99 - 70) 95 mg/dL 2026-12-01", "name,rangeText"],
        ["Chloride 101 mmol/L 98-107 2026-12-01", null],
      ]);
    });

    it("a flag's letters in brackets are the row's flag; a sign nobody explains leaves the name, in doubt by the flag", () => {
      expect(
        rows(
          HEAD,
          "ESR [HH]\t48\tmm/h",
          "Potassium (H)\t5.9\tmmol/L",
          "Ferritin (L)\t9\tng/mL",
          "Platelets #\t250\tx10E3/uL",
          "Calcium*\t9.5\tmg/dL",
          "Chloride\t101\tmmol/L",
        ),
      ).toEqual([
        ["ESR 48 mm/h high 2026-12-01", null],
        ["Potassium 5.9 mmol/L high 2026-12-01", null],
        ["Ferritin 9 ng/mL low 2026-12-01", null],
        ["Platelets 250 x10E3/uL 2026-12-01", "flag"],
        ["Calcium 9.5 mg/dL 2026-12-01", "flag"],
        ["Chloride 101 mmol/L 2026-12-01", null],
      ]);
    });

    it("a sign the page's legend explains is what the legend says", () => {
      expect(
        rows(
          HEAD,
          "Platelets #\t250\tx10E3/uL",
          "Calcium †\t11.9\tmg/dL",
          "# sent to an outside lab",
          "† above the range",
        ),
      ).toEqual([
        ["Platelets 250 x10E3/uL 2026-12-01", null],
        ["Calcium 11.9 mg/dL high 2026-12-01", null],
      ]);
    });

    it("a test's own name may hold a number or a bracket of words", () => {
      expect(
        rows(
          HEAD,
          "Hemoglobin A1c\t5.4\t%",
          "Vitamin B12\t480\tpg/mL",
          "Free T4\t1.2\tng/dL",
          "Vitamina D (25-OH)\t32\tng/mL",
          "CA 19-9\t12\tU/mL",
          "CA 27-29\t21\tU/mL",
          "Hepatitis B surface antigen (HBsAg)\t0.1\tIU/mL",
        ).map(([row, doubt]) => [(row as string).split(/ \d/)[0], doubt]),
      ).toEqual([
        ["Hemoglobin A1c", null],
        ["Vitamin B12", null],
        ["Free T4", null],
        ["Vitamina D (25-OH)", null],
        ["CA", null],
        ["CA", null],
        ["Hepatitis B surface antigen (HBsAg)", null],
      ]);
    });
  });

  it("a mark before a value is parted from it: the value is the number, the mark the flag's", () => {
    const rows = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
        said(row.reading.values),
        row.reading.unsure.join(","),
      ]);
    // Nobody says what "v" and "^" mean: no flag is saved, and the flag is in doubt.
    expect(
      rows(
        "Test\t01/09/2026\t12/04/2025\tUnits",
        "Potassium\tv 3.4\t4.1\tmmol/L",
        "Sodium\t139\t^ 148\tmmol/L",
      ),
    ).toEqual([
      ["Potassium 3.4 mmol/L 2026-01-09", "flag"],
      ["Potassium 4.1 mmol/L 2025-12-04", ""],
      ["Sodium 139 mmol/L 2026-01-09", ""],
      ["Sodium 148 mmol/L 2025-12-04", "flag"],
    ]);
    expect(
      rows(
        "Test\t01/09/2026\t12/04/2025\tUnits",
        "Potassium\tv 3.4\t4.1\tmmol/L",
        "Sodium\t139\t^ 148\tmmol/L",
        "v = Low, ^ = High",
      ),
    ).toEqual([
      ["Potassium 3.4 mmol/L low 2026-01-09", ""],
      ["Potassium 4.1 mmol/L 2025-12-04", ""],
      ["Sodium 139 mmol/L 2026-01-09", ""],
      ["Sodium 148 mmol/L high 2025-12-04", ""],
    ]);
    expect(rows(DAY, "Test\tResult\tUnits\tReference Range", "Potassium\tL 3.1\tmmol/L\t3.5 - 5.1")).toEqual([
      ["Potassium 3.1 mmol/L 3.5-5.1 low 2026-12-01", ""],
    ]);
  });

  it("a trend sheet's range is read under a short heading, and a range under a heading nobody knows is said to be lost", () => {
    const ranges = (head: string) =>
      readAsIs({
        lines: typed(
          `Prueba\t12-ene-2026\t14-abr-2026\tUnidad\t${head}`,
          "Glucosa\t142\t128\tmg/dL\t70-100",
          "Creatinina\t0,97\t1,02\tmg/dL\t0,70-1,20",
          "Triglicéridos\t231\t149\tmg/dL\t<150",
        ),
        barcodes: [],
      }).map(({ reading: { values, unsure } }) => [
        values.low ? `${values.low}-${values.high}` : (values.rangeText ?? null),
        unsure.includes("rangeText"),
      ]);
    expect(ranges("Valores ref.")).toEqual([
      ["70-100", false],
      ["70-100", false],
      ["0,70-1,20", false],
      ["0,70-1,20", false],
      ["<150", false],
      ["<150", false],
    ]);
    expect(ranges("Zona").every(([range, lost]) => range === null && lost)).toBe(true);
    // A sheet that prints no range is left alone.
    expect(
      readAsIs({
        lines: typed("Prueba\t12-ene-2026\t14-abr-2026\tUnidad", "Glucosa\t142\t128\tmg/dL"),
        barcodes: [],
      }).some(({ reading }) => reading.unsure.includes("rangeText")),
    ).toBe(false);
  });

  it("a range the edge of a picture may have cut is never sure: bounds the wrong way round, to different places, or one bound that ends its line", () => {
    const lines = [
      ["Glicemia", "112", "mg/dL", "70-10"],
      ["Creatinina", "0,82", "mg/dL", "0,50-1,0"],
      ["Sodio", "138", "mmol/L", "136-145"],
      ["Colesterolo HDL", "61", "mg/dL", ">4"],
    ].flatMap((cells, y) => cells.map((cell, x) => at([0, 240, 380, 500][x]!, y + 2, cell)));
    const doubts = (seen: boolean) =>
      readAsIs({
        lines: [at(0, 0, "Collected: 2026-12-09"), ...lines],
        barcodes: [],
        ...(seen && { seen: true as const }),
      }).map(({ reading }) => reading.unsure.filter((key) => ["low", "high", "rangeText"].includes(key)));
    expect(doubts(true)).toEqual([["low", "high"], ["low", "high"], [], ["rangeText"]]);
    // A PDF's own text has no edge: only what is wrong on its face is in doubt.
    expect(doubts(false)).toEqual([["low", "high"], [], [], []]);
  });

  it("a date after a word for taking the sample proves the day, beside a separate report date", () => {
    const day = (...head: string[]) =>
      readAsIs({
        lines: typed(...head, "Test\tResult\tUnits\tReference Range", "Sodium\t139\tmmol/L\t135 - 145"),
        barcodes: [],
      }).map(({ reading }) => [reading.values.day ?? null, reading.unsure.includes("day")]);
    expect(day("Sampled: 01/09/2026", "Reported: 01/11/2026")).toEqual([["2026-01-09", false]]);
    expect(day("Date sampled 2026-01-09", "Report date 2026-01-11")).toEqual([["2026-01-09", false]]);
    expect(day("Muestra recogida: 09/01/2026", "Informe emitido: 11/01/2026")).toEqual([
      ["2026-01-09", false],
    ]);
    expect(day("Prélèvement du 09/01/2026", "Édité le 11/01/2026")).toEqual([["2026-01-09", false]]);
    expect(day("Data prelievo: 09/01/2026", "Referto del 11/01/2026")).toEqual([["2026-01-09", false]]);
    // A report's date alone still proves no day.
    expect(day("Reported: 01/11/2026")[0]?.[1]).toBe(true);
  });

  it("a legend's letter is what its words say, never a direction the reader worked out", () => {
    const flags = (...legend: string[]) =>
      readAsIs({
        lines: typed(
          "Fecha de toma: 9 de enero de 2026",
          "Prueba\tResultado\tIndicador\tUnidades\tValores de referencia",
          "Sodio\t150\tA\tmmol/L\t135 - 145",
          "Potasio\t3.1\tA\tmmol/L\t3.5 - 5.1",
          "Cloro\t101\t\tmmol/L\t98 - 107",
          ...legend,
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.flag ?? null, row.reading.unsure.join(",")]);
    const ABNORMAL = [
      ["abnormal", ""],
      ["abnormal", ""],
      [null, ""],
    ];
    expect(flags("A = Anormal")).toEqual(ABNORMAL);
    expect(flags("A = valor anormal", "* método enzimático (no indica alteración)")).toEqual(ABNORMAL);
    expect(flags("A: Resultado anormal")).toEqual(ABNORMAL);
    expect(flags("A = Abnormal result")).toEqual(ABNORMAL);
    expect(flags("A - Anormal")).toEqual(ABNORMAL);
    expect(flags("(A) Valor fuera del rango de referencia")).toEqual(ABNORMAL);
  });

  it("on a sheet of two dates a flag stays with its own cell's value", () => {
    const rows = readAsIs({
      lines: typed(
        "Test\t12/01/2026\t09/02/2026\tUnits\tReference Range",
        "Sodium\t131 L\t140\tmmol/L\t135 - 145",
        "Potassium\t4.1\t5.9 H\tmmol/L\t3.5 - 5.1",
      ),
      barcodes: [],
    }).map((row) => [
      row.reading.values.name,
      row.reading.values.day,
      row.reading.values.result,
      row.reading.values.flag ?? null,
    ]);
    expect(rows).toEqual([
      ["Sodium", "2026-12-01", "131", "low"],
      ["Sodium", "2026-09-02", "140", null],
      ["Potassium", "2026-12-01", "4.1", null],
      ["Potassium", "2026-09-02", "5.9", "high"],
    ]);
  });
});
