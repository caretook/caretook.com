import { describe, expect, it } from "vitest";
import { at, LAB_PAGES } from "./labPages.fixture";
import { labDaySaid, readLabReport as readAsIs } from "./labRules";
import { dayAside } from "./labScore";
import { typed } from "./pages.fixture";
import { pastedText } from "./pastedText";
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
      // Never the next collection's day; but under rows already read, a date of another day may open
      // another report, whatever names it: the rows under it ask.
    ).toEqual(["Sodium 140 mmol/L 135-145 2026-12-01", "Potassium 4.1 mmol/L 3.5-5.1"]);
  });

  it("beside a date that can't be U.S., a date that reads two ways is nobody's guess: its row asks", () => {
    // In doubt by its day alone, which `sure` sets aside.
    expect(sure("Test\t25/11/2026\t03/12/2026\tUnits\tRange", "Sodium\t140\t138\tmmol/L\t135-145")).toEqual([
      "Sodium 140 mmol/L 135-145 2026-11-25",
      "Sodium 138 mmol/L 135-145",
    ]);
    expect(sure("Test\t11/25/2026\t03/12/2026\tUnits\tRange", "Sodium\t140\t138\tmmol/L\t135-145")).toEqual([
      "Sodium 140 mmol/L 135-145 2026-11-25",
      "Sodium 138 mmol/L 135-145 2026-03-12",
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

  it("a page with no collected date of its own takes no other page's day: its rows ask (B-3630)", () => {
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
      // Nothing proves the third page the same report's.
      ["Chloride", undefined],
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
      ["Chloride", null, []],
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

  it("a number is read in U.S. form: 1,234 is thousands, and what fits no such form is for a look", () => {
    const rows = readLabReport({
      lines: typed("Test\tResult\tUnits\tReference Range", "Platelets\t1,234\t/uL\t1,000 - 4,000"),
      barcodes: [],
    });
    expect(rows.map((row) => [row.doubt, row.byField, row.reading.unsure])).toEqual([
      [undefined, undefined, []],
    ]);
    const other = readLabReport({
      lines: typed(
        "Test\tResult\tUnits\tReference Range",
        "Platelets\t250.000\t/uL\t150.000 - 400.000",
        "Potassium\t4,1\tmmol/L\t3,5 - 5,1",
        "Ferritin\t1.234,5\tng/mL\t30 - 400",
        "Sodium\t139.2\tmmol/L\t135.0 - 145.0",
      ),
      barcodes: [],
    });
    // And beside a number that fits no U.S. form, every number with a mark in it asks.
    expect(other.map((row) => [row.doubt ?? null, [...row.reading.unsure].sort()])).toEqual([
      ["unsure", ["high", "low", "result"]],
      ["unsure", ["high", "low", "result"]],
      ["unsure", ["result"]],
      ["unsure", ["high", "low", "result"]],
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
      // 01/12 under a Spanish word may be December 1 or January 12: no day, and never the born date's.
      ["Sodio", "139", null, null],
      ["Potasio", "5,9", "high", null],
      ["Calcio", "8,1", "low", null],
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
      // A decimal comma is no U.S. number: for a look as well.
      ["Potasio", null, "unsure", ["day", "result", "low", "high"]],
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

  it("two reports in one file: a page's own collected date is its rows' day, and a page with none takes no other page's, whatever ties them", () => {
    const table = (name: string) => [TABLE, `${name} | 139 | mmol/L | 135 - 145`];
    const days = (...pages: string[][]) =>
      read(level(pages.flatMap((lines, at) => sheet(at, ...lines)))).map((row) => [
        row.name,
        row.day ?? null,
        row.doubt,
      ]);
    // Its own date, whatever the page before says.
    expect(
      days(["Collected: 03/25/2026", ...table("Sodium")], ["Collected: 03/04/2026", ...table("Potassium")]),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", "2026-03-04", null],
    ]);
    // No date and nothing that ties it to the page before: another report, for all the page says.
    expect(days(["Collected: 03/25/2026", ...table("Sodium")], table("Potassium"))).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", null, "unsure"],
    ]);
    // "Page 2 of 2" after "Page 1 of 2", or the same report number, proves no day either: a second report
    // may count its pages the same, and a footer's number may be anybody's.
    expect(
      days(
        ["Collected: 25/03/2026", ...table("Sodium"), "Page 1 of 2"],
        [...table("Potassium"), "Page 2 of 2"],
      ),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", null, "unsure"],
    ]);
    expect(
      days(
        ["Accession: MADEUP-0001", "Collected: 25/03/2026", ...table("Sodium")],
        ["Accession: MADEUP-0001", ...table("Potassium")],
      ),
    ).toEqual([
      ["Sodium", "2026-03-25", null],
      ["Potassium", null, "unsure"],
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
    const first = ["Collected: 03/25/2026", HEAD, "Sodium\t140\tmmol/L\t136 - 145"];
    const glucose = "Glucose\t101\tmg/dL\t70 - 99";
    for (const date of ["03/04/2026", "2026-03-04"])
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
    const flags = (legend: string) =>
      placed(
        "Collected: 12/01/2026",
        TABLE,
        "Sodium | 140 ^ | mmol/L | 135 - 145",
        "Chloride | 101 | mmol/L | 98 - 107",
        legend,
      ).map((row) => [row.name, row.flag ?? null, row.doubt]);
    // No flag is saved, and nothing proves the value in range either: the row is for a look by its flag.
    expect(flags("^ sent to an outside lab")).toEqual([
      ["Sodium", null, "unsure"],
      ["Chloride", null, null],
    ]);
    expect(flags("^ outside the reference range")[0]).toEqual(["Sodium", "abnormal", null]);
    expect(flags("^ fuera del rango de referencia")[0]).toEqual(["Sodium", "abnormal", null]);
  });

  it("a decimal comma is for a look, and with it every number of the page that has a mark in it", () => {
    expect(
      pasted(
        "Collected: 12/01/2026",
        HEAD,
        "Sodium\t139.2\t\tmmol/L\t135.0 - 145.0",
        "Creatinine\t1,08\t\tmg/dL\t0.60 - 1.20",
        "Chloride\t101\t\tmmol/L\t98 - 107",
      ).map((row) => [row.name, row.doubt, [...row.unsure].sort()]),
    ).toEqual([
      ["Sodium", "unsure", ["high", "low", "result"]],
      ["Creatinine", "unsure", ["high", "low", "result"]],
      ["Chloride", null, []],
    ]);
  });

  it("a day is never taken from a date that may be another report's, another kind's, or one of two", () => {
    const days = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        row.reading.values.day ?? null,
        row.reading.unsure.includes("day"),
      ]);
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const [NA, K] = ["Sodium\t139\tmmol/L\t135 - 145", "Potassium\t4.1\tmmol/L\t3.5 - 5.1"];
    // Rows over the only date, with rows under it too: the date may open another report.
    expect(
      days("Reported: 2026-01-05", HEADS, NA, "Collected: 2026-03-01", HEADS, K).map((row) => row[2]),
    ).toEqual([true, false]);
    // A second table under a date of another day, named for anything but the taking: it may be a second
    // report dated only by when it was received or reported, so its rows ask.
    for (const second of ["Received: 2026-03-01", "Fecha de recepción: 01/03/2026", "Reported: 2026-03-01"])
      expect(
        days("Collected: 2026-01-05", HEADS, NA, second, HEADS, K).map((row) => row[2]),
        second,
      ).toEqual([false, true]);
    // Received the day it was taken, or beside the collected date over the rows: the same report.
    expect(
      days("Collected: 2026-01-05", HEADS, NA, "Received: 2026-01-05", HEADS, K).map((row) => row[2]),
    ).toEqual([false, false]);
    expect(
      days("Collected: 2026-01-05 Received: 2026-01-06", HEADS, NA, HEADS, K).map((row) => row[2]),
    ).toEqual([false, false]);
    // With no row under it, a date under the rows is theirs.
    expect(days(HEADS, NA, K, "Collected: 2026-03-01").map((row) => row[2])).toEqual([false, false]);
    // Two dates of that kind, of different days, and no row between them.
    expect(days("Collected: 2026-01-05", "Collected: 2026-03-01", HEADS, NA).map((row) => row[2])).toEqual([
      true,
    ]);
    // A baseline's date is a previous result's.
    expect(
      days("Baseline collected: 2025-01-05", "Reported: 2026-01-06", HEADS, NA).map((row) => row[2]),
    ).toEqual([true]);
    // Dates down the side under a heading that names another day give no rows of that day.
    for (const head of ["DOB", "Birth date", "Printed", "Received", "Reported", "Previous"])
      expect(
        days(`${head}\tSodium (mmol/L)\tPotassium (mmol/L)`, "1950-01-05\t139\t4.1").filter((row) => !row[2]),
        head,
      ).toEqual([]);
  });

  it("a Spanish word for a date makes a two-way date ask wherever the date stands from it", () => {
    const day = (...lines: string[]) =>
      readAsIs({
        lines: typed(
          ...lines,
          "Examen\tResultado\tUnidades\tRango de referencia",
          "Sodio\t140\tmmol/L\t136 - 145",
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.day ?? null, row.reading.unsure.includes("day")]);
    for (const over of [
      // A row of labels over a row of values.
      ["Paciente\tFecha de nacimiento\tFecha de toma", "Ana Robledo\t02/01/1950\t03/04/2026"],
      ["Paciente\tFecha de toma", "Ana Robledo\t03/04/2026"],
      // A colon in a cell of its own.
      ["Fecha de toma\t:\t03/04/2026"],
      ["Fecha de toma", ":", "03/04/2026"],
      // A label cut short, and written out.
      ["F. Extracción: 03/04/2026"],
      ["F Extraccion 03/04/2026"],
      ["F. de extracción: 03/04/2026"],
    ])
      expect(day(...over), over.join(" / ")).toEqual([[null, true]]);
    expect(day("Fecha de toma\t:\t25/04/2026")).toEqual([["2026-04-25", false]]);
  });

  it("a date under its label is the cell that stands under it most, and an unread reported date under rows is a rival", () => {
    const at = (text: string, left: number, right: number, top: number) => ({
      text,
      box: { x: left, y: top, width: right - left, height: 10 },
    });
    const rows = readAsIs({
      lines: [
        at("Patient", 0, 60, 0),
        at("DOB", 200, 240, 0),
        at("Collected", 300, 380, 0),
        at("M. Quillfeather", 0, 120, 14),
        at("01/02/1950 (76 yrs)", 200, 330, 14),
        at("03/04/2026", 340, 420, 14),
        at("Test", 0, 40, 40),
        at("Result", 200, 250, 40),
        at("Units", 300, 350, 40),
        at("Reference range", 400, 500, 40),
        at("Sodium", 0, 60, 54),
        at("140", 200, 230, 54),
        at("mmol/L", 300, 360, 54),
        at("136 - 145", 400, 470, 54),
      ],
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.name, row.reading.values.day])).toEqual([
      ["Sodium", "2026-03-04"],
    ]);
    const HEADS = "Prueba\tResultado\tUnidades";
    expect(
      readAsIs({
        lines: typed(
          "Fecha de toma: 25/01/2026",
          HEADS,
          "Sodio\t140\tmmol/L",
          "Fecha de reporte: 03/02/2026",
          HEADS,
          "Glucosa\t96\tmg/dL",
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.unsure.includes("day")]),
    ).toEqual([
      ["Sodio", false],
      ["Glucosa", true],
    ]);
  });

  it("one rule for a day: a collected word at a label's place, on the row's own page, with no other date under rows already read", () => {
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const [NA, K] = ["Sodium\t139\tmmol/L\t135 - 145", "Potassium\t4.1\tmmol/L\t3.5 - 5.1"];
    const asks = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => row.reading.unsure.includes("day"));
    // A word for the taking inside a sentence names no day, over the rows or among them.
    expect(asks("Compared with the specimen collected 01/15/2026", HEADS, NA)).toEqual([true]);
    expect(asks("Blood pressure taken 03/01/2026", HEADS, NA)).toEqual([true]);
    expect(asks("Your results from the sample collected 03/04/2026", HEADS, NA)).toEqual([true]);
    expect(asks("Blood drawn 03/04/2026 at Example Site", HEADS, NA)).toEqual([true]);
    expect(
      asks("Collected: 03/04/2026", HEADS, NA, "Comment: compared with specimen collected 01/15/2026", K),
    ).toEqual([false, true]);
    // A visit's day is not the sample's.
    expect(asks("Date of service: 03/10/2026", HEADS, NA)).toEqual([true]);
    // At a label's place: first on its line, after another label's date or time, in a cell of its own, or
    // with a colon before its date.
    for (const top of [
      "Collected 03/04/2026",
      "Collected: 03/04/2026 08:15 AM Received: 03/04/2026",
      "Record 20417 Collected 03/04/2026",
      "Patient: Pat Madeup Collected: 03/04/2026",
      "Patient: Pat Madeup\tCollected 03/04/2026",
      "Specimen collected on 03/04/2026",
      // Written as a label, a capital first and its date right after it, anywhere on its line.
      "Specimen: Serum Collected 03/04/2026",
      "Status: Final  Collected 03/04/2026 08:15",
      "PAT MADEUP Female Collected 03/04/2026",
      "PAT MADEUP FEMALE COLLECTED 03/04/2026",
      "Results - Collected on 03/04/2026",
      "Collection Date/Time: 03/04/2026 08:15",
      "Collected: Wed Mar 4, 2026 8:15 AM",
      "DOB: 03/02/1948\tCollected: 03/04/2026 08:15\tReported: 03/05/2026",
      "DOB: 01/02/1950 Collected 03/04/2026",
    ])
      expect(asks(top, HEADS, NA), top).toEqual([false]);
    // Any date of another day under rows already read may open another report, whatever names it.
    for (const between of ["Ordered: 01/15/2026", "01/15/2026", "Visit on 01/15/2026 with Dr. Madeup"])
      expect(asks("Collected: 03/04/2026", HEADS, NA, between, HEADS, K), between).toEqual([false, true]);
    // The same day again, and a date in the page's head over every row, claim nothing.
    expect(asks("Collected: 03/04/2026", HEADS, NA, "Reported: 03/04/2026", HEADS, K)).toEqual([
      false,
      false,
    ]);
    expect(
      asks("Ordered: 01/15/2026", "Collected: 03/04/2026", "Reported: 03/05/2026", HEADS, NA, K),
    ).toEqual([false, false]);
  });

  it("one rule for a name: words alone right over a row or under it put its name in doubt, in a table, in loose lines and in a block, in capitals too", () => {
    const names = (...lines: string[]) =>
      readAsIs({ lines: typed("Collected: 03/14/2026", ...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        row.reading.unsure.includes("name"),
      ]);
    const HEADS = "Test\tResult\tUnits\tReference Range";
    // A page in capitals.
    expect(names(HEADS, "ESTIMATED AVERAGE", "GLUCOSE\t126\tmg/dL\t70 - 99")).toEqual([["GLUCOSE", true]]);
    expect(names(HEADS, "URINE", "CREATININE\t120\tmg/dL\t20 - 320")).toEqual([["CREATININE", true]]);
    expect(names(HEADS, "HEPATITIS B SURFACE\t<5\tmIU/mL\t<10", "ANTIBODY")).toEqual([
      ["HEPATITIS B SURFACE", true],
    ]);
    expect(names(HEADS, "ALBUMIN\t12\tmg/L\t0 - 30", "URINE")).toEqual([["ALBUMIN", true]]);
    // No header anybody knows.
    const NA = "Sodium 140 mmol/L 136-145";
    expect(names(NA, "Estimated Average", "Glucose 126 mg/dL 70-99").slice(1)).toEqual([["Glucose", true]]);
    expect(names(NA, "Urine", "Creatinine 120 mg/dL 20-320").slice(1)).toEqual([["Creatinine", true]]);
    expect(names(NA, "Hepatitis B Surface <5 mIU/mL <10", "Antibody").slice(1)).toEqual([
      ["Hepatitis B Surface", true],
    ]);
    // A short word in capitals, a name with a number in it, a name that ends on a colon.
    expect(names(NA, "LDL", "Cholesterol 131 H 0-99 mg/dL").slice(1)).toEqual([["Cholesterol", true]]);
    expect(names(NA, "Vitamin B12 and", "Folate 14.2 >3.0 ng/mL").slice(1)).toEqual([["Folate", true]]);
    expect(names(HEADS, "TSH", "3rd Generation\t2.35\tuIU/mL\t0.45 - 4.50").map((row) => row[1])).toEqual([
      true,
    ]);
    expect(names("LDL", "Cholesterol", "131 mg/dL", "Normal range: 0 - 99 mg/dL")).toEqual([
      ["Cholesterol", true],
    ]);
    // A stacked block.
    expect(names("Estimated Average", "Glucose", "126 mg/dL", "Normal range: 70 - 99 mg/dL")).toEqual([
      ["Glucose", true],
    ]);
    // A heading in capitals on a page that prints its names in small letters, and a heading by its words,
    // are nobody's name; nor is a row between two rows touched.
    expect(
      names(HEADS, "CHEMISTRY", "Sodium\t140\tmmol/L\t136 - 145", "Potassium\t4.1\tmmol/L\t3.5 - 5.1"),
    ).toEqual([
      ["Sodium", false],
      ["Potassium", false],
    ]);
    expect(names("Lipid Panel", "Cholesterol 180 mg/dL 125-200", "Triglycerides 140 mg/dL 0-149")).toEqual([
      ["Cholesterol", false],
      ["Triglycerides", false],
    ]);
  });

  it("a page that names two days of taking proves neither, wherever each stands", () => {
    const days = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        row.reading.values.day ?? null,
        row.reading.unsure.includes("day"),
      ]);
    const card = (name: string, value: string, range: string, date: string) => [
      name,
      value,
      `Normal range: ${range}`,
      date,
    ];
    // Each card's date under its result.
    for (const label of ["Collected:", "Collected on"])
      expect(
        days(
          ...card("Sodium", "140 mmol/L", "136 - 145 mmol/L", `${label} 03/04/2026`),
          ...card("Glucose", "101 mg/dL", "70 - 99 mg/dL", `${label} 01/09/2026`),
          ...card("TSH", "2.11 uIU/mL", "0.45 - 4.50 uIU/mL", `${label} 11/20/2025`),
        ).map(([name, , asks]) => [name, asks]),
        label,
      ).toEqual([
        ["Sodium", true],
        ["Glucose", true],
        ["TSH", true],
      ]);
    // Loose lines, each with its date under it.
    expect(
      days(
        "Sodium 140 mmol/L 136-145",
        "Collected: 03/04/2026",
        "Glucose 101 mg/dL 70-99",
        "Collected: 01/09/2026",
      ).map((row) => row[2]),
    ).toEqual([true, true]);
    // The same day twice is one day.
    expect(
      days(
        "Collected: 03/04/2026",
        "Sodium 140 mmol/L 136-145",
        "Collected: 03/04/2026",
        "Glucose 101 mg/dL 70-99",
      ).map((row) => row[1]),
    ).toEqual(["2026-03-04", "2026-03-04"]);
  });

  it("a collection still to come is no day, a date nobody reads under rows is a rival, and a cell of two dates is nobody's", () => {
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const [NA, K] = ["Sodium\t139\tmmol/L\t135 - 145", "Potassium\t4.1\tmmol/L\t3.5 - 5.1"];
    const asks = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => row.reading.unsure.includes("day"));
    for (const top of [
      "To be collected: 04/01/2026",
      "Expected collection date: 04/01/2026",
      "Repeat collection: 06/01/2026",
      "Requested collection date: 02/27/2026",
    ])
      expect(asks(top, HEADS, NA), top).toEqual([true]);
    // Loose lines under a second report's heading that is itself read as a row, for a look.
    expect(
      asks(
        "Collected: 03/04/2026",
        "Sodium 140 mmol/L 136-145",
        "Potassium 4.1 mmol/L 3.5-5.1",
        "Visit on February 10",
        "Glucose 101 mg/dL 70-99",
        "Chloride 101 mmol/L 98-107",
      ).slice(-2),
    ).toEqual([true, true]);
    for (const between of ["Visit of January 9", "Results for January 2026", "Drawn 09JAN2026"])
      expect(asks("Collected: 03/04/2026", HEADS, NA, between, HEADS, K), between).toEqual([false, true]);
    // Labels apart over one cell that holds all their dates.
    expect(asks("DOB\tCollected\tReported", "03/02/1948  03/04/2026 08:15  03/05/2026", HEADS, NA)).toEqual([
      true,
    ]);
  });

  it("Spanish date words in short, a Spanish header's date columns in cells of their own, and an F that is no fecha", () => {
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const NA = "Sodium\t139\tmmol/L\t135 - 145";
    const asks = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => row.reading.unsure.includes("day"));
    for (const word of [
      "Fec. Nac.: 02/01/1950",
      "Emisión: 05/04/2026",
      "Validación 05/04/2026",
      "Ingreso: 02/04/2026",
    ])
      expect(asks(word, "Collected: 03/04/2026", HEADS, NA), word).toEqual([true]);
    expect(asks("Sex: F  Received: 03/05/2026", "Collected: 03/04/2026", HEADS, NA)).toEqual([false]);
    const cell = (text: string, x: number, y: number) => ({ text, box: { x, y, width: 70, height: 10 } });
    const placed = readAsIs({
      lines: [
        ...["Prueba", "03/04/2026", "05/01/2026", "Unidades", "Referencia"].map((text, i) =>
          cell(text, i * 100, 0),
        ),
        ...["Glucosa", "101", "96", "mg/dL", "70 - 99"].map((text, i) => cell(text, i * 100, 14)),
      ],
      barcodes: [],
    });
    expect(placed.map((row) => [row.reading.values.day, row.doubt])).toEqual([
      [undefined, "unsure"],
      [undefined, "unsure"],
    ]);
  });

  it("a card's range under a drawn bar is still its range, and one the card can't reach puts the row for a look", () => {
    const card = (...bar: string[]) =>
      readAsIs({
        lines: typed(
          "Collected: 03/04/2026",
          "Glucose",
          "101 mg/dL",
          "High",
          ...bar,
          "Normal range: 70 - 99 mg/dL",
          "Sodium",
          "140 mmol/L",
          "Normal range: 136 - 145 mmol/L",
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.values.low ?? null, !row.doubt]);
    expect(card()).toEqual([
      ["Glucose", "70", true],
      ["Sodium", "136", true],
    ]);
    // A letter alone on a bar marks where the value stands: the bar's own.
    for (const bar of ["|----●------|", "▁▁▁▁▂▂▂▁▁", "[====|====]", "●", "|----o------|"])
      expect(card(bar)[0], bar).toEqual(["Glucose", "70", true]);
    // A bar with words or numbers of its own ends the card: the range under it is the one test's over it, for
    // a look.
    for (const bar of ["Below ●────────── Above", "60 ———●——— 110"])
      expect(card(bar)[0], bar).toEqual(["Glucose", "70", false]);
  });

  it("what three reviewers found: two days stay each over its rows, stacked labels and odd years prove none, a flag's letter is no name or unit", () => {
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const [NA, K] = ["Sodium\t139\tmmol/L\t135 - 145", "Potassium\t4.1\tmmol/L\t3.5 - 5.1"];
    const rows = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => ({
        ...row.reading.values,
        ticked: !row.doubt,
        asks: row.reading.unsure.includes("day"),
      }));
    // Two collected days on a page: each row keeps the nearest over it, in doubt, so no one pick is asked.
    expect(
      rows("Collected: 03/04/2026", HEADS, NA, "Collected: 02/01/2026", HEADS, K).map((row) => [
        row.day,
        row.asks,
      ]),
    ).toEqual([
      ["2026-03-04", true],
      ["2026-02-01", true],
    ]);
    // Labels in a stack over their values in a stack, and a row of labels over fewer values.
    for (const top of [
      ["DOB:", "Collected:", "01/02/1950", "03/04/2026"],
      ["Date Ordered", "Date Collected", "03/01/2026", "03/04/2026"],
      ["Received:", "Reported:", "Collected:", "03/15/2026", "03/17/2026", "03/14/2026"],
      ["Ordered\tCollected\tReceived", "03/01/2026\t03/05/2026"],
      ["Received\tCollected", "03/05/2026"],
    ])
      expect(rows(...top, HEADS, NA)[0], top.join(" / ")).toMatchObject({ ticked: false, asks: true });
    expect(rows("Collected:", "03/04/2026", HEADS, NA)[0]).toMatchObject({ day: "2026-03-04", ticked: true });
    // A time or a count is no year, and two days in one are none.
    for (const top of [
      "Collected: 4 Mar 08:15",
      "Collected: Mar 4 0815",
      "Collected: 03/04-03/05/2026",
      // Words before the label that make it another day's, or no taking of a sample.
      "Not Collected 03/01/2026",
      "Previously Collected 01/15/2026",
      "Re-Collected: 03/09/2026",
      "Recommended Test Date: 06/04/2026",
      "Eye Exam Date: 03/01/2026",
      "Dose Taken 03/03/2026 08:00",
      "Payment Collected: 03/01/2026",
    ])
      expect(rows(top, HEADS, NA)[0], top).toMatchObject({ ticked: false, asks: true });
    // A range on a row for a look is no date of another day for the rows under it.
    expect(
      rows(
        "Collected: 03/04/2026",
        "Test\tResult\tFlag\tUnits\tReference Range",
        "Glucose\t92\t\tmg/dL\t70-99",
        "Calcium\t9.4\t#\tmg/dL\t8.6-10.2",
        "Sodium\t140\t\tmmol/L\t135-145",
      ).map((row) => row.asks),
    ).toEqual([false, false, false]);
    // A flag before the value on a line no header claims: the name took it, so the row is for a look.
    for (const line of [
      "Glucose H 112 mg/dL 70-99",
      "Potassium (L) 3.1 mmol/L 3.5-5.1",
      "Calcium HIGH 10.9 mg/dL 8.6-10.2",
    ])
      expect(rows("Collected: 03/04/2026", "Sodium 140 mmol/L 135-145", line)[1], line).toMatchObject({
        ticked: false,
      });
    // A flag's letter in the unit's place is no litre.
    for (const line of [
      "Potassium\t3.1\tL mmol/L\t3.5-5.1",
      "Potassium\t3.1\tmmol/L L\t3.5-5.1",
      "INR\t0.8\tL\t0.9 - 1.2",
    ])
      expect(rows("Collected: 03/04/2026", HEADS, line)[0], line).toMatchObject({ ticked: false });
  });

  it("a visit summary's other sections are no results, and a row with a number and a range is never dropped for its name's shape", () => {
    const HEADS = "Test\tResult\tUnits\tReference Range";
    const NA = "Sodium\t139\tmmol/L\t135 - 145";
    const names = (...lines: string[]) =>
      readAsIs({ lines: typed("Collected: 03/04/2026", ...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        !row.doubt,
      ]);
    // Medicines, goals and vital signs under a lab's table: the table ends at their heading.
    expect(
      names(
        HEADS,
        NA,
        "Current Medications",
        "Medication\tDose",
        "Vitamin D3\t2000 IU",
        "Potassium chloride\t20 mEq",
        "Goals",
        "LDL Cholesterol\t70\tmg/dL",
        "Vitals:",
        "Oxygen saturation\t97 %",
      ),
    ).toEqual([["Sodium", true]]);
    expect(
      names(HEADS, NA, "Medicamentos actuales", "Potasio\t20 mEq", "Metas", "Colesterol LDL\t70\tmg/dL"),
    ).toEqual([["Sodium", true]]);
    // Results come again under a lab's own header, or a results heading.
    expect(
      names(HEADS, NA, "Plan", "Recheck\t3\tmonths", HEADS, "Potassium\t4.1\tmmol/L\t3.5 - 5.1"),
    ).toEqual([
      ["Sodium", true],
      ["Potassium", true],
    ]);
    expect(
      names(
        HEADS,
        NA,
        "Instructions",
        "Drink water",
        "Lab Results",
        "Potassium 4.1 mmol/L 3.5-5.1",
        "Chloride 101 mmol/L 98-107",
      ).map((row) => row[0]),
    ).toEqual(["Sodium", "Potassium", "Chloride"]);
    // Only a lab's table ends so. A pasted page's menu is over no table, and neither is a lone word among
    // lines with no header: what follows is read as before.
    expect(
      names(
        "Home",
        "Test Results",
        "Medications",
        "Appointments",
        "Glucose",
        "104 mg/dL",
        "Normal range: 70 - 99 mg/dL",
        "High",
      ).map((row) => row[0]),
    ).toEqual(["Glucose"]);
    expect(
      names("Sodium 139 mmol/L 135-145", "Follow-up", "Potassium 4.1 mmol/L 3.5-5.1").map((row) => row[0]),
    ).toEqual(["Sodium", "Potassium"]);
    // And a new page reads again.
    expect(
      readAsIs({
        lines: [
          ...typed("Collected: 03/04/2026", HEADS, NA, "Plan", "Return in three months").map((line) => ({
            ...line,
            page: 1,
          })),
          ...typed("Collected: 03/04/2026", "Potassium 4.1 mmol/L 3.5-5.1", "Chloride 101 mmol/L 98-107").map(
            (line) => ({
              ...line,
              page: 2,
            }),
          ),
        ],
        barcodes: [],
      }).map((row) => row.reading.values.name),
    ).toEqual(["Sodium", "Potassium", "Chloride"]);
    // A test on every metabolic panel, in a table, alone on a line and in a card.
    expect(names(HEADS, NA, "A/G Ratio\t1.8\t\t1.2 - 2.2")).toEqual([
      ["Sodium", true],
      ["A/G Ratio", true],
    ]);
    expect(names("Sodium 139 mmol/L 135-145", "A/G Ratio 1.8 1.2-2.2").map((row) => row[0])).toEqual([
      "Sodium",
      "A/G Ratio",
    ]);
    // A name only its shape refuses, with a number and a range under a lab's header: shown, for a look.
    expect(names(HEADS, NA, "mg/dL\t12\tmg/dL\t7 - 20")).toEqual([
      ["Sodium", true],
      ["mg/dL", false],
    ]);
    // What a page says of a person is still nobody's.
    expect(names(HEADS, NA, "Patient age\t61\tyears\t18 - 99")).toEqual([["Sodium", true]]);
  });

  it("a sign is a flag only by the legend's own flag words: a note's word of direction, a banner and a letter's other meaning make none, and the row asks", () => {
    const read = (mark: string, ...legend: string[]) =>
      readAsIs({
        lines: typed(
          "Collected: 03/04/2026",
          "Test\tResult\tFlag\tUnits\tReference Range",
          `Sodium\t140\t${mark}\tmmol/L\t135-146`,
          "Chloride\t103\t\tmmol/L\t98-110",
          ...legend,
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.flag ?? null, row.reading.unsure.includes("flag")])[0];
    // A word of direction inside a note says nothing of the value.
    for (const note of [
      "* See comment below",
      "* Performed at the laboratory listed below",
      "* Result below verified by repeat analysis",
      "* Reference range under revision",
      "* Under review",
      "* Over the counter supplements may interfere",
    ])
      expect(read("*", note), note).toEqual([null, true]);
    // A banner explains nothing.
    for (const banner of [
      "* * * End of Report * * *",
      "* FINAL REPORT *",
      "* Results continued on next page",
    ])
      expect(read("*", banner), banner).toEqual([null, true]);
    expect(read("!", "! ! ! PRELIMINARY ! ! !")).toEqual([null, true]);
    // A critical value is a flag, however the legend words it.
    for (const critical of [
      "H = High L = Low * = Critical value",
      "* Critical value",
      "* Denotes critical value",
      "* Critical values called to ordering provider",
      "* = Flagged",
      "* = Alert",
      "* = Critical",
      "* indicates an abnormal result.",
      "* Out of range",
    ])
      expect(read("*", critical), critical).toEqual(["abnormal", false]);
    expect(read("!", "! = Critical value")).toEqual(["abnormal", false]);
    expect(read("*", "* below the reference range")).toEqual(["low", false]);
    // A letter the legend gives another meaning is no flag; with no legend for it, it is one.
    expect(read("C", "H = High  L = Low  C = Corrected result")).toEqual([null, true]);
    expect(read("C", "H = High  L = Low")).toEqual(["abnormal", false]);
    expect(read("H", "H = High  L = Low  C = Corrected result")).toEqual(["high", false]);
    // And with no legend at all a star is abnormal, as printed.
    expect(read("*")).toEqual(["abnormal", false]);
  });

  it("a star whose footnote holds a number, or stands among letters' meanings, is the note it says", () => {
    const flags = (...legend: string[]) =>
      readAsIs({
        lines: typed(
          "Collected: 03/04/2026",
          "Test\tResult\tFlag\tUnits\tReference Range",
          "Vitamin D\t32\t*\tng/mL\t30 - 100",
          ...legend,
        ),
        barcodes: [],
      }).map((row) => row.reading.values.flag);
    expect(flags("* Performed at Example Reference Lab, 12 Sample Road")).toEqual([undefined]);
    expect(flags("H = High  L = Low  * = Performed at reference lab")).toEqual([undefined]);
    expect(flags("* = Abnormal")).toEqual(["abnormal"]);
  });

  it("a heading's word over a row whose name begins as a name's end puts the name in doubt", () => {
    const names = (...lines: string[]) =>
      readAsIs({
        lines: typed("Collected: 2026-03-04", "Test\tResult\tUnits\tReference range", ...lines),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.unsure.includes("name")]);
    expect(names("Thyroid Stimulating", "Hormone\t2.51\tuIU/mL\t0.45 - 4.50")).toEqual([["Hormone", true]]);
    expect(names("Albumin/Creatinine", "Ratio\t12\tmg/g\t0 - 30")).toEqual([["Ratio", true]]);
    expect(names("Thyroid", "TSH\t2.51\tuIU/mL\t0.45 - 4.50")).toEqual([["TSH", false]]);
  });

  it("words alone over a row may be the start of its name: the row is for a look by its name, a heading's row is not", () => {
    const names = (...lines: string[]) =>
      readAsIs({
        lines: typed("Collected: 2026-03-04", "Test\tResult\tUnits\tReference range", ...lines),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.unsure.includes("name")]);
    const NA = "Sodium\t140\tmmol/L\t136 - 145";
    for (const [over, under] of [
      ["Estimated Average", "Glucose\t126\tmg/dL\t70 - 99"],
      ["Non-HDL", "Cholesterol\t133\tmg/dL\t0 - 159"],
      ["Urine", "Creatinine\t112\tmg/dL\t20 - 300"],
      ["Absolute", "Neutrophils\t3.6\t10^3/uL\t1.5 - 7.8"],
    ] as const) {
      const name = under.split("\t")[0];
      // Between two rows, and first under the header.
      expect(names(NA, over, under, "Potassium\t4.1\tmmol/L\t3.5 - 5.1").slice(1), over).toEqual([
        [name, true],
        ["Potassium", false],
      ]);
      expect(names(over, under), over).toEqual([[name, true]]);
    }
    // A panel's heading is nobody's name.
    for (const heading of ["Lipid Panel", "Chemistry", "Kidney function", "CHEMISTRY", "Lipids:"])
      expect(names(NA, heading, "Glucose\t96\tmg/dL\t70 - 99"), heading).toEqual([
        ["Sodium", false],
        ["Glucose", false],
      ]);
  });

  it("flagged or not, a value far outside its range is for a look", () => {
    expect(
      pasted(
        "Fecha de toma: 2026-12-01",
        "Prueba\tResultado\tIndicador\tUnidades\tValores de referencia",
        "Hematocrito\t354\tB\t%\t36.0 - 46.0",
        "Sodio\t139\t\tmmol/L\t135 - 145",
        "Potasio\t5.9\tA\tmmol/L\t3.5 - 5.1",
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

describe("what the review of the landed rules found: a day or a name no row may tick on", () => {
  /** Each row as it opens: its name, its day, whether it is in doubt, and the fields named. */
  const opened = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.day,
      !!row.doubt,
      row.reading.unsure.join(),
    ]);

  it("a row's own date that reads two ways, under a heading nobody knows, is another day's for all anyone knows", () => {
    const rows = opened(
      "Collected: 18/08/2026",
      "Test\tResult\tUnits\tReference Range\tDate",
      "Sodium\t139\tmmol/L\t135 - 145\t18/08/2026",
      "Hemoglobin\t13.5\tg/dL\t12.0 - 16.0\t03/04/2026",
    );
    expect(rows.map(([name, , doubt]) => [name, doubt])).toEqual([
      ["Sodium", false],
      ["Hemoglobin", true],
    ]);
  });

  it("another day's date under lines read with no header is a rival for the table under it", () => {
    const rows = opened(
      "Collected: 03/04/2026",
      "Glucose 92 mg/dL 70-99",
      "Potassium 4.1 mmol/L 3.5-5.1",
      "Reported: 02/10/2026",
      "Test\tResult\tUnits\tReference Range",
      "Sodium\t139\tmmol/L\t135 - 145",
    );
    expect(rows.find(([name]) => name === "Sodium")).toEqual(["Sodium", undefined, true, "day"]);
  });

  it("two dates of taking that each read two ways stay each over its rows, in doubt: one pick fills neither", () => {
    const rows = opened(
      "Fecha de toma: 03/04/2026",
      "Prueba\tResultado\tUnidades\tValores de referencia",
      "Sodio\t139\tmmol/L\t135 - 145",
      "Fecha de toma: 05/06/2026",
      "Prueba\tResultado\tUnidades\tValores de referencia",
      "Glucosa\t92\tmg/dL\t70 - 99",
    );
    // Each keeps its own printed date as it reads month first, marked: the two reports never share a day.
    expect(rows).toEqual([
      ["Sodio", "2026-03-04", true, "day"],
      ["Glucosa", "2026-05-06", true, "day"],
    ]);
    // The same with each label over its date (words alone under a row leave its name for a look too).
    expect(
      opened(
        "Fecha de toma",
        "03/04/2026",
        "Prueba\tResultado\tUnidades\tValores de referencia",
        "Sodio\t139\tmmol/L\t135 - 145",
        "Fecha de toma",
        "05/06/2026",
        "Prueba\tResultado\tUnidades\tValores de referencia",
        "Glucosa\t92\tmg/dL\t70 - 99",
      ).map(([name, day, doubt]) => [name, day, doubt]),
    ).toEqual([
      ["Sodio", "2026-03-04", true],
      ["Glucosa", "2026-05-06", true],
    ]);
    // And with each row's own date in a column, on a page that proves no day.
    expect(
      opened(
        "Fecha de informe: 03/04/2026",
        "Prueba\tResultado\tUnidades\tValores de referencia\tFecha",
        "Sodio\t139\tmmol/L\t135 - 145\t03/04/2026",
        "Glucosa\t92\tmg/dL\t70 - 99\t05/06/2026",
      ),
    ).toEqual([
      ["Sodio", "2026-03-04", true, "day"],
      ["Glucosa", "2026-05-06", true, "day"],
    ]);
    // One such date alone is asked once for the page, as before.
    expect(
      opened(...["Fecha de toma: 03/04/2026", "Prueba\tResultado\tUnidades", "Sodio\t139\tmmol/L"]),
    ).toEqual([["Sodio", undefined, true, "day"]]);
  });

  it("a flag's mark after the name in a table's name cell leaves the name for a look", () => {
    for (const marked of ["Glucose H", "Glucose HIGH"]) {
      const rows = opened(
        "Collected: 03/04/2026",
        "Test\tResult\tUnits\tReference Range",
        `${marked}\t112\tmg/dL\t70 - 99`,
        "Sodium\t139\tmmol/L\t135 - 145",
        "Chloride\t101\tmmol/L\t98 - 107",
        "* = Abnormal",
      );
      expect(rows.slice(0, 2), marked).toEqual([
        [marked, "2026-03-04", true, "name"],
        ["Sodium", "2026-03-04", false, ""],
      ]);
    }
  });
});

describe("what a blind set found: the order a report's dates are written in, and a footnote's letter", () => {
  const opened = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.day,
      row.doubt ? row.reading.unsure.join() || "row" : false,
    ]);
  const TREND = (...heads: string[]) => [
    `Test\tUnits\tReference\t${heads.join("\t")}`,
    `Albumin\tg/dL\t3.5-5.0\t${heads.map((_, i) => `4.${i}`).join("\t")}`,
  ];

  it("a report that says its dates are day first is read so, in a table's heads and beside a label", () => {
    for (const says of ["Dates are day/month/year", "Date format: DD/MM/YYYY", "Fechas: día/mes/año"])
      expect(opened(...TREND("10/02/2026", "08/04/2026"), says), says).toEqual([
        ["Albumin", "4.0", "2026-02-10", false],
        ["Albumin", "4.1", "2026-04-08", false],
      ]);
    expect(
      opened(
        "All dates DD/MM/YYYY",
        "Collected: 03/04/2026",
        "Test\tResult\tUnits\tReference Range",
        "Albumin\t4.1\tg/dL\t3.5-5.0",
      ),
    ).toEqual([["Albumin", "4.1", "2026-04-03", false]]);
    // One that says month first is read so, whatever else the page holds.
    expect(
      opened(...TREND("10/02/2026", "08/04/2026"), "Dates are MM/DD/YYYY", "Printed 25/12/2026"),
    ).toEqual([
      ["Albumin", "4.0", "2026-10-02", false],
      ["Albumin", "4.1", "2026-08-04", false],
    ]);
  });

  it("date columns that run in time order only one way round are read that way", () => {
    // Day first: January, March, May. Month first they would run December, September, November.
    expect(
      opened(...TREND("12/01/2026", "09/03/2026", "11/05/2026")).map(([, , day, doubt]) => [day, doubt]),
    ).toEqual([
      ["2026-01-12", false],
      ["2026-03-09", false],
      ["2026-05-11", false],
    ]);
    // Month first, the newest first.
    expect(
      opened(...TREND("03/04/2026", "02/03/2026", "01/05/2026")).map(([, , day, doubt]) => [day, doubt]),
    ).toEqual([
      ["2026-03-04", false],
      ["2026-02-03", false],
      ["2026-01-05", false],
    ]);
  });

  it("with nothing said, date columns are read month first, sure: two of them, or any that run in time order so", () => {
    for (const heads of [
      ["03/04/2026", "05/06/2026"],
      ["01/02/2026", "02/03/2026", "03/04/2026"],
    ])
      expect(
        opened(...TREND(...heads)).map(([, , day, doubt]) => [day, doubt]),
        heads.join(),
      ).toEqual(heads.map((head) => [`2026-${head.slice(0, 2)}-${head.slice(3, 5)}`, false]));
    // A head that can only be month first is no proof of day first for the others.
    expect(
      opened(...TREND("01/15/2026", "02/03/2026", "03/04/2026")).map(([, , day, doubt]) => [day, doubt]),
    ).toEqual([
      ["2026-01-15", false],
      ["2026-02-03", false],
      ["2026-03-04", false],
    ]);
  });

  it("a head with the year first reads one way, and beside a date that can't be U.S. time order alone gives the days", () => {
    expect(
      opened(...TREND("2026-01-15", "02/03/2026", "03/04/2026")).map(([, , day, doubt]) => [day, doubt]),
    ).toEqual([
      ["2026-01-15", false],
      ["2026-02-03", false],
      ["2026-03-04", false],
    ]);
    // Month first by time order (day first they would run May, March, April), though the page prints 25/12.
    expect(
      opened("Printed 25/12/2026", ...TREND("01/05/2026", "02/03/2026", "03/04/2026")).map(
        ([, , day, doubt]) => [day, doubt],
      ),
    ).toEqual([
      ["2026-01-05", false],
      ["2026-02-03", false],
      ["2026-03-04", false],
    ]);
    // Two columns there prove nothing: no day.
    expect(
      opened("Printed 25/12/2026", ...TREND("01/05/2026", "02/03/2026")).map(([, , day]) => day),
    ).toEqual([undefined, undefined]);
  });

  it("three date columns that run in time order neither way keep each its day as read, in doubt", () => {
    expect(
      opened(...TREND("05/01/2026", "01/05/2026", "03/02/2026")).map(([, , day, doubt]) => [day, doubt]),
    ).toEqual([
      ["2026-05-01", "day"],
      ["2026-01-05", "day"],
      ["2026-03-02", "day"],
    ]);
  });

  it("what a page says of its dates' order holds for that page: on the file's other pages a date that reads two ways asks", () => {
    const pages = (...texts: string[][]) =>
      readAsIs({
        lines: texts.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.values.day, row.reading.unsure.join()]);
    const table = (name: string) => ["Test\tResult\tUnits\tReference Range", `${name}\t4.1\tg/dL\t3.5-5.0`];
    expect(
      pages(
        ["All dates DD/MM/YYYY", "Collected: 03/04/2026", ...table("Albumin")],
        ["Collected: 05/06/2026", ...table("Globulin")],
      ),
    ).toEqual([
      ["Albumin", "2026-04-03", ""],
      ["Globulin", undefined, "day"],
    ]);
  });

  it("a footnote's lone letter after a name is off the name where the page has its footnote, else the name is for a look", () => {
    const page = (...notes: string[]) =>
      readAsIs({
        lines: typed(
          "Collected: 03/14/2026",
          "Test\tResult\tFlag\tUnits\tReference",
          "Albumin a\t4.1\t\tg/dL\t3.5-5.0",
          "Calcium b\t9.4\t\tmg/dL\t8.6-10.2",
          "Sodium\t140\t\tmmol/L\t135-145",
          "Chloride\t101\t\tmmol/L\t98-107",
          ...notes,
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.values.flag ?? null, row.reading.unsure.join()]);
    expect(page("a Sent to a reference laboratory", "b Calculated value")).toEqual([
      ["Albumin", null, ""],
      ["Calcium", null, ""],
      ["Sodium", null, ""],
      ["Chloride", null, ""],
    ]);
    // A footnote's words set no flag; one that speaks of a flag the row doesn't show leaves the flag for a look.
    expect(
      page("a This assay may give abnormal results with biotin", "b Calculated value").slice(0, 2),
    ).toEqual([
      ["Albumin", null, "flag"],
      ["Calcium", null, ""],
    ]);
    // Two words under a row may be the end of its name: no footnote.
    expect(
      readAsIs({
        lines: typed(
          "Collected: 03/14/2026",
          "Test\tResult\tFlag\tUnits\tReference",
          "Hepatitis B\tNegative\t\t\tNegative",
          "e Antigen",
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.unsure.join()]),
    ).toEqual([["Hepatitis B e Antigen", "name"]]);
    // No footnote for the letter: nothing says what it is.
    expect(page("b Calculated value").slice(0, 2)).toEqual([
      ["Albumin a", null, "name"],
      ["Calcium", null, ""],
    ]);
  });
});

describe("a column of earlier results", () => {
  const read = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.flag ?? null,
      row.reading.values.day,
      row.doubt ?? null,
    ]);
  const TABLE = [
    "Test\tPrevious\tCurrent\tFlag\tUnits\tReference",
    "Albumin\t4.4\t4.1\t\tg/dL\t3.5-5.0",
    "Calcium\t\t9.4\t\tmg/dL\t8.6-10.2",
    "Ferritin\t12 L\t\t\tng/mL\t30-400",
    "Sodium\t131\t147\tH\tmmol/L\t135-145",
  ];

  it("gives a past result for each value, on the day the page names for the column, never ticked", () => {
    for (const named of [
      "Previous results of 18 Mar 2026",
      "Prior results from 03/18/2026",
      "Previous: 2026-03-18",
    ])
      expect(read("Collected: 09/16/2026", named, ...TABLE), named).toEqual([
        ["Albumin", "4.1", null, "2026-09-16", null],
        ["Albumin", "4.4", null, "2026-03-18", "past"],
        ["Calcium", "9.4", null, "2026-09-16", null],
        ["Ferritin", "12", "low", "2026-03-18", "past"],
        // The flag's column is this report's, never the earlier result's.
        ["Sodium", "147", "high", "2026-09-16", null],
        ["Sodium", "131", null, "2026-03-18", "past"],
      ]);
  });

  it("gives none where the page names no day for it, two days, or one whose order can't be told", () => {
    const now = [
      ["Albumin", "4.1", null, "2026-09-16", null],
      ["Calcium", "9.4", null, "2026-09-16", null],
      ["Sodium", "147", "high", "2026-09-16", null],
    ];
    expect(read("Collected: 09/16/2026", ...TABLE)).toEqual(now);
    expect(
      read(
        "Collected: 09/16/2026",
        "Previous results of 18 Mar 2026",
        "Prior results from 02/11/2026",
        ...TABLE,
      ),
    ).toEqual(now);
    expect(
      read("Collected: 16/09/2026", "Previous results of 03/04/2026", ...TABLE).map(([name, result]) => [
        name,
        result,
      ]),
    ).toEqual(now.map(([name, result]) => [name, result]));
  });
});

describe("a row's own date beside the page's (B-3718, B-3719)", () => {
  const opened = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.day,
      row.doubt ? row.reading.unsure.join() || "row" : false,
    ]);
  const HEAD = "Test\tResult\tUnits\tReference Range\tDate";

  it("a two-way date on a row's line is waived only for the row whose day was given from it", () => {
    // Beside a date that can't be U.S., the row's 03/04/2026 may be April 3: not the page's March 4 for sure.
    expect(
      opened(
        "Printed 25/12/2026",
        "Collected: 2026-03-04",
        HEAD,
        "Sodium\t139\tmmol/L\t135 - 145\t03/04/2026",
      )[0]![2],
    ).not.toBe(false);
  });

  it("rows that print the page's one two-way date again wait for the one pick with the rest", () => {
    expect(
      opened(
        "Fecha de toma: 03/04/2026",
        "Prueba\tResultado\tUnidades\tValores de referencia\tFecha",
        "Sodio\t139\tmmol/L\t135 - 145\t03/04/2026",
        "Glucosa\t92\tmg/dL\t70 - 99\t03/04/2026",
      ),
    ).toEqual([
      ["Sodio", undefined, "day"],
      ["Glucosa", undefined, "day"],
    ]);
  });
});

describe("each date is read in its own page's order, whatever page was read last", () => {
  const days = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [row.reading.values.name, row.reading.values.day]);
  const US = ["Dates MM/DD/YYYY", "Albumin", "03/04/2026", "4.1 g/dL", "Reference: 3.5-5.0"];
  const DMY = ["Dates DD/MM/YYYY", "Calcium", "05/06/2026", "9.4 mg/dL", "Reference: 8.6-10.2"];

  it("a date alone in a block is read as its page says, with a page of the other order behind or before", () => {
    expect(days(US)).toEqual([["Albumin", "2026-03-04"]]);
    expect(days(US, DMY)).toEqual([
      ["Albumin", "2026-03-04"],
      ["Calcium", "2026-06-05"],
    ]);
    expect(days(DMY, US)).toEqual([
      ["Calcium", "2026-06-05"],
      ["Albumin", "2026-03-04"],
    ]);
  });

  it("a date alone on one page is never the day of a block on another", () => {
    expect(days(["Sodium", "140 mmol/L", "Reference: 135-145"], ["2026-03-04", "Potassium"])[0]).toEqual([
      "Sodium",
      undefined,
    ]);
  });

  it("beside date columns that ask their order, a column whose head reads one way is sure", () => {
    const rows = readAsIs({
      lines: typed(
        "Test\tUnits\tReference\t02/03/2026\t4 Mar 2026\t2026-01-15",
        "Chloride\tmmol/L\t98-107\t100\t101\t102",
      ),
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.day, row.reading.unsure.includes("day")])).toEqual([
      ["2026-02-03", true],
      ["2026-03-04", false],
      ["2026-01-15", false],
    ]);
  });
});

describe("a range printed before its value", () => {
  const read = (...lines: string[]) =>
    readAsIs({ lines: typed("Date collected: 2026-04-09", ...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.unit,
      row.reading.values.low ?? row.reading.values.rangeText,
      row.reading.values.flag ?? null,
      row.doubt ?? null,
    ]);

  it("is the value's range, its unit the value's, and the name ends before the bracket", () => {
    expect(
      read(
        "Glucose (70-99 mg/dL)  104 H",
        "Creatinine (0.70-1.30 mg/dL)  0.99",
        "HDL cholesterol (> 40 mg/dL)  52",
        "Ferritin [30-400] 12 ng/mL L",
      ),
    ).toEqual([
      ["Glucose", "104", "mg/dL", "70", "high", null],
      ["Creatinine", "0.99", "mg/dL", "0.70", null, null],
      ["HDL cholesterol", "52", "mg/dL", "> 40", null, null],
      ["Ferritin", "12", "ng/mL", "30", "low", null],
    ]);
  });

  it("leaves a bracket that is part of the name in the name", () => {
    expect(read("Vitamin D (25-OH) 31 ng/mL (30-100)", "Glucose (fasting) 92 mg/dL (70-99)")).toEqual([
      ["Vitamin D (25-OH)", "31", "ng/mL", "30", null, null],
      ["Glucose (fasting)", "92", "mg/dL", "70", null, null],
    ]);
  });
});

describe("a page's edge parts what stands on either side of it", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [row.reading.values.name, row.reading.values.day, row.reading.unsure.includes("day")]);
  const H = "Test\tResult\tUnits\tReference Range";

  it("date columns give their days on their header's page alone", () => {
    expect(
      read(
        ["Test\t2026-01-09\tUnits\tReference", "Chloride\t101\tmmol/L\t98-107"],
        ["Collected: 2026-03-04", "Sodium\t140\tmmol/L\t135-145", "Potassium\t4.2\tmmol/L\t3.5-5.1"],
      ),
    ).toEqual([
      ["Chloride", "2026-01-09", false],
      ["Sodium", "2026-03-04", false],
      ["Potassium", "2026-03-04", false],
    ]);
  });

  it("a stacked block ends with its page, and takes no day from the next", () => {
    expect(
      read(
        ["Collected: 2026-03-04", "Sodium", "140 mmol/L", "Reference: 135-145"],
        ["Normal", "Collected: 2026-01-09", "Albumin", "4.1 g/dL", "Reference: 3.5-5.0"],
      ),
    ).toEqual([
      ["Sodium", "2026-03-04", false],
      ["Albumin", "2026-01-09", false],
    ]);
  });

  it("a label at a page's foot names no date at the next page's head, nor does a line there change a label under it", () => {
    expect(
      read(
        ["Dates DD/MM/YYYY", H, "Sodium\t140\tmmol/L\t135-145", "Collected:"],
        ["01/09/2026", H, "Chloride\t101\tmmol/L\t98-107"],
      )[0],
    ).toEqual(["Sodium", undefined, true]);
    expect(
      read(
        ["Collected: 2026-01-09", H, "Chloride\t101\tmmol/L\t98-107", "Report date:"],
        ["Collected", "03/04/2026", H, "Sodium\t140\tmmol/L\t135-145"],
      )[1],
    ).toEqual(["Sodium", "2026-03-04", false]);
    expect(
      read(
        ["Collected: 2026-01-09", "Albumin", "4.1 g/dL", "Reference: 3.5-5.0", "Page 1 of 2"],
        ["2026-03-04", "Calcium", "9.4 mg/dL", "Reference: 8.6-10.2"],
      )[1],
    ).toEqual(["Calcium", "2026-03-04", false]);
  });

  it("a date alone over a block is no day where the page's named date can't be read: the day is asked", () => {
    expect(
      read(
        ["Collected: 01/09/2026", "4 Mar 2026", "Albumin", "4.1 g/dL", "Reference: 3.5-5.0"],
        ["Collected: 25/03/2026", H, "Chloride\t101\tmmol/L\t98-107"],
      )[0],
    ).toEqual(["Albumin", undefined, true]);
  });

  it("a row with no header is read by its own page's legend, whichever page was read last", () => {
    const A = ["Collected: 2026-03-04", "Potassium* 4.2 mmol/L 3.5-5.1", "* Sent to a reference laboratory"];
    const B = ["Collected: 2026-01-09", "Albumin* 4.1 g/dL 3.5-5.0", "Calcium 9.4 mg/dL 8.6-10.2"];
    // The star is off the name on both pages; only where no legend says it is a note is the flag for a look.
    const starred = (...pages: string[][]) =>
      readAsIs({
        lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.unsure.includes("flag")]);
    expect(starred(A, B)).toEqual([
      ["Potassium", false],
      ["Albumin", true],
      ["Calcium", false],
    ]);
    expect(starred(B, A)).toEqual([
      ["Albumin", true],
      ["Calcium", false],
      ["Potassium", false],
    ]);
  });
});

describe("date columns that go on over a page", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.day,
      !!row.doubt,
    ]);
  const HEAD = ["Test\t2026-01-09\t2026-02-10\tUnits\tReference", "Chloride\t101\t102\tmmol/L\t98-107"];

  it("still read the next page's rows that fit them, each day for a look", () => {
    expect(read(HEAD, ["Sodium\t140\t141\tmmol/L\t135-145"]).slice(2)).toEqual([
      ["Sodium", "140", "2026-01-09", true],
      ["Sodium", "141", "2026-02-10", true],
    ]);
  });

  it("end at a page that names its own day of taking", () => {
    expect(
      read(HEAD, [
        "Collected: 2026-03-04",
        "Sodium\t140\tmmol/L\t135-145",
        "Potassium\t4.2\tmmol/L\t3.5-5.1",
      ]).slice(2),
    ).toEqual([
      ["Sodium", "140", "2026-03-04", false],
      ["Potassium", "4.2", "2026-03-04", false],
    ]);
  });
});

describe("a page with no header behind a page with a table (B-3726)", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [row.reading.values.name, row.reading.values.result, !!row.doubt]);
  const TABLE = [
    "Collected: 2026-03-04",
    "Test\tResult\tUnits\tReference Range",
    "Albumin\t4.1\tg/dL\t3.5-5.0",
    "Bilirubin\t0.8\tmg/dL\t0.2-1.2",
  ];
  const LINES = [
    "Sodium 140 mmol/L (135-145)",
    "Potassium 4.2 mmol/L (3.5-5.1)",
    "Glucose 104 mg/dL (70-99) H",
  ];

  it("keeps its rows, for a look, as it has them alone", () => {
    const alone = read(LINES);
    expect(alone).toEqual([
      ["Sodium", "140", true],
      ["Potassium", "4.2", true],
      ["Glucose", "104", true],
    ]);
    expect(read(TABLE, LINES).slice(2)).toEqual(alone);
    expect(read(LINES, TABLE).slice(0, 3)).toEqual(alone);
  });

  it("still reads by the table's columns the rows that fit them, and by its shape a line that doesn't", () => {
    expect(read(TABLE, ["Chloride\t101\tmmol/L\t98-107", ...LINES]).map(([name]) => name)).toEqual([
      "Albumin",
      "Bilirubin",
      "Chloride",
      "Sodium",
      "Potassium",
      "Glucose",
    ]);
  });
});

describe("what a page takes from the whole file (B-3736)", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.day,
      row.reading.unsure.includes("day"),
    ]);
  const DAY_FIRST = ["Collected: 25/03/2026", "Iron 88 ug/dL 60-170", "Zinc 80 ug/dL 60-120"];

  it("a test stacked once on each of three pages is no label: its rows stay, and no other row's day changes", () => {
    const A = [
      "Collected: 2026-03-04",
      "Sodium",
      "140 mmol/L",
      "Reference: 135-145",
      "Reported: 2026-03-06",
      "Albumin",
      "4.1 g/dL",
      "Reference: 3.5-5.0",
    ];
    const other = (day: string, value: string) => [
      `Collected: ${day}`,
      "Sodium",
      `${value} mmol/L`,
      "Reference: 135-145",
    ];
    const alone = read(A);
    expect(alone).toEqual([
      ["Sodium", "140", "2026-03-04", false],
      ["Albumin", "4.1", undefined, true],
    ]);
    expect(read(other("2026-01-09", "141"), A, other("2026-02-09", "142"))).toEqual([
      ["Sodium", "141", "2026-01-09", false],
      ...alone,
      ["Sodium", "142", "2026-02-09", false],
    ]);
  });

  it("a field's label once on each page still ends a block on its own page", () => {
    const A = [
      "Collected: 2026-03-04",
      "Albumin",
      "4.1 g/dL",
      "Reference: 3.5-5.0",
      "Draw site: left arm",
      "2026-02-02",
      "Normal",
    ];
    const B = [
      "Collected: 2026-01-09",
      "Chloride",
      "101 mmol/L",
      "Reference: 98-107",
      "Draw site: right arm",
    ];
    expect(read(A, B)[0]).toEqual(read(A)[0]);
    expect(read(B, A)[1]).toEqual(read(A)[0]);
  });

  it("a block's own date that can't be read for sure asks: no earlier date takes its place", () => {
    for (const A of [
      ["Collected", "2026-03-04", "Calcium", "05/06/2026", "9.4 mg/dL", "Reference: 8.6-10.2"],
      [
        "2026-03-04",
        "Albumin",
        "4.1 g/dL",
        "Reference: 3.5-5.0",
        "05/06/2026",
        "Calcium",
        "9.4 mg/dL",
        "Reference: 8.6-10.2",
      ],
    ]) {
      expect(read(A).at(-1)).toEqual(["Calcium", "9.4", "2026-05-06", false]);
      expect(read(A, DAY_FIRST).find(([name]) => name === "Calcium")).toEqual([
        "Calcium",
        "9.4",
        undefined,
        true,
      ]);
      expect(read(DAY_FIRST, A).at(-1)).toEqual(["Calcium", "9.4", undefined, true]);
    }
  });

  it("a row whose date its own table gives still counts as read under the page's date where that date can't be read", () => {
    const A = (between: string) => [
      "Collected: 2026-03-04",
      "Date\tGlucose (mmol/L)\tAlbumin (mg/dL)",
      "05/06/2026\t101\t102",
      between,
      "Ferritin",
      "310 ng/mL",
      "Reference: 100-900",
    ];
    for (const between of ["Reported: 2026-01-09", "2026-01-09"]) {
      const ferritin = read(A(between)).at(-1);
      expect(
        read(A(between), DAY_FIRST).find(([name]) => name === "Ferritin"),
        between,
      ).toEqual(ferritin);
      expect(read(DAY_FIRST, A(between)).at(-1), between).toEqual(ferritin);
    }
  });

  it("a page that says day first is weighed for the whole file, whatever language the page before it is in", () => {
    const B = ["Prueba\tResultado\tUnidades\tReferencia", "Cloruro\t101\tmmol/L\t98-107"];
    const A1 = ["Dates are DD/MM/YYYY", "Maple Example Laboratory"];
    const A2 = [
      "Collected: 03/04/2026",
      "Test\tResult\tUnits\tReference Range",
      "Sodium\t140\tmmol/L\t135-145",
    ];
    expect(read(A1, A2).at(-1)).toEqual(["Sodium", "140", undefined, true]);
    expect(read(B, A1, A2).at(-1)).toEqual(["Sodium", "140", undefined, true]);
  });
});

describe("a later page of the same report", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [row.reading.values.name, row.reading.values.day, row.reading.unsure.includes("day")]);
  const H = "Test\tResult\tUnits\tReference Range";
  const first = (number: string, foot: string) => [
    "Maple Example Laboratory",
    `Accession No: ${number}`,
    "DOB: 03/14/1948",
    "Collected: 2026-03-04",
    H,
    "Sodium\t140\tmmol/L\t135-145",
    foot,
  ];
  const next = (number: string, foot: string, ...more: string[]) => [
    "Maple Example Laboratory",
    `Accession No: ${number}`,
    "DOB: 03/14/1948",
    ...more,
    H,
    "Albumin\t4.1\tg/dL\t3.5-5.0",
    foot,
  ];
  const ASKS = ["Albumin", undefined, true];

  it("has the first page's day on two proofs: its page number follows, and the report's number is the same", () => {
    expect(read(first("ZX-20041", "Page 1 of 2"), next("ZX-20041", "Page 2 of 2"))).toEqual([
      ["Sodium", "2026-03-04", false],
      ["Albumin", "2026-03-04", false],
    ]);
    expect(
      read(first("ZX-20041", "Page 1 of 3"), next("ZX-20041", "Page 2 of 3"), [
        "Accession No: ZX-20041",
        H,
        "Calcium\t9.4\tmg/dL\t8.6-10.2",
        "Page 3 of 3",
      ]).at(-1),
    ).toEqual(["Calcium", "2026-03-04", false]);
  });

  it("asks its day with one proof alone, or with a date of its own", () => {
    expect(read(first("ZX-20041", "Page 1 of 2"), next("ZX-20077", "Page 2 of 2"))[1]).toEqual(ASKS);
    expect(read(first("ZX-20041", "Page 1 of 2"), next("ZX-20041", "Page 1 of 2"))[1]).toEqual(ASKS);
    expect(read(first("ZX-20041", "Page 1 of 3"), next("ZX-20041", "Page 2 of 2"))[1]).toEqual(ASKS);
    expect(read(first("ZX-20041", ""), next("ZX-20041", ""))[1]).toEqual(ASKS);
    expect(
      read(first("ZX-20041", "Page 1 of 2"), next("ZX-20041", "Page 2 of 2", "Reported: 2026-03-09"))[1],
    ).toEqual(ASKS);
  });

  it("asks where the first page's own day isn't sure", () => {
    const two = [...first("ZX-20041", "Page 1 of 2")];
    two.splice(6, 0, "Collected: 2026-02-01", "Calcium\t9.4\tmg/dL\t8.6-10.2");
    expect(read(two, next("ZX-20041", "Page 2 of 2")).at(-1)).toEqual(ASKS);
  });
});

describe("a word alone under a column that isn't the names' (B-3717)", () => {
  const names = (lines: ReturnType<typeof at>[]) =>
    readAsIs({ lines, barcodes: [] }).map((row) => row.reading.values.name);
  const table = (word: string, x: number) => [
    at(0, 0, "Collected: 2026-03-04"),
    ...["Test", "Result", "Units", "Reference Range"].map((head, i) => at(i * 200, 1, head)),
    ...["LDL Cholesterol", "131", "mg/dL", "<100"].map((cell, i) => at(i * 200, 2, cell)),
    at(x, 3, word),
    ...["Sodium", "140", "mmol/L", "135-145"].map((cell, i) => at(i * 200, 4, cell)),
    ...["Potassium", "4.2", "mmol/L", "3.5-5.1"].map((cell, i) => at(i * 200, 5, cell)),
  ];

  it("is no heading that ends the results: the rows under it are still read", () => {
    expect(names(table("Goal", 600))).toEqual(["LDL Cholesterol", "Sodium", "Potassium"]);
  });

  it("is one where the names stand", () => {
    expect(names(table("Medications", 0))).toEqual(["LDL Cholesterol"]);
  });

  // A range set to the right of its column, or in its middle, wraps under where it ends, or under its middle.
  it("is the cell's end too where it ends with the cell over it, or stands under its middle", () => {
    const wide = (word: ReturnType<typeof at>, page?: number) =>
      readAsIs({
        lines: [
          at(0, 0, "Collected: 2026-03-04"),
          ...["Test", "Result", "Units", "Reference Range"].map((head, i) => at(i * 200, 1, head)),
          ...["LDL Cholesterol", "131", "mg/dL", "<100 mg/dL"].map((cell, i) => at(i * 200, 2, cell)),
          word,
          ...["Sodium", "140", "mmol/L", "135-145"].map((cell, i) => at(i * 200, 4, cell)),
        ].map((line, i) => (page === undefined ? line : { ...line, page: i < 9 ? 0 : page })),
        barcodes: [],
      }).map((row) => row.reading.values.name);
    expect(wide(at(660, 3, "Goal"))).toEqual(["LDL Cholesterol", "Sodium"]);
    expect(wide(at(630, 3, "Goal"))).toEqual(["LDL Cholesterol", "Sodium"]);
    // Lined up with nothing, it is a heading.
    expect(wide(at(520, 3, "Goal"))).toEqual(["LDL Cholesterol"]);
    // Wrapped over the page's end, it is still the cell's.
    expect(wide(at(600, 0, "Goal"), 1)).toEqual(["LDL Cholesterol", "Sodium"]);
  });
});

describe("a range said in words on a result's own card", () => {
  it("is no test of its own, and puts the card's range in doubt by name", () => {
    const rows = readAsIs({
      lines: typed(
        "Collected: 2026-03-04",
        "Sodium",
        "140 mmol/L",
        "Normal range: 135 - 145 mmol/L",
        "Glucose",
        "104 mg/dL",
        "Below 100 is normal; 100 to 125 is prediabetes",
        "Calcium",
        "9.4 mg/dL",
        "Reference: 8.6-10.2",
      ),
      barcodes: [],
    });
    expect(rows.map((row) => [row.reading.values.name, row.reading.unsure, !!row.doubt])).toEqual([
      ["Sodium", [], false],
      ["Glucose", ["rangeText"], true],
      ["Calcium", [], false],
    ]);
    expect(rows[1]!.source).toContain("Below 100 is normal");
  });
});

describe("what a reader set to break the new rules found", () => {
  const read = (...pages: string[][]) =>
    readAsIs({
      lines: pages.flatMap((lines, page) => typed(...lines).map((line) => ({ ...line, page }))),
      barcodes: [],
    }).map((row) => [
      row.reading.values.name,
      row.reading.values.result,
      row.reading.values.day,
      row.doubt ?? null,
    ]);
  const C = "Collected: 03/14/2026";
  const DAY = "2026-03-14";

  it("a value before the bracket is the value: the bracket's range is not printed first", () => {
    expect(
      read([
        C,
        "WBC 6.2 (4.0-11.0) 10^3/uL",
        "WBC 12.2 H (4.0-11.0) 10^3/uL",
        "Hemoglobin 13.1 (12.0-16.0) g/dL",
        "RBC 4.5 (3.8-5.2) 10 6/uL",
        "Cholesterol 180 (100-199) 175 mg/dL",
      ]),
    ).toEqual([
      ["WBC", "6.2", DAY, null],
      ["WBC", "12.2", DAY, null],
      ["Hemoglobin", "13.1", DAY, null],
      // What follows the range is nobody's: for a look, the value still the one before the bracket.
      ["RBC", "4.5", DAY, "unsure"],
      ["Cholesterol", "180", DAY, "unsure"],
    ]);
  });

  it("a bracket of the name, of ages, or before a second test is no range printed first", () => {
    const rows = read([
      C,
      "HPV (16-18) Negative",
      "Testosterone (18-49 yrs) 450 ng/dL 264-916",
      "Sodium (135-145) 140 Potassium (3.5-5.1) 4.2",
      "Albumin 4.1 g/dL 3.5-5.0",
    ]);
    expect(rows).toEqual([
      ["HPV (16-18)", "Negative", DAY, "unsure"],
      ["Testosterone (18-49 yrs)", "450", DAY, null],
      ["Sodium (135-145)", "140", DAY, "unsure"],
      ["Albumin", "4.1", DAY, null],
    ]);
  });

  it("on a later page a range in words fits its column, and no row is dropped", () => {
    const S = "Specimen: 073-555-0101-0";
    expect(
      read(
        [
          S,
          "Page 1 of 2",
          C,
          "Test\tResult\tFlag\tUnits\tReference Interval",
          "WBC\t6.2\t\tx10E3/uL\t3.4-10.8",
        ],
        [
          S,
          "Page 2 of 2",
          "Neutrophils\t58\t\t%\tNot Estab.",
          "Protein\tNegative\t\tmg/dL\tNegative",
          "LDL\t99\t\tmg/dL\tSee note",
        ],
      ).map(([name, result]) => [name, result]),
    ).toEqual([
      ["WBC", "6.2"],
      ["Neutrophils", "58"],
      ["Protein", "Negative"],
      ["LDL", "99"],
    ]);
  });

  it("on a later page an earlier result is never this report's where the row has none of its own", () => {
    expect(
      read(
        [
          "Accession: AB12345",
          "Page 1 of 2",
          C,
          "Test\tResult\tPrevious\tUnits\tReference",
          "Glucose\t104\t98\tmg/dL\t70-99",
        ],
        [
          "Accession: AB12345",
          "Page 2 of 2",
          "Potassium\t\t4.2\tmmol/L\t3.5-5.1",
          "TSH\tPending\t2.1\tmIU/L\t0.4-4.0",
          "Calcium\t9.1\t9.4\tmg/dL\t8.5-10.5",
        ],
      ),
    ).toEqual([
      ["Glucose", "104", DAY, null],
      ["Calcium", "9.1", DAY, null],
    ]);
  });

  it("a later page has the first page's day only on a report's own number, and never with a date of its own", () => {
    const pages = (number: string, ...more: string[]) =>
      read(
        [number, C, "Page 1 of 2", "Test\tResult\tUnits\tReference", "Glucose\t104\tmg/dL\t70-99"],
        [number, ...more, "Page 2 of 2", "Test\tResult\tUnits\tReference", "Calcium\t9.1\tmg/dL\t8.5-10.5"],
      )[1];
    expect(pages("Accession No: ZX-20041")).toEqual(["Calcium", "9.1", DAY, null]);
    for (const number of [
      "Lab Report 2026",
      "Order: 80053",
      "Report No. LAB-200",
      "Specimen: serum-1",
      "To report: 555-0142",
    ])
      expect(pages(number), number).toEqual(["Calcium", "9.1", undefined, "unsure"]);
    for (const dated of ["Date of Service 04/20/2026", "Specimen received 04/20/2026"])
      expect(pages("Accession No: ZX-20041", dated), dated).toEqual(["Calcium", "9.1", undefined, "unsure"]);
  });

  it("only a line that names the earlier results' day and nothing else gives past results", () => {
    const table = ["Test\tResult\tPrevious\tUnits\tReference", "Glucose\t104\t98\tmg/dL\t70-99"];
    for (const line of [
      "Smith, Prior 01/22/1960",
      "DOB of Last 01/22/1960",
      "Previous visit: 01/22/2026",
      "Results differ from prior 03/14/2026",
    ])
      expect(read([C, line, ...table]), line).toEqual([["Glucose", "104", DAY, null]]);
    expect(read([C, "Previous results of 01/22/2026", ...table])).toEqual([
      ["Glucose", "104", DAY, null],
      ["Glucose", "98", "2026-01-22", "past"],
    ]);
  });

  it("a page's own word on its dates' order still holds beside a printing's date", () => {
    const table = ["Collected: 03/04/2026", "Test\tResult\tUnits\tReference", "Glucose\t104\tmg/dL\t70-99"];
    expect(read(["All dates DD/MM/YYYY. Printed 05/06/2026", ...table])).toEqual([
      ["Glucose", "104", "2026-04-03", null],
    ]);
    expect(read(["DOB (DD/MM/YYYY): 01/02/1980", ...table])).toEqual([
      ["Glucose", "104", undefined, "unsure"],
    ]);
  });
});

describe("a date that reads two ways rides on its rows as printed, for the review to ask by", () => {
  const asked = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      row.reading.values.name,
      row.reading.values.day,
      row.reading.values.dayAsked,
    ]);
  const HEADS = "Prueba\tResultado\tUnidades\tValores de referencia";
  const US = "Test\tResult\tUnits\tReference Range";

  it("the page's one date of taking: no day, the date as printed and its page", () => {
    expect(asked("Fecha de toma: 03/04/2026", HEADS, "Sodio\t139\tmmol/L\t135 - 145")).toEqual([
      ["Sodio", undefined, "03/04/2026\n0"],
    ]);
    // Printed again on the row's own line, it is the same question.
    expect(
      asked("Fecha de toma: 03/04/2026", `${HEADS}\tFecha`, "Sodio\t139\tmmol/L\t135 - 145\t03/04/2026"),
    ).toEqual([["Sodio", undefined, "03/04/2026\n0"]]);
  });

  it("a date that reads two ways beside one that reads one way, on the guessed day: two days of taking, each row for a look, none asked", () => {
    const state = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
        row.reading.values.name,
        !!row.doubt,
        row.reading.values.dayAsked,
      ]);
    const [glucosa, sodio] = ["Glucosa\t95\tmg/dL\t70-99", "Sodio\t139\tmmol/L\t135-145"];
    const both = [
      ["Glucosa", true, undefined],
      ["Sodio", true, undefined],
    ];
    // Each date under its rows; then the same with the dates the other way about.
    expect(
      state(HEADS, glucosa, "Fecha de toma: 4 mar 2026", HEADS, sodio, "Fecha de toma: 03/04/2026"),
    ).toEqual(both);
    expect(
      state(HEADS, glucosa, "Fecha de toma: 03/04/2026", HEADS, sodio, "Fecha de toma: 4 mar 2026"),
    ).toEqual(both);
    // A dated line between two tables: the second table's rows aren't the first date's to ask about, and
    // never take its answer.
    const visit = readAsIs({
      lines: typed(
        ...["Collected: 03/04/2026", US, "Glucose\t95\tmg/dL\t70-99", "Visit on 4 Mar 2026", US],
        "Sodium\t139\tmmol/L\t135-145",
      ),
      barcodes: [],
    })[1]!.reading.values;
    expect([visit.name, visit.dayAsked, visit.day ?? "2026-03-04"]).toEqual([
      "Sodium",
      undefined,
      "2026-03-04",
    ]);
  });

  it("date columns in no time order either way: each value its column's head", () => {
    expect(
      asked(
        "Test\t05/01/2026\t01/05/2026\t03/02/2026\tUnits\tReference Range",
        "Albumin\t4.0\t4.1\t4.2\tg/dL\t3.5-5.0",
      ),
    ).toEqual([
      ["Albumin", "2026-05-01", "05/01/2026\n0"],
      ["Albumin", "2026-01-05", "01/05/2026\n0"],
      ["Albumin", "2026-03-02", "03/02/2026\n0"],
    ]);
  });

  // An answer to the order proves a day only where the order is all that is in doubt.
  it("with anything else against the day, nothing is asked by it: the row keeps its doubt as it was", () => {
    const none = (...lines: string[]) => asked(...lines).map(([, , printed]) => printed);
    // Two dates of taking: either could claim a row.
    expect(
      none(
        "Fecha de toma: 03/04/2026",
        HEADS,
        "Sodio\t139\tmmol/L\t135 - 145",
        "Fecha de toma: 05.06.26",
        HEADS,
        "Glucosa\t92\tmg/dL\t70 - 99",
      ),
    ).toEqual([undefined, undefined]);
    expect(
      none(
        "Nacimiento: 25/01/1950",
        "Collected: 03/04/2026",
        "Collected: 02/12/2026",
        US,
        "Sodium\t139\tmmol/L\t135 - 145",
      ),
    ).toEqual([undefined]);
    expect(
      none(
        "Printed: 25/01/2026",
        "Collected: 03/04/2026",
        "Collected: 2026-02-12",
        US,
        "Sodium\t139\tmmol/L\t135 - 145",
      ),
    ).toEqual([undefined]);
    // A date under rows already read, with another table under it.
    expect(
      none(
        "Printed: 25/01/2026",
        US,
        "Sodium\t139\tmmol/L\t135 - 145",
        "Collected: 03/04/2026",
        US,
        "Glucose\t92\tmg/dL\t70 - 99",
      )[0],
    ).toBeUndefined();
    // A row's own date in some column: a printing's or a birth's as likely as the taking's.
    for (const head of ["Date", "Printed", "Date of birth"])
      expect(
        none("Printed 25/12/2025", `${US}\t${head}`, "Sodium\t139\tmmol/L\t135 - 145\t03/04/2026"),
        head,
      ).toEqual([undefined]);
    // A row that prints two dates of its own, neither the page's: the page's answer says nothing of them.
    expect(
      none(
        "Printed: 25/01/2026",
        "Collected: 03/04/2026",
        `${US}\tCollected\tReported`,
        "Sodium\t139\tmmol/L\t135 - 145\t05/06/2026\t07/06/2026",
      ),
    ).toEqual([undefined]);
    // A date column whose day is another column's as read month first: an answer would move both.
    expect(
      none(
        "Test\t05/01/2026\t01/05/2026\t2026-05-01\tUnits\tReference Range",
        "Albumin\t4.0\t4.1\t-\tg/dL\t3.5-5.0",
        "Sodium\t-\t-\t139\tmmol/L\t135-145",
      ).filter((one, at) => at !== 1),
    ).toEqual([undefined, undefined]);
    // Date columns on a later page than their header's.
    expect(
      readAsIs({
        lines: [
          ...typed(
            "Test\t05/01/2026\t01/05/2026\t03/02/2026\tUnits\tReference Range",
            "Albumin\t4.0\t4.1\t4.2\tg/dL\t3.5-5.0",
          ).map((line) => ({ ...line, page: 0 })),
          ...typed("Sodium\t139\t140\t141\tmmol/L\t135-145").map((line) => ({ ...line, page: 1 })),
        ],
        barcodes: [],
      })
        .filter((row) => row.reading.values.name === "Sodium")
        .map((row) => [row.reading.values.dayAsked, row.reading.unsure.includes("day")]),
    ).toEqual([
      [undefined, true],
      [undefined, true],
      [undefined, true],
    ]);
    // A day that is sure carries none.
    expect(asked("Collected: 03/04/2026", US, "Sodium\t139\tmmol/L\t135 - 145")).toEqual([
      ["Sodium", "2026-03-04", undefined],
    ]);
  });
});

describe("a later page's row under date columns", () => {
  const read = (...rows: string[]) =>
    readAsIs({
      lines: [
        ...typed(
          "Test\tUnits\tReference Range\t2026-03-04\t2026-01-10",
          "Free T4\tng/dL\t0.8-1.8\t1.1\t1.2",
        ).map((line) => ({ ...line, page: 0 })),
        ...typed(...rows).map((line) => ({ ...line, page: 1 })),
      ],
      barcodes: [],
    })
      .filter((row) => row.reading.values.name !== "Free T4")
      .map(({ reading: { values } }) => [values.name, values.result, values.unit]);

  it("a value printed as less or more than a number, with its flag, is a value: each column's is read", () => {
    expect(read("TSH\tmIU/L\t0.4-4.0\t<0.01 L\t2.1")).toEqual([
      ["TSH", "<0.01", "mIU/L"],
      ["TSH", "2.1", "mIU/L"],
    ]);
    expect(read("eGFR\tmL/min\t>59\t>60\t58 L")).toEqual([
      ["eGFR", ">60", "mL/min"],
      ["eGFR", "58", "mL/min"],
    ]);
  });
});

describe("what the review of the page-by-page rules found", () => {
  it("a third page has the day of the page right before it, never the first page's past another day", () => {
    const page = (n: number, name: string, ...dated: string[]) => [
      "Accession No: ZX-20041",
      ...dated,
      "Test\tResult\tUnits\tReference Range",
      `${name}\t4.1\tg/dL\t3.5-5.0`,
      `Page ${n} of 3`,
    ];
    const read = (...pages: string[][]) =>
      readAsIs({
        lines: pages.flatMap((lines, at) => typed(...lines).map((line) => ({ ...line, page: at }))),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.reading.values.day, row.reading.unsure.includes("day")]);
    expect(
      read(
        page(1, "Sodium", "Collected: 03/14/2026"),
        page(2, "Potassium", "Collected: 04/20/2026"),
        page(3, "Albumin"),
      ),
    ).toEqual([
      ["Sodium", "2026-03-14", false],
      ["Potassium", "2026-04-20", false],
      ["Albumin", "2026-04-20", false],
    ]);
    // With no day between them, the first page's still goes on to the third.
    expect(
      read(page(1, "Sodium", "Collected: 03/14/2026"), page(2, "Potassium"), page(3, "Albumin")).map(
        ([, day]) => day,
      ),
    ).toEqual(["2026-03-14", "2026-03-14", "2026-03-14"]);
  });

  it("a heading set in the middle of the page ends the results: what stands under it is no lab value", () => {
    const cells = (y: number, ...texts: string[]) => texts.map((text, i) => at(i * 200, y, text));
    const names = (word: ReturnType<typeof at>) =>
      readAsIs({
        lines: [
          at(0, 0, "Collected: 2026-03-04"),
          ...cells(1, "Test", "Result", "Units", "Reference Range"),
          ...cells(2, "Albumin", "4.1", "g/dL", "3.5-5.0"),
          word,
          ...cells(4, "Aspirin", "81", "mg"),
          ...cells(5, "Amlodipine", "5", "mg"),
        ],
        barcodes: [],
      }).map((row) => row.reading.values.name);
    expect(names(at(290, 3, "Medications"))).toEqual(["Albumin"]);
    expect(names(at(230, 3, "Medications"))).toEqual(["Albumin"]);
  });

  it("a bracket of numbers in a name stays the name's where a range stands after the value", () => {
    const [row] = readAsIs({
      lines: typed("Collected: 03/14/2026", "HIV (1-2) 0.04 S/CO <1.0", "Albumin 4.1 g/dL 3.5-5.0"),
      barcodes: [],
    });
    expect(row?.reading.values).toMatchObject({
      name: "HIV (1-2)",
      result: "0.04",
      unit: "S/CO",
      rangeText: "<1.0",
    });
    // That a range printed first is still read where none follows the value: the describe of that name, above.
  });
});

// Blind set labs18's ordinary reports: rows that opened unticked with nothing in doubt, a unit lost from a
// sentence, and ranges printed apart from their rows. Each page here is made up for its kind.
describe("an ordinary report's rows open ticked where nothing is in doubt", () => {
  const all = (text: Parameters<typeof readAsIs>[0]) =>
    readLabReport(text).map(
      (row) => `${row.doubt ? "? " : ""}${said({ ...row.reading.values, day: undefined })}`,
    );
  const pasted = (...lines: string[]) => all({ lines: typed(...lines), barcodes: [] });
  /** Cells parted by "|", each at its column's place. */
  const placed = (columns: readonly number[], ...lines: string[]) =>
    all({
      lines: lines.flatMap((line, y) =>
        line.split("|").flatMap((cell, x) => (cell.trim() ? [at(columns[x]!, y, cell.trim())] : [])),
      ),
      barcodes: [],
    });

  it("a portal's cards under the report's status line: the status is the page's, and no part of a card", () => {
    expect(
      pasted(
        "Lakeside Health Portal",
        "Home  Messages  Test Results  Visits",
        "Lipid Panel",
        "Collection date: 3/4/2026",
        "Status: Final",
        "LDL Cholesterol",
        "96 mg/dL",
        "Standard range: <100 mg/dL",
        "HDL Cholesterol",
        "38 mg/dL L",
        "Standard range: >40 mg/dL",
        "Triglycerides",
        "180 mg/dL H",
        "Standard range: <150 mg/dL",
      ),
    ).toEqual([
      "LDL Cholesterol 96 mg/dL <100",
      "HDL Cholesterol 38 mg/dL >40 low",
      "Triglycerides 180 mg/dL <150 high",
    ]);
  });

  it("a label alone beside a run of cards still shows them out of step", () => {
    expect(
      pasted("Sodium", "140 mmol/L", "Range: 135-145", "Potassium", "4.1 mmol/L", "Range: 3.5-5.1", "Result"),
    ).toEqual(["? Sodium 140 mmol/L 135-145", "? Potassium 4.1 mmol/L 3.5-5.1"]);
  });

  it("lines under a one-word panel's own header, and a note with a label's word under them", () => {
    expect(
      placed(
        [0, 260, 400],
        "Collected 03/04/2026 08:15",
        "CBC|Result|Range",
        "WBC|6.2 K/uL|4.0-11.0 K/uL",
        "Hemoglobin|13.9 g/dL|12.0-15.5 g/dL",
        "Hematocrit|41 %|36-46 %",
      ),
    ).toEqual(["WBC 6.2 K/uL 4.0-11.0", "Hemoglobin 13.9 g/dL 12.0-15.5", "Hematocrit 41 % 36-46"]);
    expect(
      placed(
        [0, 200, 300, 420, 520],
        "COLLECTED: 03/04/2026 08:15",
        "TEST|IN RANGE|OUT OF RANGE|UNITS|REFERENCE RANGE",
        "A/G RATIO|1.6|||1.0-2.5",
        "SODIUM|140||mmol/L|135-145",
        "POTASSIUM||5.6 H|mmol/L|3.5-5.1",
        "",
        "FASTING REFERENCE INTERVAL",
      ),
    ).toEqual([
      "A/G RATIO 1.6 1.0-2.5",
      "SODIUM 140 mmol/L 135-145", // The words right under the last row may be its name's end: that row alone is for a look, by its name.
      "? POTASSIUM 5.6 mmol/L 3.5-5.1 high",
    ]);
  });

  it("a card of a name over its value alone, right against a full card, is for a look and says so by its name", () => {
    const cards = (name: string) =>
      readAsIs({
        lines: typed(
          "Collection date: 3/4/2026",
          "Sodium",
          "140 mmol/L",
          "Standard range: 135 - 145 mmol/L",
          name,
          "72 mL/min/1.73m2",
          "Potassium",
          "4.2 mmol/L",
          "Standard range: 3.5 - 5.1 mmol/L",
        ),
        barcodes: [],
      }).map((row) => [row.reading.values.name, row.doubt ? row.reading.unsure.join() || "row" : ""]);
    // Nothing but where it stands shows the words over the value to be a test's name: a goal stands so too.
    for (const name of ["eGFR", "Goal", "Last visit", "Average"])
      expect(cards(name), name).toEqual([
        ["Sodium", ""],
        [name, "name"],
        ["Potassium", ""],
      ]);
    expect(pasted("Collection date: 3/4/2026", "eGFR", "72 mL/min/1.73m2")).toEqual([]);
  });

  it("what a reader set to break these rules found", () => {
    const D = "Collected: 03/04/2026";
    // A flag in words over each card shows the cards out of step: none is sure.
    expect(
      pasted(
        ...[D, "Out of range", "Glucose", "104 mg/dL", "70 - 99 mg/dL", "In range", "Sodium", "140 mmol/L"],
        ...["135 - 145 mmol/L", "Out of range", "Potassium", "5.6 mmol/L", "3.5 - 5.1 mmol/L"],
      ).filter((row) => !row.startsWith("? ")),
    ).toEqual([]);
    // So does a label with a value in words: each card would take the next one's.
    expect(
      pasted(
        ...[D, "Result: Detected", "Influenza A", "Result: Not detected", "Influenza B"],
        ...["Result: Not detected", "RSV"],
      ).filter((row) => !row.startsWith("? ")),
    ).toEqual([]);
    expect(
      pasted(
        ...[D, "Reference: Yellow", "Urine Color", "Yellow", "Reference: Clear", "Urine Appearance", "Clear"],
        ...["Reference: Negative", "Urine Protein", "Trace"],
      ).filter((row) => !row.startsWith("? ")),
    ).toEqual([]);
    // A flag's word under a row is no range, whatever the header's second line says.
    const flagged = pasted(
      ...[D, "Test\tResult", "Reference Range", "Glucose\t104 mg/dL", "Abnormal", "70 - 99"],
      ...["Sodium\t140 mmol/L", "135 - 145"],
    );
    expect(flagged.filter((row) => /Abnormal|Normal/.test(row) && !row.startsWith("? "))).toEqual([]);
    // Glucose is left with no range of its own, so no range in the table is sure.
    expect(flagged).toContain("? Sodium 140 mmol/L 135-145");
    // Two ranges alone under one row: nothing says which is the row's.
    expect(
      pasted(
        ...[D, "Test\tResult", "Reference Range", "Hemoglobin\t13.0 g/dL", "13.5 - 17.5", "12.0 - 15.5"],
        ...["Sodium\t140 mmol/L", "135 - 145"],
      ),
    ).toEqual(expect.arrayContaining(["? Hemoglobin 13.0 g/dL 13.5-17.5", "? Sodium 140 mmol/L 135-145"]));
    // Ranges printed over their rows, under such a heading: the heading says nothing, and each is for a look.
    expect(
      pasted(
        ...[D, "Test\tResult", "Reference Interval", "8.0 - 10.5", "Calcium\t9.4 mg/dL", "6.0 - 8.3"],
        ...["Total Protein\t7.0 g/dL", "3.5 - 5.0", "Albumin\t4.1 g/dL"],
      ).filter((row) => /\d-\d/.test(row) && !row.startsWith("? ")),
    ).toEqual([]);
    // "High normal" says where in its range a value stands: no flag.
    for (const line of [
      "Potassium: 5.0 mmol/L High normal 3.5 - 5.1",
      "Potassium 5.0 mmol/L High Normal Range 3.5 - 5.1",
    ])
      expect(pasted(D, line, "Sodium: 140 mmol/L (Normal range: 135 - 145 mmol/L)")[0], line).toMatch(/^\? /);
    // A unit said again in other capitals is the same unit.
    expect(
      pasted(D, "Glucose: 104 mg/dl (Normal range: 70 - 99 mg/dL)", "Sodium 140 mmol/L (135-145)")[0],
    ).toBe("Glucose 104 mg/dl 70-99");
  });

  it("a grade is a value whole, with a flag's mark after it or in its own column", () => {
    expect(
      placed(
        [0, 200, 300, 380, 480],
        "Collected: 03/04/2026",
        "Test|Result|Flag|Units|Reference Range",
        "Protein|1+|A||Negative",
        "Glucose|Negative|||Negative",
        "pH|6.0|||5.0-8.0",
      ),
    ).toEqual(["Protein 1+ Negative abnormal", "Glucose Negative Negative", "pH 6.0 5.0-8.0"]);
    expect(
      placed(
        [0, 200, 320],
        "Collected: 03/04/2026",
        "Test|Result|Reference Range",
        "Protein|1+|Negative",
        "Blood|2+ A|Negative",
        "Ketones|Trace|Negative",
        "Bacteria|2+ few|None",
      ),
    ).toEqual([
      "Protein 1+ Negative",
      "Blood 2+ Negative abnormal",
      "Ketones Trace Negative",
      "? Bacteria 2+ few",
    ]);
  });

  it("a sentence a test keeps its unit: the range's label and its bracket are nobody's", () => {
    expect(
      pasted(
        "Your Results",
        "Basic Panel",
        "Collected on March 4, 2026",
        "Sodium: 140 mmol/L (Normal range: 135 - 145 mmol/L)",
        "Potassium: 5.6 mmol/L H (Normal range: 3.5 - 5.1 mmol/L)",
        "Glucose: 104 mg/dL (Normal range: 70 - 99 mg/dL) H",
        "eGFR: 72 mL/min/1.73m2 (Normal range: >60 mL/min/1.73m2)",
        "Ferritin: 61 ng/mL (Reference: 30 - 400)",
      ),
    ).toEqual([
      "Sodium 140 mmol/L 135-145",
      "Potassium 5.6 mmol/L 3.5-5.1 high",
      "Glucose 104 mg/dL 70-99 high",
      "eGFR 72 mL/min/1.73m2 >60",
      "Ferritin 61 ng/mL 30-400",
    ]);
    // Another unit beside the range is not the value's said again: the row is for a look.
    expect(
      pasted(
        "Collected on March 4, 2026",
        "Sodium: 140 mmol/L (Normal range: 135 - 145 mEq/L)",
        "Potassium: 4.2 mmol/L (Normal range: 3.5 - 5.1 mmol/L)",
      )[0],
    ).toMatch(/^\? /);
  });

  it("a range alone on the line under its row is the row's, sure where the header's second line says so", () => {
    const rows = [
      "Sodium|140||mmol/L",
      "|135-145",
      "Potassium|5.6|H|mmol/L",
      "|3.5-5.1",
      "Nitrite|Negative",
      "|Negative",
    ];
    expect(
      placed(
        [0, 200, 300, 380],
        "Collected: 03/04/2026",
        "Test Name|Result|Flag|Units",
        "|Reference Interval",
        ...rows,
      ),
    ).toEqual([
      "Sodium 140 mmol/L 135-145",
      "Potassium 5.6 mmol/L 3.5-5.1 high",
      "Nitrite Negative Negative",
    ]);
    // With no heading to say whose it is, the range is joined and the row is for a look by it.
    const unsaid = readAsIs({
      lines: ["Collected: 03/04/2026", "Test Name|Result|Flag|Units", ...rows.slice(0, 4)].flatMap(
        (line, y) =>
          line
            .split("|")
            .flatMap((cell, x) => (cell.trim() ? [at([0, 200, 300, 380][x]!, y, cell.trim())] : [])),
      ),
      barcodes: [],
    });
    expect(unsaid.map((row) => [said(row.reading.values), row.reading.unsure, row.byField])).toEqual([
      ["Sodium 140 mmol/L 135-145 2026-03-04", ["low"], true],
      ["Potassium 5.6 mmol/L 3.5-5.1 high 2026-03-04", ["low"], true],
    ]);
    // A table with a column for the range reads nothing into it from the line under a row.
    expect(
      placed(
        [0, 200, 300, 380],
        "Collected: 03/04/2026",
        "Test|Result|Units|Reference Range",
        "Sodium|140|mmol/L",
        "|135-145",
      ),
    ).not.toContain("Sodium 140 mmol/L 135-145");
  });
});

describe("a footnote's sign at a name's end, a result in words, and lines pasted under a table", () => {
  const rows = (...lines: string[]) =>
    readAsIs({ lines: typed(...lines), barcodes: [] }).map((row) => [
      said({ ...row.reading.values, day: undefined }),
      row.doubt ? row.reading.unsure.join() || "row" : "",
    ]);
  const H = "Test\tResult\tUnits\tReference Range";

  it("a dagger, a star and a raised digit are off the name; what the sign means is never guessed", () => {
    expect(
      rows(
        "Collected: 03/04/2026",
        H,
        "Sodium†\t140\tmmol/L\t135-145",
        "Chloride¹\t101\tmmol/L\t98-107",
        "Calcium ‡\t9.4\tmg/dL\t8.6-10.2",
        "Potassium*\t4.2\tmmol/L\t3.5-5.1",
        "Glucose *\t104\tmg/dL\t70-99",
        "† Performed at a reference laboratory",
      ),
    ).toEqual([
      ["Sodium 140 mmol/L 135-145", ""],
      ["Chloride 101 mmol/L 98-107", ""],
      ["Calcium 9.4 mg/dL 8.6-10.2", ""],
      // A star nothing explains may mark the value: the flag is for a look.
      ["Potassium 4.2 mmol/L 3.5-5.1", "flag"],
      ["Glucose 104 mg/dL 70-99", "flag"],
    ]);
    // A star the page says is a note is off the name and nothing more; one it says is a flag leaves the flag
    // for a look, where the row shows none.
    const starred = (legend: string, flag = "") =>
      rows(
        "Collected: 03/04/2026",
        "Test\tResult\tFlag\tUnits",
        `Potassium*\t5.6\t${flag}\tmmol/L`,
        legend,
      )[0];
    expect(starred("* Sent to a reference laboratory")).toEqual(["Potassium 5.6 mmol/L", ""]);
    expect(starred("* = Abnormal")).toEqual(["Potassium 5.6 mmol/L", "flag"]);
    expect(starred("", "H")).toEqual(["Potassium 5.6 mmol/L high", ""]);
    // A digit that is the name's own stays: nothing raised says it is a footnote's.
    expect(rows("Collected: 03/04/2026", H, "Vitamin B12\t410\tpg/mL\t200-900")[0]).toEqual([
      "Vitamin B12 410 pg/mL 200-900",
      "",
    ]);
  });

  it("what a sample looks like is a value whole in a table's result cell; other words are for a look", () => {
    expect(
      rows(
        "Collected: 03/04/2026",
        "Test\tResult\tReference Range",
        "Color\tPale Yellow\tYellow",
        "Clarity\tSlightly Cloudy\tClear",
        "Bacteria\tFew\tNone seen",
        "Mucus\tPresent\tAbsent",
        "Crystals\tCalcium oxalate\tNone seen",
      ),
    ).toEqual([
      ["Color Pale Yellow Yellow", ""],
      ["Clarity Slightly Cloudy Clear", ""],
      ["Bacteria Few None seen", ""],
      ["Mucus Present Absent", ""],
      ["Crystals Calcium oxalate None seen", "result"],
    ]);
    // No line is cut at such a word: "Red Blood Cells" is a name.
    expect(
      rows(
        "Collected: 03/04/2026",
        "Nucleated Red Blood Cells 0 /100 WBC 0-1",
        "Albumin 4.1 g/dL 3.5-5.0",
      )[0]![0],
    ).toMatch(/^Nucleated Red Blood Cells 0 /);
  });

  it("lines pasted with no tabs under a tabbed table are rows by their own shape, for a look, not the end of a name", () => {
    expect(
      readAsIs(
        pastedText(
          [
            "Collected: 03/04/2026",
            "Page 1 of 2",
            H,
            "Ferritin\t61\tng/mL\t30-400",
            "Transferrin\t250\tmg/dL\t200-360",
            "Page 2 of 2",
            "Haptoglobin 120 mg/dL (30-200)",
            "Ceruloplasmin 28 mg/dL (20-35)",
            "Fasting sample",
          ].join("\n"),
        ),
      ).map((row) => [said({ ...row.reading.values, day: undefined }), !!row.doubt]),
    ).toEqual([
      ["Ferritin 61 ng/mL 30-400", false],
      ["Transferrin 250 mg/dL 200-360", false],
      // Nothing but its shape says such a line is a result (a goal or a cut-off stands so too): for a look.
      ["Haptoglobin 120 mg/dL 30-200", true],
      ["Ceruloplasmin 28 mg/dL 20-35", true],
    ]);
  });
});

describe("a page's own furniture is no row, and a header's wrapped cell still names its column", () => {
  const rows = (text: Parameters<typeof readAsIs>[0]) =>
    readAsIs(text).map((row) => `${row.doubt ? "? " : ""}${said({ ...row.reading.values, day: undefined })}`);
  const placed = (columns: readonly number[], ...lines: string[]) =>
    rows({
      lines: lines.flatMap((line, y) =>
        line.split("|").flatMap((cell, x) => (cell.trim() ? [at(columns[x]!, y, cell.trim())] : [])),
      ),
      barcodes: [],
    });

  it("a portal's title over a step of its path is no test with the path for its value", () => {
    expect(
      rows(
        pastedText(
          [
            "Lakeside Health Portal",
            "Results > Lipid Panel",
            "Collection date: 3/4/2026",
            "LDL Cholesterol",
            "96 mg/dL",
            "Standard range: <100 mg/dL",
            "HDL Cholesterol",
            "38 mg/dL L",
            "Standard range: >40 mg/dL",
          ].join("\n"),
        ),
      ),
    ).toEqual(["LDL Cholesterol 96 mg/dL <100", "HDL Cholesterol 38 mg/dL >40 low"]);
  });

  it("two buttons side by side under a table are no row; a value in words there still is one", () => {
    const table = ["Collected: 03/04/2026", "Test|Result|Units|Reference Range", "Sodium|140|mmol/L|135-145"];
    expect(placed([0, 200, 300, 400], ...table, "Share|Download")).toEqual(["Sodium 140 mmol/L 135-145"]);
    expect(placed([0, 200, 300, 400], ...table, "Organism|Proteus")).toEqual([
      "Sodium 140 mmol/L 135-145",
      "? Organism Proteus",
    ]);
  });

  it("a header's last cell wrapped onto a second line names the range's column", () => {
    const body = ["Sodium|140 mmol/L||135-145", "Potassium|5.6 mmol/L|H|3.5-5.1"];
    expect(
      placed(
        [0, 200, 300, 380],
        "Collected: 03/04/2026",
        "Component|Value|Flag|Standard",
        "|||Range",
        ...body,
      ),
    ).toEqual(["Sodium 140 mmol/L 135-145", "Potassium 5.6 mmol/L 3.5-5.1 high"]);
    // A word under a heading that is one already, or that ends no heading, is no part of the header.
    expect(
      placed(
        [0, 200, 300, 380],
        "Collected: 03/04/2026",
        "Component|Value|Flag|Standard",
        "|||Fasting",
        ...body,
      ),
    ).not.toContain("Sodium 140 mmol/L 135-145");
  });
});

describe("what a second reader set to break the ordinary-report rules found", () => {
  const D = "Collected: 03/04/2026";
  const H = "Test\tResult\tFlag\tReference Range\tUnits";
  const rows = (...lines: string[]) =>
    readAsIs(pastedText(lines.join("\n"))).map((row) => [
      said({ ...row.reading.values, day: undefined }),
      row.doubt ? row.reading.unsure.join() || "row" : "",
    ]);
  const ticked = (...lines: string[]) => rows(...lines).flatMap(([row, doubt]) => (doubt ? [] : [row]));

  it("a note in a result's shape under a table ticks nothing: a goal, an earlier value, a cut-off with its flag", () => {
    const table = [D, H, "Glucose\t98\t\t70-99\tmg/dL", "Sodium\t140\t\t135-145\tmmol/L"];
    for (const line of [
      "Previous glucose: 105 mg/dL (70-99)",
      "Glucose >126 mg/dL High",
      "Fasting glucose goal 100 mg/dL 70-130",
      "Trimester 1 0.1-2.5 mIU/L",
      "Suite 200 A",
    ])
      expect(ticked(...table, line), line).toEqual(["Glucose 98 mg/dL 70-99", "Sodium 140 mmol/L 135-145"]);
    // A wrapped name's end with a number in it is still the name's, and the row for a look.
    expect(rows(D, H, "Cancer Antigen\t45\tH\t30-40\tng/mL", "(CA) 125 High")).toEqual([
      ["Cancer Antigen (CA) 125 High 45 ng/mL 30-40 high", "name"],
    ]);
  });

  it('a row of words is no second table\'s header while rows of the table go on under it; "None" is a value', () => {
    expect(
      rows(
        D,
        H,
        "pH\t6.0\t\t5.0-8.0\t",
        "Platelet Estimate\tAdequate\t\tAdequate\t",
        "Bacteria\tNone\t\tNone seen\t/HPF",
        "RBC\t2\t\t0-3\t/HPF",
      ).map(([row]) => row),
    ).toEqual([
      "pH 6.0 5.0-8.0",
      "Platelet Estimate Adequate Adequate",
      "Bacteria None /HPF None seen",
      "RBC 2 /HPF 0-3",
    ]);
    // Another table's header still ends the lab's: nothing of a medicine list is read.
    expect(
      rows(D, H, "pH\t6.0\t\t5.0-8.0\t", "Medication\tDose\tFrequency", "Aspirin\t81 mg\tdaily").map(
        ([row]) => row,
      ),
    ).toEqual(["pH 6.0 5.0-8.0"]);
  });

  it("a second table that is no lab's ends the lab's, though its rows hold numbers and units", () => {
    const lab = [D, "Test\tResult\tUnits\tReference Range", "Glucose\t95\tmg/dL\t70-99"];
    for (const other of [
      ["Medication\tStrength\tUnits", "Insulin glargine\t100\tunits/mL\t", "Timolol eye drops\t0.5\t%\t"],
      [
        "Vital Sign\tReading\tUnit\tNormal Range",
        "Pulse\t72\tbpm\t60-100",
        "Oxygen Saturation\t98\t%\t95-100",
      ],
      ["Drug\tDose\tTherapeutic Range", "Vancomycin\t10 mg/mL\t10-20"],
      ["Medication\tStrength\tRoute", "Insulin\t100\tunits/mL\t", "Metformin\t500\tmg\t10-20"],
      ["Assay\tPrevious Value\tMeasure\tLimits", "TSH\t2.1\tuIU/mL\t0.4-4.5"],
    ])
      expect(ticked(...lab, ...other), other[0]).toEqual(["Glucose 95 mg/dL 70-99"]);
  });

  it("a line under a row that holds a name, a value and a range is a row of its own, for a look", () => {
    expect(
      rows(
        D,
        "Test\tResult\tReference Range",
        "Creatinine\t1.0 mg/dL\t0.6-1.3",
        "eGFR 75 mL/min/1.73m2 >59",
        "pH 7.40 7.35-7.45",
        "BUN\t14 mg/dL\t7-25",
      ),
    ).toEqual([
      ["Creatinine 1.0 mg/dL 0.6-1.3", ""],
      ["eGFR 75 mL/min/1.73m2 >59", "name"],
      ["pH 7.40 7.35-7.45", "name"],
      ["BUN 14 mg/dL 7-25", ""],
    ]);
  });

  it('"None" against a range that starts over nought is no result', () => {
    expect(
      rows(D, H, "Vitamin D\tNone\t\t30-100\tng/mL", "RBC, Urine\tNone\t\t0-2\t/HPF").map(([row]) => row),
    ).toEqual(["RBC, Urine None /HPF 0-2"]);
  });

  it("a range's label over a card with words nobody knows still shows the cards out of step", () => {
    expect(
      ticked(
        ...[D, "Reference: Not established", "Vitamin B6", "20 ng/mL", "Reference: 30-100", "Vitamin D"],
        ...["45 ng/mL", "Reference: 200-900", "Vitamin B12", "400 pg/mL"],
      ),
    ).toEqual([]);
  });

  it('"None" against a bound to be over, or no range, is no result; ">ULOQ" under a label is a row', () => {
    expect(
      rows(
        D,
        H,
        "Vitamin D\tNone\t\t>30\tng/mL",
        "Ferritin\tNone\t\t\tng/mL",
        "Glucose\t95\t\t70-99\tmg/dL",
      ).map(([row]) => row),
    ).toEqual(["Glucose 95 mg/dL 70-99"]);
    // A bound to be over said after its number is one too.
    for (const bound of ["30 or more", "30 or higher", "30 o más"])
      expect(
        rows(D, H, `Vitamin D\tNone\t\t${bound}\tng/mL`, "Glucose\t95\t\t70-99\tmg/dL"),
        bound,
      ).toHaveLength(1);
    expect(
      rows(
        D,
        "Glucose",
        "98 mg/dL",
        "Reference: 70 - 99 mg/dL",
        "Hepatitis C RNA",
        "Result: >ULOQ",
        "Reference range: Not detected",
      ).map(([row]) => row),
    ).toContain("Hepatitis C RNA >ULOQ Not detected");
  });

  it("what the reviews of these mends found", () => {
    // A range printed "None" is a range in words: the row stays.
    expect(
      rows(D, H, "Bacteria\tNone\t\tNone\t/HPF", "Glucose\t95\t\t70-99\tmg/dL").map(([row]) =>
        row!.slice(0, 4),
      ),
    ).toEqual(["Bact", "Gluc"]);
    // A range from over nought with decimal commas.
    expect(rows(D, H, "Glucosa\tNinguno\t\t3,9-5,5\tmmol/L", "Glucose\t95\t\t70-99\tmg/dL")).toHaveLength(1);
    // A bound to be over in Spanish, with its accent.
    expect(rows(D, H, "Vitamina D\tNinguno\t\tmás de 30\tng/mL", "Glucose\t95\t\t70-99\tmg/dL")).toHaveLength(
      1,
    );
    // Results over their names, the first in words nobody knows: every card is out of step.
    expect(
      ticked(
        D,
        "Result: Borderline",
        "Lyme Antibody",
        "Result: Negative",
        "HIV Antibody",
        "Result: Negative",
        "HCV Antibody",
      ),
    ).toEqual([]);
    // The same with no colon after the label: the block reader takes "Result Borderline" for a value too.
    expect(
      ticked(
        D,
        "Result Borderline",
        "Lyme Antibody",
        "Result Negative",
        "HIV Antibody",
        "Result Negative",
        "HCV Antibody",
      ),
    ).toEqual([]);
    // A range's label with no colon before words nobody knows, over the first name: the ranges stand a card
    // out of step, and nothing ticks with the next card's range.
    expect(
      ticked(
        D,
        "Reference Not established",
        "Vitamin B6",
        "20 ng/mL",
        "Reference: 30-100",
        "Vitamin D",
        "45 ng/mL",
        "Reference: 200-900",
        "Vitamin B12",
        "400 pg/mL",
      ),
    ).toEqual([]);
    // A second range after a label under the first: nothing says which is the row's.
    expect(
      rows(
        D,
        "Test\tResult",
        "Reference Range",
        "Hemoglobin\t13.0 g/dL",
        "13.5 - 17.5",
        "Female: 12.0 - 15.5",
      ).map(([, doubt]) => doubt !== ""),
    ).toEqual([true]);
    for (const second of [
      "Female 12.0 - 15.5",
      "Adult female 12.0 - 15.5",
      "(Female) 12.0 - 15.5",
      "Female 18+ 12.0 - 15.5",
      "Women 18-49 12.0 - 15.5",
      "Female, adult = 12.0 - 15.5",
      "Female >12.0",
      "Mujeres: 12.0 a 15.5",
      "Mujeres menor de 15.5",
      "Female: at least 12.0",
      "Female: Negative",
      "Children under 12 11.5 - 15.5",
    ]) {
      const read = rows(D, "Test\tResult", "Reference Range", "Hemoglobin\t13.0 g/dL", "13.5 - 17.5", second);
      expect([read[0]![0]!.slice(0, 15), read[0]![1] !== ""], second).toEqual(["Hemoglobin 13.0", true]);
    }
    // The second range may stand further down the row's own block, under a line of words.
    const further = rows(
      ...[D, "Test\tResult", "Reference Range", "Hemoglobin\t13.0 g/dL", "13.5 - 17.5", "Adult males"],
      ...["Female 12.0 - 15.5", "Sodium\t140 mmol/L", "135 - 145"],
    );
    expect(further.map(([row, doubt]) => [row!.split(" ")[0], doubt !== ""])[0]).toEqual([
      "Hemoglobin",
      true,
    ]);
    expect(further[1]![0]).toBe("Sodium 140 mmol/L 135-145");
    // A range after whose it is, over the first row: the ranges stand over their rows, nobody's for sure.
    expect(
      ticked(
        ...[D, "Test\tResult", "Reference Interval", "Adult: 8.0 - 10.5", "Calcium\t9.4 mg/dL", "6.0 - 8.3"],
        "Total Protein\t7.0 g/dL",
      ),
    ).toEqual([]);
    // The same in words: the range under the row is nobody's for sure either.
    expect(
      ticked(D, "Test\tResult", "Reference Range", "Adult: Negative", "HIV Antibody\tNegative", "Positive"),
    ).toEqual([]);
    for (const words of ["Adult: Negative/Trace", "Adult: Negative or Trace"])
      expect(
        ticked(D, "Test\tResult", "Reference Range", words, "Urine Protein\tNegative", "Positive"),
        words,
      ).toEqual([]);
    // An arrow apart from its word, after a result's own label, is a value still.
    expect(
      rows(
        D,
        "Glucose",
        "98 mg/dL",
        "Reference: 70 - 99 mg/dL",
        "Hepatitis C RNA",
        "Result: > ULOQ",
        "Reference range: Not detected",
      ).some(([row]) => row!.startsWith("Hepatitis C RNA")),
    ).toBe(true);
  });

  it("a long run of rows of words in a table is read once: every row is there, the last one too", () => {
    const run = Array.from({ length: 600 }, () => "Organism\tProteus\tSpecies");
    const read = rows(
      D,
      "Test\tResult\tUnits\tReference Range",
      "Sodium\t140\tmmol/L\t135-145",
      ...run,
      "Glucose\t95\tmg/dL\t70-99",
    );
    expect([read.length, read.at(-1)![0]]).toEqual([602, "Glucose 95 mg/dL 70-99"]);
  });

  it("when the sample was taken is no test, though it stands as a row of the table", () => {
    expect(
      rows(
        D,
        H,
        "Collection time\t8:15\t\t\t",
        "Hora de toma\t8:15\t\t\t",
        "Time Drawn\t09:15\t\t\t",
        "Time of Last Dose\t08:30\t\t\t",
        "Glucose\t95\t\t70-99\tmg/dL",
      ).map(([row]) => row),
    ).toEqual(["Glucose 95 mg/dL 70-99"]);
  });

  it("a range under its row is sure only while every row of the table has its own", () => {
    const head = [D, "Test\tResult", "Reference Range"];
    // All paired: sure.
    expect(ticked(...head, "Glucose\t95 mg/dL", "70 - 99", "Sodium\t140 mmol/L", "135 - 145")).toHaveLength(
      2,
    );
    for (const page of [
      // A second range in two cells reads as a row with no range of its own.
      ["Glucose\t95 mg/dL", "70 - 99", "Hemoglobin\t13.0 g/dL", "13.5 - 17.5", "Female\t12.0 - 15.5"],
      // Ranges over their rows, the first row with none: each would take the next row's.
      ["Average Glucose\t117 mg/dL", "70 - 99", "Glucose\t95 mg/dL", "98 - 107", "Chloride\t101 mmol/L"],
      ["Color\tYellow", "Clarity\tClear", "5.0 - 8.0", "pH\t6.0", "0.2 - 1.0", "Urobilinogen\t0.2 mg/dL"],
      // A second range on a line of two cells that gives no row, and one behind a page's foot.
      ["Glucose\t92 mg/dL", "70 - 99", "Sed Rate\t24 mm/hr", "0 - 20", "> 50 years\t0 - 30", "CRP\t2.1 mg/L"],
      ["Hemoglobin\t13.1 g/dL", "13.5 - 17.5", "Patient: Sample Person\tPage 2 of 2", "12.0 - 15.5"],
    ])
      expect(
        rows(...head, ...page).filter(
          ([row, doubt]) => /\d-\d|\d$/.test(row!) && / \d[\d.]*-\d[\d.]*$/.test(row!) && !doubt,
        ),
        page[0],
      ).toEqual([]);
  });

  it("ranges over their rows are nobody's for sure, whatever stands between the heading and the first", () => {
    expect(
      ticked(
        ...[D, "Test\tResult\tUnits", "Reference Interval", "Metabolic Panel", "70-99", "Glucose\t98\tmg/dL"],
        ...["135-145", "Sodium\t140\tmmol/L", "3.5-5.1", "Potassium\t4.0\tmmol/L"],
      ),
    ).toEqual([]);
    // With no heading at all, the last row may have lost its range to the row over it.
    expect(
      ticked(D, "Test\tResult\tUnits", "70-99", "Glucose\t98\tmg/dL", "135-145", "Sodium\t140\tmmol/L"),
    ).toEqual([]);
  });

  it('a value under a label that opens on "<" and letters is still a row, for a look', () => {
    expect(
      rows(
        ...[D, "Glucose", "98 mg/dL", "Reference: 70 - 99 mg/dL", "Hepatitis C RNA", "Result: <LLOQ"],
        ...["Reference range: Not detected", "Sodium", "140 mmol/L", "Reference: 135 - 145 mmol/L"],
      ).map(([row]) => row),
    ).toContain("Hepatitis C RNA <LLOQ Not detected");
  });

  it("a raised digit after a letter or two is the name's own; signs together come off together", () => {
    const names = rows(
      D,
      H,
      "Complement C³\t100\t\t80-170\tmg/dL",
      "Complement C⁴\t30\t\t15-45\tmg/dL",
      "Vitamin B¹²\t400\t\t232-1245\tpg/mL",
      "Chloride¹\t101\t\t98-107\tmmol/L",
      "WBC¹\t6.1\t\t4.0-11.0\tK/uL",
      "Calcium¹,²\t9.4\t\t8.6-10.2\tmg/dL",
      "Glucose*†\t150\tH\t70-99\tmg/dL",
    );
    expect(names.map(([row, doubt]) => [row!.split(" ").slice(0, -3).join(" "), doubt])).toEqual([
      ["Complement C³", "name"],
      ["Complement C⁴", "name"],
      ["Vitamin B¹²", "name"],
      ["Chloride", ""],
      ["WBC", ""],
      ["Calcium", ""],
      ["Glucose 150", ""],
    ]);
  });

  it("a sign nothing explains on a value outside its own range, with no flag, leaves the flag for a look", () => {
    expect(
      rows(
        D,
        H,
        "Potassium†\t5.9\t\t3.5-5.1\tmmol/L",
        "Sodium†\t140\t\t135-145\tmmol/L",
        "Values marked † are outside the reference range",
      ),
    ).toEqual([
      ["Potassium 5.9 mmol/L 3.5-5.1", "flag"],
      ["Sodium 140 mmol/L 135-145", ""],
    ]);
  });
});

describe("a range or a unit on a labelled line of its own under a table", () => {
  const read = (...lines: string[]) =>
    readAsIs(pastedText(["Collected: 03/04/2026", ...lines].join("\n"))).map((row) => [
      row.reading.values.name,
      row.doubt ? row.reading.unsure.join() || "row" : "",
    ]);

  it("leaves each row of that table with none of its own for a look: nothing says whose it is", () => {
    expect(
      read(
        "Test\tResult",
        "Glucose\t95 mg/dL",
        "Reference range: 70 - 99",
        "Sodium\t140 mmol/L",
        "Reference range: 135 - 145",
      ),
    ).toEqual([
      ["Glucose", "rangeText"],
      ["Sodium", "rangeText"],
    ]);
    expect(read("Test\tResult", "Hemoglobin A1c\t6.1", "Units: %", "Reference range: 4.8 - 5.6")).toEqual([
      ["Hemoglobin A1c", "unit,low"],
    ]);
  });

  it("one test over dated columns, its unit and range on labelled lines under the table: each value takes them, for a look", () => {
    const X = [0, 160, 260, 360, 460];
    const placed = (...lines: string[]) =>
      readAsIs({
        barcodes: [],
        lines: lines.flatMap((line, y) =>
          line.split("|").flatMap((cell, i) => (cell.trim() ? [at(X[i]!, y, cell.trim())] : [])),
        ),
      }).map(({ doubt, reading: { values, unsure } }) =>
        [
          doubt ? unsure.join() : "ticked",
          values.result,
          values.unit,
          values.rangeText ?? `${values.low}-${values.high}`,
        ].join(" "),
      );
    expect(
      placed(
        ...[
          "Maple Example Clinic | Sample Person",
          "Lab history | Printed 01/05/2027",
          "Summary | Compare | Download",
        ],
        ...[
          "Test | 03/04/2025 | 09/10/2025 | 04/02/2026 | 01/03/2027",
          "Ferritin | 410 H | 388 H | 301 H | 140",
        ],
        ...["Units: ng/mL", "Desired: <150"],
      ),
    ).toEqual(["410", "388", "301", "140"].map((value) => `unit,rangeText ${value} ng/mL <150`));
    expect(
      placed(
        ...[
          "9:41 | LTE",
          "Maple Example Clinic | Sample Person",
          "Visits | Test Results | Inbox",
          "TSH trend",
        ],
        ...[
          "Test | 01/05/26 | 02/09/26 | 03/16/26 | 04/20/26",
          "TSH | 0.2 L | 1.9 | 5.3 H | 2.4",
          "Goal: 0.4-4.5",
        ],
      ),
      // With no unit anywhere, each asks its unit too.
    ).toEqual(["0.2", "1.9", "5.3", "2.4"].map((value) => `unit,low ${value}  0.4-4.5`));
  });

  it("a line with a date, a phone or a page after its colon is no range", () => {
    expect(
      read(
        "Test\tResult\tUnits\tReference Range",
        "INR\t1.0\t\t",
        "Phone: 555-0100",
        "Page: 1-2",
        "Reported: 03/09/2026",
      ),
    ).toEqual([["INR", ""]]);
  });

  it("asks nothing of a row with its own, or of a table with no such line", () => {
    expect(
      read(
        "Test\tResult\tUnits\tReference Range",
        "Glucose\t95\tmg/dL\t70-99",
        "INR\t1.0\t\t",
        "Reference range: 0.9 - 1.1",
      ),
    ).toEqual([
      ["Glucose", ""],
      ["INR", "rangeText"],
    ]);
    expect(read("Test\tResult\tUnits\tReference Range", "Glucose\t95\tmg/dL\t70-99", "INR\t1.0\t\t")).toEqual(
      [
        ["Glucose", ""],
        ["INR", ""],
      ],
    );
  });
});

describe("a day's name that proves no day on dev proves none here", () => {
  const TABLE = "Test\tResult\tUnits\tReference Range\nGlucose\t95\tmg/dL\t70-99";
  const read = (said: string) =>
    readAsIs(pastedText(`${said}\n${TABLE}`)).map((row) => [
      row.reading.values.day ?? "",
      row.reading.values.dayOffer?.split("\n")[0] ?? "",
      row.doubt ? "asked" : "ticked",
    ]);

  it("obtained, collect date and tomada never tick a day: the one date is offered, one tap", () => {
    const NAMES = [
      ["Obtained", "Date Obtained", "Date and Time Obtained", "Obtained on", "Specimen obtained"],
      ["Sample obtained", "Collect Date", "Collect Date/Time"],
    ].flat();
    const WHAT = [
      "",
      "Consent",
      "Consent:",
      "Signature",
      "Photo",
      "History",
      "Order",
      "Complete Blood Count",
    ];
    for (const name of NAMES)
      for (const what of WHAT)
        for (const said of [
          `${what} ${name}: 03/14/2026`.trim(),
          `${what}\t${name}: 03/14/2026`.trim(),
          `${what}\n${name}: 03/14/2026`.trim(),
          `Visit date: 03/10/2026\n${what}\n${name}: 03/14/2026`,
        ])
          expect(
            read(said).every(([day, , state]) => !day && state === "asked"),
            said,
          ).toBe(true);
    for (const said of [
      "Tomada el: 14/03/2026",
      "Consentimiento\nTomada el: 14/03/2026",
      "Firma tomada: 14/03/2026",
    ])
      expect(
        read(said).every(([day, , state]) => !day && state === "asked"),
        said,
      ).toBe(true);
    // Alone on its page the date is the offer.
    for (const said of [
      "Obtained: 03/14/2026",
      "Date Obtained 03/14/2026 08:15 AM",
      "Collect Date: 03/14/2026",
    ])
      expect(read(said), said).toEqual([["", "2026-03-14", "asked"]]);
  });

  it("when it was ordered or seen, or what was obtained, is no day of taking", () => {
    for (const said of [
      "Order Date: 03/14/2026",
      "Visit Date: 03/14/2026",
      "Date of Service: 03/14/2026",
      "Consent obtained: 03/14/2026",
      "Results obtained: 03/14/2026",
      "Dosis tomada: 14/03/2026",
    ])
      expect(
        read(said).every(([, , state]) => state === "asked"),
        said,
      ).toBe(true);
    // The sample's own are still the day.
    for (const said of [
      "Sample taken: 03/14/2026",
      "Date Taken: 03/14/2026",
      "Sample date taken: 03/14/2026",
    ])
      expect(read(said), said).toEqual([["2026-03-14", "", "ticked"]]);
  });
});

describe("a PDF's table keeps its header and its names' second lines", () => {
  /** Cells by place: `[text, left, top]`, 9 high, as a PDF's own text gives them. */
  const page = (...cells: [string, number, number][]) =>
    readAsIs({
      lines: [["Collected: 03/04/2026", 35, 100] as const, ...cells].map(([text, x, y]) => ({
        text,
        box: { x, y, width: text.length * 5, height: 9 },
      })),
      barcodes: [],
    }).map((row) => `${row.doubt ? "? " : ""}${said({ ...row.reading.values, day: undefined })}`);
  const head = (y: number): [string, number, number][] => [
    ["Component", 38, y],
    ["Your Value", 184, y],
    ["Standard Range", 273, y],
    ["Units", 401, y],
  ];
  const row = (
    name: string,
    value: string,
    range: string,
    unit: string,
    y: number,
  ): [string, number, number][] => [
    [name, 38, y],
    [value, 184, y],
    [range, 273, y],
    [unit, 401, y],
  ];

  it("a heading 'Results' over the table's header takes no header for a value of the line before it", () => {
    expect(
      page(
        ["Specimen", 41, 160],
        ["Result status", 219, 160],
        ["Blood, Venous", 41, 172],
        ["Final", 219, 172],
        ["Results", 35, 198],
        ...head(218),
        ...row("Sodium", "139", "136 - 145", "mmol/L", 234),
        ...row("Potassium", "4.2", "3.5 - 5.1", "mmol/L", 253),
      ),
    ).toEqual(["Sodium 139 mmol/L 136-145", "Potassium 4.2 mmol/L 3.5-5.1"]);
  });

  it("a line tight under its row is its name's end whatever letter it opens on; the name is for a look", () => {
    expect(
      page(
        ...head(184),
        ...row("Iron, Serum", "31", "37 - 145", "ug/dL", 201),
        ...row("Unsaturated Iron Binding", "437", "112 - 346", "ug/dL", 220),
        ["Capacity", 38, 230],
        ...row("Transferrin", "371", "200 - 360", "mg/dL", 249),
        ...row("Ferritin", "8", "15 - 150", "ng/mL", 268),
      ),
    ).toEqual([
      "Iron, Serum 31 ug/dL 37-145",
      "? Unsaturated Iron Binding Capacity 437 ug/dL 112-346",
      "Transferrin 371 mg/dL 200-360",
      "Ferritin 8 ng/mL 15-150",
    ]);
  });

  it("a line that closes the bracket its name left open is the name's end", () => {
    expect(
      page(
        ...head(184),
        ...row("eGFR (Estimated Glomerular", "56", ">=60", "mL/min/1.73m2", 201),
        ["Filtration Rate)", 38, 211],
        ...row("Glucose", "112", "70 - 99", "mg/dL", 230),
      ),
    ).toEqual([
      "? eGFR (Estimated Glomerular Filtration Rate) 56 mL/min/1.73m2 >=60",
      "Glucose 112 mg/dL 70-99",
    ]);
  });

  it("words as far from the row over them as from the one under are no name's end by their place", () => {
    expect(
      page(
        ...head(184),
        ...row("Sodium", "139", "136 - 145", "mmol/L", 201),
        ["Kidney Function", 38, 220],
        ...row("Creatinine", "1.08", "0.50 - 1.10", "mg/dL", 239),
      ).filter((line) => /Sodium/.test(line)),
    ).toEqual(["Sodium 139 mmol/L 136-145"]);
  });
});

describe("a report that parts its results in two columns, in range and out of it", () => {
  const page = (...lines: [string, number, number][]) =>
    readAsIs({
      lines: lines.map(([text, x, y]) => ({ text, box: { x, y, width: text.length * 5, height: 9 } })),
      barcodes: [],
    }).map((row) => `${row.doubt ? "? " : ""}${said(row.reading.values)}`);
  const head = (y: number): [string, number, number][] => [
    ["Test Name", 39, y],
    ["In Range", 244, y],
    ["Out Of Range", 325, y],
    ["Reference Range", 406, y],
    ["Lab", 536, y],
  ];

  it("reads the value from whichever of the two it stands in, its unit from the range's cell, and no site's code", () => {
    expect(
      page(
        ["COLLECTED: 06/09/2026", 222, 102],
        ...head(142),
        ["CHOLESTEROL, TOTAL", 44, 175],
        ["188", 244, 175],
        ["<200 mg/dL", 406, 175],
        ["KV", 536, 175],
        ["HDL CHOLESTEROL", 44, 187],
        ["38 L", 325, 187],
        ["> OR = 40 mg/dL", 406, 187],
        ["KV", 536, 187],
        ["GLUCOSE", 44, 200],
        ["134 H", 325, 200],
        ["65-99 mg/dL", 406, 200],
        ["KV", 536, 200],
      ),
    ).toEqual([
      "CHOLESTEROL, TOTAL 188 mg/dL <200 2026-06-09",
      "HDL CHOLESTEROL 38 mg/dL > OR = 40 low 2026-06-09",
      "GLUCOSE 134 mg/dL 65-99 high 2026-06-09",
    ]);
  });

  it("a value under 'Out Of Range' with no mark of its own is abnormal by where it stands; one in range is not", () => {
    expect(
      page(
        ["COLLECTED: 06/09/2026", 222, 102],
        ...head(142),
        ["COLOR", 44, 175],
        ["DARK YELLOW", 325, 175],
        ["YELLOW", 406, 175],
        ["APPEARANCE", 44, 187],
        ["CLEAR", 244, 187],
        ["CLEAR", 406, 187],
        ["KETONES", 44, 200],
        ["TRACE", 325, 200],
        ["NEGATIVE", 406, 200],
      ),
    ).toEqual([
      "COLOR DARK YELLOW YELLOW abnormal 2026-06-09",
      "APPEARANCE CLEAR CLEAR 2026-06-09",
      "KETONES TRACE NEGATIVE abnormal 2026-06-09",
    ]);
  });
});

describe("a header on two lines, and a laboratory's code after each name", () => {
  const page = (...lines: [string, number, number][]) =>
    readAsIs({
      lines: lines.map(([text, x, y]) => ({ text, box: { x, y, width: text.length * 5, height: 8 } })),
      barcodes: [],
    }).map((row) => said({ ...row.reading.values, day: undefined }));
  const report = (...foot: [string, number, number][]): [string, number, number][] => [
    ["Date collected: 08/21/2026", 38, 93],
    ["Current Result and", 217, 127],
    ["Test", 38, 138],
    ["Flag", 217, 138],
    ["Units", 422, 138],
    ["Reference Interval", 487, 138],
    ["WBC 01", 38, 182],
    ["11.3 High", 217, 182],
    ["x10E3/uL", 422, 182],
    ["3.4-10.8", 487, 182],
    ["Glucose 02", 38, 206],
    ["103 High", 217, 206],
    ["mg/dL", 422, 206],
    ["70-99", 487, 206],
    ...foot,
  ];

  it("joins the first words of a heading standing over it, and takes off the codes the page's own list explains", () => {
    expect(
      page(
        ...report(
          ["01 NGTN Northgate Tennyson, 5 Cedar Commons, Tennyson, NC 27000", 38, 300],
          ["02 NGBR Northgate Briarwood, 212 Assay Drive, Briarwood, NJ 07000", 38, 310],
        ),
      ),
    ).toEqual(["WBC 11.3 x10E3/uL 3.4-10.8 high", "Glucose 103 mg/dL 70-99 high"]);
  });

  it("leaves a number after a name where no list explains it", () => {
    expect(page(...report())).toEqual([
      "WBC 01 11.3 x10E3/uL 3.4-10.8 high",
      "Glucose 02 103 mg/dL 70-99 high",
    ]);
    // A list that explains one code only proves nothing of the other.
    expect(
      page(...report(["01 NGTN Northgate Tennyson, 5 Cedar Commons, Tennyson, NC 27000", 38, 300])).map(
        (row) => row.slice(0, 10),
      ),
    ).toEqual(["WBC 01 11.", "Glucose 02"]);
  });
});

describe("dates under a row's values, and a table of what a value means", () => {
  const page = (...lines: [string, number, number][]) =>
    readAsIs({
      lines: lines.map(([text, x, y]) => ({ text, box: { x, y, width: text.length * 5, height: 8 } })),
      barcodes: [],
    }).map((row) => `${row.doubt ? "? " : ""}${said(row.reading.values)}`);

  it("a line of dates under the results and the earlier results is the row's days: no row, no table, no other day", () => {
    expect(
      page(
        ["Collected: Oct 14, 2026", 35, 120],
        ["Component", 39, 170],
        ["Your value", 201, 170],
        ["Previous value", 285, 170],
        ["Units", 399, 170],
        ["Standard range", 462, 170],
        ["Thyroid Stimulating Hormone", 39, 192],
        ["6.82 H", 201, 192],
        ["9.45 H", 285, 192],
        ["uIU/mL", 399, 192],
        ["0.27 - 4.20", 462, 192],
        ["(TSH)", 39, 203],
        ["10/14/2026", 201, 206],
        ["7/8/2026", 285, 206],
        ["Thyroxine, Free", 39, 227],
        ["1.02", 201, 227],
        ["0.81 L", 285, 227],
        ["ng/dL", 399, 227],
        ["0.93 - 1.70", 462, 227],
        ["10/14/2026", 201, 241],
        ["7/8/2026", 285, 241],
      ),
    ).toEqual([
      // A date under the earlier results of row after row is the layout's way: only the name in two lines asks.
      "? Thyroid Stimulating Hormone (TSH) 6.82 uIU/mL 0.27-4.20 high 2026-10-14",
      "Thyroxine, Free 1.02 ng/dL 0.93-1.70 2026-10-14",
    ]);
  });
});

describe("a date that may be two days, or none (B-3688, B-3681, B-3682)", () => {
  const read = (...lines: string[]) => readAsIs({ lines: typed(...lines), barcodes: [] });
  /** Each row: its name, value and day, then what its day asks, and whether the day is all its doubt. */
  const state = (...lines: string[]) =>
    read(...lines).map(({ reading: { values, unsure }, doubt, byField }) => ({
      row: [values.name, values.result, values.day].filter(Boolean).join(" "),
      asks: values.dayAsked?.split("\n")[0] ?? null,
      apart: values.dayApart?.split("\n")[0] ?? null,
      doubt: doubt ?? null,
      unsure: [...unsure],
      byDay: !!byField && unsure.join() === "day",
    }));
  const US = "Test\tResult\tUnits\tReference Range";
  const NA = "Sodium\t139\tmmol/L\t135-145";
  const HEADS = (...dates: string[]) => `Test\t${dates.join("\t")}\tUnits\tReference Range`;
  const DAY = { doubt: "unsure", unsure: ["day"], byDay: true };

  it.each(["26-01-09", "26/01/09", "26.01.09", "25/12/26"])("%s may start with its year: it asks", (date) => {
    expect(state(`Collected: ${date}`, US, NA)).toEqual([
      { row: "Sodium 139", asks: date, apart: null, ...DAY },
    ]);
    expect(state(HEADS(date), NA)).toEqual([{ row: "Sodium 139", asks: date, apart: null, ...DAY }]);
  });

  it("the page's own word on its order settles such a date, and a day over what a month holds never could be one", () => {
    expect(state("Dates are DD/MM/YY", "Collected: 26-01-09", US, NA)).toMatchObject([
      { row: "Sodium 139 2009-01-26", doubt: null },
    ]);
    expect(state("Collected: 25/12/2026", US, NA)).toMatchObject([
      { row: "Sodium 139 2026-12-25", doubt: null },
    ]);
  });

  it("three such heads are read the year first only where time proves that order alone", () => {
    const days = (...dates: string[]) =>
      read(HEADS(...dates), "Sodium\t139\t140\t141\tmmol/L\t135-145").map(
        ({ reading }) => reading.values.day ?? reading.values.dayAsked,
      );
    // Day first they would run 2012, 2010, 2011.
    expect(days("24-01-12", "25-02-10", "26-03-11")).toEqual(["2024-01-12", "2025-02-10", "2026-03-11"]);
    // Both orders run forward: nothing is proved.
    expect(days("24-01-09", "25-01-10", "26-01-11")).toEqual(["24-01-09\n0", "25-01-10\n0", "26-01-11\n0"]);
    // Nor with one among them that is the same day both ways: that one alone is sure.
    expect(days("25-01-24", "25-02-25", "25-03-26")).toEqual(["25-01-24\n0", "2025-02-25", "25-03-26\n0"]);
    expect(days("26-01-25", "26-02-26", "26-03-27")).toEqual(["26-01-25\n0", "2026-02-26", "26-03-27\n0"]);
  });

  it("a row's own date that may start with its year asks by itself, and the row stands under neither day", () => {
    for (const head of ["Collected", "Fecha", "Date"])
      for (const over of [[], ["Collected: 02/03/2026"]])
        expect(
          state(...over, `${US}\t${head}`, `${NA}\t26-01-09`, "Chloride\t101\tmmol/L\t98-107\t26-01-10"),
          `${head} ${over.join("")}`,
        ).toEqual([
          { row: "Sodium 139", asks: "26-01-09", apart: null, ...DAY },
          { row: "Chloride 101", asks: "26-01-10", apart: null, ...DAY },
        ]);
    // In a column of another kind of date it is no day of the row's.
    expect(state(`${US}\tPrinted`, `${NA}\t26-01-09`)).toMatchObject([{ row: "Sodium 139", asks: null }]);
  });

  it("a date that can't be month first still makes the page's other dates ask", () => {
    expect(state("Printed: 25/12/26", "Collected: 03/04/26", US, NA)).toMatchObject([
      { asks: "03/04/26", ...DAY },
    ]);
  });

  it("two days of taking on one line are two, spaced, by a tab or placed: nothing is sure", () => {
    for (const between of [" ", "\t"])
      expect(
        read(`Collected: 2026-01-05${between}Collected: 2026-03-01`, US, NA).map(({ doubt }) => doubt),
      ).toEqual(["unsure"]);
    const placed = [
      { ...at(0, 0, "Collected: 2026-01-05"), page: 0 },
      { ...at(300, 0, "Collected: 2026-03-01"), page: 0 },
      ...sheet(0, "", "", "Test|Result|Units|Range", "Sodium|139|mmol/L|135-145").filter(({ text }) => text),
    ];
    expect(readAsIs({ lines: placed, barcodes: [] }).map(({ doubt }) => doubt)).toEqual(["unsure"]);
    // The same day said twice is one.
    expect(state("Collected: 2026-01-05 Collected: 2026-01-05", US, NA)).toMatchObject([{ doubt: null }]);
  });

  it("a date nobody can read is a doubt on the day, for a head, down the side, in a history and in a row's own Date", () => {
    // One alone waits for the day the page is asked for; the date the page prints elsewhere is no offer.
    expect(state(HEADS("02/31/2026"), NA)).toEqual([{ row: "Sodium 139", asks: null, apart: null, ...DAY }]);
    // Two are two days: no one pick is both's.
    expect(state(HEADS("02/31/2026", "02/30/2026"), "Sodium\t139\t140\tmmol/L\t135-145")).toEqual([
      { row: "Sodium 139", asks: null, apart: "02/31/2026", ...DAY },
      { row: "Sodium 140", asks: null, apart: "02/30/2026", ...DAY },
    ]);
    expect(
      state("Date\tSodium (mmol/L)\tPotassium (mmol/L)", "02/31/2026\t139\t4.1", "02/30/2026\t140\t4.2").map(
        ({ row, apart, unsure }) => [row, apart, unsure],
      ),
    ).toEqual([
      ["Sodium 139", "02/31/2026", ["day"]],
      ["Potassium 4.1", "02/31/2026", ["day"]],
      ["Sodium 140", "02/30/2026", ["day"]],
      ["Potassium 4.2", "02/30/2026", ["day"]],
    ]);
    expect(state("Sodium (135-145 mmol/L)", "02/31/2026 140 mmol/L", "01/05/2026 141 mmol/L")).toMatchObject([
      { row: "Sodium 140", apart: "02/31/2026", doubt: "past", unsure: ["day"] },
      { row: "Sodium 141 2026-01-05", doubt: "past", unsure: [] },
    ]);
    // The row's own Date says another day than the page's: it doesn't take the page's.
    expect(
      state(
        "Collected: 02/03/2026",
        `${US}\tDate`,
        `${NA}\t02/31/2026`,
        "Chloride\t101\tmmol/L\t98-107\t02/03/2026",
      ),
    ).toMatchObject([
      { row: "Sodium 139", ...DAY },
      { row: "Chloride 101 2026-02-03", doubt: null },
    ]);
  });

  it("each head and each past date that reads two ways asks by itself, as printed", () => {
    expect(
      state(
        "Prueba\t05/01/2026\t01/05/2026\t03/02/2026\tUnidades\tValores de referencia",
        "Sodio\t139\t140\t141\tmmol/L\t135-145",
      ),
    ).toEqual(
      ["05/01/2026", "01/05/2026", "03/02/2026"].map((asks, i) => ({
        row: `Sodio ${139 + i}`,
        asks,
        apart: null,
        ...DAY,
      })),
    );
    expect(
      state("Printed 25/12/2025", HEADS("05.01.26", "01.05.26"), "Sodium\t139\t140\tmmol/L\t135-145").map(
        ({ asks }) => asks,
      ),
    ).toEqual(["05.01.26", "01.05.26"]);
    expect(
      state(
        ...["Birth date: 25/01/1950", "Collected: 03/14/2026", US, NA],
        ...["Previous results", "Potassium", "02/03/2026 4.1 mmol/L"],
      )[1],
    ).toMatchObject({ row: "Potassium 4.1", asks: "02/03/2026", doubt: "past", unsure: ["day"] });
    // Spaces round the slashes change no date.
    expect(state("Fecha de toma: 03 / 04 / 2026", US, NA)).toMatchObject([{ asks: "03/04/2026", ...DAY }]);
  });

  it("one line's rows stay in doubt together once their days are said", () => {
    const line = [
      "Printed 25/12/2025",
      HEADS("05/01/2026", "01/05/2026", "03/02/2026"),
      "Sodium\t139\t900\t138\tmmol/L\t135-145",
    ];
    expect(labDaySaid(read(...line), "2026-05-01").map(({ doubt }) => doubt)).toEqual([
      "unsure",
      "unsure",
      "unsure",
    ]);
  });
});

describe("two columns of tests side by side (B-3493)", () => {
  const HEAD = "Test|Result|Units|Range";
  const EDGES = [0, 120, 200, 280, 420, 540, 620, 700];
  const page = (rows: readonly string[], lower = 0) =>
    rows.flatMap((row, y) =>
      row
        .split("|")
        .flatMap((cell, x) => (cell.trim() ? [at(EDGES[x]!, y + (x >= 4 ? lower : 0), cell.trim())] : [])),
    );
  const rowsOf = (lines: ReturnType<typeof page>) =>
    readAsIs({ lines: level(lines), barcodes: [] }).map(({ reading: { values }, doubt }) => [
      said(values),
      doubt ?? null,
    ]);
  const TWO = [
    "Collected: 03/04/2026",
    `${HEAD}|${HEAD}`,
    "Sodium|139|mmol/L|135-145|Glucose|92|mg/dL|70-99",
    "Potassium|4.1|mmol/L|3.5-5.1|Albumin|4.0|g/dL|3.5-5.0",
  ];
  const RIGHT = [
    ["Sodium 139 mmol/L 135-145 2026-03-04", null],
    ["Potassium 4.1 mmol/L 3.5-5.1 2026-03-04", null],
    ["Glucose 92 mg/dL 70-99 2026-03-04", null],
    ["Albumin 4.0 g/dL 3.5-5.0 2026-03-04", null],
  ];

  it("each value under its own test, level or half a line lower, the page's day over both", () => {
    expect(rowsOf(page(TWO))).toEqual(RIGHT);
    expect(rowsOf(page(TWO, 0.5))).toEqual(RIGHT);
  });

  it("a test still pending never names its neighbour's value", () => {
    const pending = "Potassium|Pending|||Calcium|9.4|mg/dL|8.6-10.2";
    expect(rowsOf(page([...TWO.slice(0, 3), pending]))).toEqual([
      RIGHT[0],
      RIGHT[2],
      ["Calcium 9.4 mg/dL 8.6-10.2 2026-03-04", null],
    ]);
    // With nothing to show two columns: placed, by tabs and by spaces, no such row ticks.
    const alone = "Potassium|Pending|Calcium|9.4 mg/dL|8.6-10.2";
    expect(rowsOf(page(["Collected: 03/04/2026", alone])).filter(([, doubt]) => !doubt)).toEqual([]);
    for (const between of ["\t", " ", "   "])
      expect(sure("Collected: 03/04/2026", alone.replaceAll("|", between)), between).toEqual([]);
  });

  it("pasted, with nothing to tell the columns apart, nothing ticks", () => {
    expect(sure("Sodium Glucose 92 mg/dL 70-99", "Potassium Calcium 9.4 mg/dL 8.6-10.2")).toEqual([]);
    expect(sure(...TWO.map((row) => row.replaceAll("|", "\t")))).toEqual([]);
  });

  it("a test named by two tests' words is one test all the same", () => {
    for (const name of [
      "Albumin/Globulin Ratio",
      "Urea Nitrogen (BUN)",
      "Albumin Creatinine Ratio",
      "ALT SGPT",
      "HDL Cholesterol",
    ])
      expect(sure("Test\tResult\tUnits\tRange", `${name}\t30\tmg/g\t20-40`), name).toEqual([
        `${name} 30 mg/g 20-40`,
      ]);
  });
});

it("a line under a row of a page that was seen is never taken into its name by where it stands (B-3935)", () => {
  const lines = level([
    ...sheet(0, "Test|Result|Units|Range", "Glucose|92|mg/dL|70-99"),
    { ...at(0, 1.6, "Venous Plasma"), page: 0 },
    ...sheet(0, "Sodium|139|mmol/L|135-145").map((line) => ({
      ...line,
      box: { ...line.box!, y: at(0, 3.4, "").box!.y },
    })),
  ]);
  const first = (seen: boolean) => {
    const [row] = readAsIs({ lines, barcodes: [], ...(seen && { seen: true as const }) });
    return [row?.reading.values.name, row?.doubt];
  };
  // A file's own places are exact: there the line is the name's end, for a look.
  expect(first(false)).toEqual(["Glucose Venous Plasma", "unsure"]);
  expect(first(true)).toEqual(["Glucose", "unsure"]);
});

describe("a lab's code, status and method columns (B-4054)", () => {
  const HEAD = ["Code", "Test", "Result", "Units", "Range", "Flag", "Method", "Status"].join("\t");
  const row = (...cells: string[]) => cells.join("\t");
  const RIGHT = "Sodium 131 mmol/L 135-145 low";

  it("a row is sure with a code, a method and a final status beside it", () => {
    for (const code of ["C101", "2951-2", "001453"])
      expect(
        sure(HEAD, row(code, "Sodium", "131", "mmol/L", "135-145", "L", "Enzymatic", "Final")),
        code,
      ).toEqual([RIGHT]);
  });

  it("anything else under them is left for a look: not in yet, a flag out of its place", () => {
    for (const [method, status] of [
      ["Enzymatic", "Pending"],
      ["Enzymatic", "Corrected"],
      ["H", "Final"],
    ])
      expect(
        sure(HEAD, row("C101", "Sodium", "131", "mmol/L", "135-145", "L", method!, status!)),
        `${method} ${status}`,
      ).toEqual([]);
  });

  it("a row that stands shifted by an empty code never ticks an earlier result as this one", () => {
    expect(
      sure(row("Test", "Code", "Result", "Previous", "Units"), row("Sodium", "131", "140", "mmol/L")),
    ).toEqual([]);
  });
});

describe("a printed result nobody could read is offered, never dropped unsaid", () => {
  const HEAD = "Test\tResult\tUnits\tReference Range";
  const missed = (...lines: string[]) =>
    readAsIs({ lines: typed("Collected: 12/01/2026", HEAD, ...lines), barcodes: [] })
      .filter(({ doubt }) => doubt === "missed")
      .map(({ reading, source }) => [reading.values.name, reading.values.day, reading.unsure, source]);
  const SODIUM = "Sodium\t140\tmmol/L\t135-145";

  it("a listed test's line with its value lost, by its name and the report's day", () => {
    expect(missed(SODIUM, "Potassium\t\tmmol/L\t3.5-5.1")).toEqual([
      ["Potassium", "2026-12-01", [], "Potassium mmol/L 3.5-5.1"],
    ]);
    expect(missed(SODIUM, "Potassium ~~ 3.5-5.1")).toEqual([
      ["Potassium", "2026-12-01", [], "Potassium ~~ 3.5-5.1"],
    ]);
  });

  it.each([
    ["a result said to be none", "Vitamin D\tNone\tng/mL\t30-100"],
    ["one not back yet", "Zinc\tPending"],
    ["a sentence", "Glucose above 126 mg/dL on two mornings may mean diabetes, ask your doctor"],
    ["a doctor's line", "Ordering physician: Marlo Quist"],
    ["a page's foot", "Page 1 of 2"],
  ])("is not %s", (_, line) => {
    expect(missed(SODIUM, line)).toEqual([]);
  });

  it("is no medicine under its own heading", () => {
    expect(missed(SODIUM, "Medications", "Potassium 20 daily")).toEqual([]);
  });

  it("has the day it stands under, never another report's on the page, and none it can't tell", () => {
    const days = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] }).map(({ reading: { values, unsure } }) => [
        values.name,
        values.day,
        unsure.includes("day"),
      ]);
    const [UNREAD, CHLORIDE] = ["Potassium\t\tmmol/L\t3.5-5.1", "Chloride\t101\tmmol/L\t98-107"];
    const FIRST = ["Collected: 12/01/2026", HEAD, SODIUM];
    // Two days of taking: each is asked once for its rows, the unread one with them.
    expect(days(...FIRST, "Collected: 06/15/2026", HEAD, UNREAD, CHLORIDE)).toEqual([
      ["Sodium", "2026-12-01", true],
      ["Potassium", "2026-06-15", true],
      ["Chloride", "2026-06-15", true],
    ]);
    // With no row beside it that has its day, it has none, and is asked by itself.
    const asked = (...lines: string[]) =>
      readAsIs({ lines: typed(...lines), barcodes: [] })
        .filter(({ doubt }) => doubt === "missed")
        .map(({ reading: { values } }) => [values.day, !!values.dayApart]);
    expect(asked(...FIRST, "Collected: 06/15/2026", HEAD, UNREAD)).toEqual([[undefined, true]]);
    const dated = (day: string) => `Test\t${day}\tUnits\tReference Range`;
    expect(asked(dated("12/01/2026"), SODIUM, UNREAD)).toEqual([["2026-12-01", false]]);
    expect(asked(dated("12/01/2026"), SODIUM, dated("06/15/2026"), UNREAD)).toEqual([[undefined, true]]);
    // Under two dates' columns the lost value may be either's, whichever the row over it has.
    const grid = "Test\t12/01/2026\t06/15/2026\tUnits\tReference Range";
    expect(asked(grid, "Sodium\t140\t\tmmol/L\t135-145", "Potassium\t\t\tmmol/L\t3.5-5.1")).toEqual([
      [undefined, true],
    ]);
    // What a value means is no row to take a day from, and is asked its own as well.
    const levels = readAsIs({
      lines: [
        ...typed(...FIRST),
        ...typed(HEAD, "Desirable\t<200\tmg/dL", "High\t>240\tmg/dL", "Cholesterol\t\tmg/dL\t<200").map(
          (line) => ({ ...line, page: 1 }),
        ),
      ],
      barcodes: [],
    }).filter(({ doubt }) => doubt === "missed");
    expect(levels.length).toBeGreaterThan(1);
    expect(levels.every(({ reading: { values } }) => !values.day && !!values.dayApart)).toBe(true);
    // A PDF gives no cell where nothing is printed.
    const page = (n: number, ...lines: string[]) =>
      sheet(n, ...lines.map((line) => line.replace(/\t/g, "|"))).filter(({ text }) => text);
    const second = (...lines: string[]) =>
      readAsIs({ lines: level([...page(0, ...FIRST), ...page(1, ...lines)]), barcodes: [] })
        .filter(({ doubt }) => doubt === "missed")
        .map(({ reading }) => [reading.values.day, reading.unsure, !!reading.values.dayApart]);
    expect(second("Collected: 06/15/2026", HEAD, UNREAD)).toEqual([[undefined, ["day"], true]]);
    expect(second(HEAD, UNREAD)).toEqual([[undefined, ["day"], true]]);
  });

  it("alone makes no report", () => {
    expect(readAsIs({ lines: typed("Potassium ~~ 3.5-5.1"), barcodes: [] })).toEqual([]);
  });
});
