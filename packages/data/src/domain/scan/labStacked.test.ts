import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { pastedText } from "./pastedText";

// A portal's printed page of cards: a panel's heading, then a card a test, its name over a labelled range and
// its value beside the two in large type. Every page here is made up.

/** A line as a PDF gives it: where it starts, its top, its type's height. */
const line = (x: number, y: number, tall: number, text: string) => ({
  text,
  box: { x, y, width: text.length * tall * 0.5, height: tall },
  page: 0,
});
const page = (...lines: ReturnType<typeof line>[]) => ({ barcodes: [], lines });
/** Each row in a line: its name, value, unit, range, and what is in doubt ("ticked" for nothing). */
const rows = (text: Parameters<typeof readLabReport>[0]) =>
  readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
    [
      values.name,
      values.result,
      values.unit,
      values.rangeText ?? `${values.low}-${values.high}`,
      doubt ? [doubt, ...unsure].join(" ") : "ticked",
    ].join(" | "),
  );

const DAY = line(40, 20, 9, "Collected: Mar 9, 2026");
/** A card: the name, the value beside it in large type, a chip or none, the range's line under the name. */
const card = (y: number, name: string, value: string, range: string, chip?: string) => [
  line(52, y, 10, name),
  line(470, y + 3, 15, value),
  ...(chip ? [line(548, y + 10, 8, chip)] : []),
  line(52, y + 14, 8.5, range),
];

describe("cards under a panel's heading", () => {
  const four = (heading: string, second: string) =>
    rows(
      page(
        DAY,
        line(40, 60, 11.5, heading),
        ...card(86, "Calcium", "9.1 mg/dL", "Normal value: 8.6 - 10.3 mg/dL", "Normal"),
        ...card(133, "Phosphorus", "5.2 mg/dL", "Normal value: 2.5 - 4.5 mg/dL", "High"),
        line(40, 180, 11.5, second),
        ...card(206, "Magnesium", "2.0 mg/dL", "Normal value: 1.6 - 2.6 mg/dL"),
        ...card(253, "Ferritin", "44 ng/mL", "Normal value: >15 ng/mL"),
      ),
    );

  it("the heading's first card is a row of its own: a line with a test and its value is no value of the heading", () => {
    expect(four("Bone Panel", "Iron Studies")).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | unsure",
      "Phosphorus | 5.2 | mg/dL | 2.5-4.5 | unsure",
      "Magnesium | 2.0 | mg/dL | 1.6-2.6 | unsure",
      "Ferritin | 44 | ng/mL | >15 | unsure",
    ]);
  });

  it("a heading no word shows to be a panel's may be the name's line: the line under it is its value still", () => {
    // "Urine" over "Magnesium 2.0 mg/dL" says what was tested; so do "Goal" and "Last year" what the value is.
    for (const heading of ["Urine", "Goal", "Last year"]) {
      const read = four("Bone Panel", heading);
      expect(
        read.map((row) => row.split(" | ")[0]),
        heading,
      ).toEqual(["Calcium", "Phosphorus", heading, "Ferritin"]);
      expect(
        read.filter((row) => row.endsWith("ticked")),
        heading,
      ).toEqual([]);
    }
  });
});

describe("a value in large type beside a name and the labelled line under it", () => {
  it("is the name's: the labelled line is a row of its own, and its label's word is no result", () => {
    const read = rows(
      page(
        DAY,
        ...card(40, "Calcium", "9.1 mg/dL", "Normal value: 8.6 - 10.3 mg/dL"),
        ...card(87, "Phosphorus", "3.3 mg/dL", "Normal value: 2.5 - 4.5 mg/dL"),
        ...card(134, "Ferritin", "<8 ng/mL", "Normal value: >15 ng/mL"),
      ),
    );
    expect(read).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | unsure",
      "Phosphorus | 3.3 | mg/dL | 2.5-4.5 | unsure",
      "Ferritin | <8 | ng/mL | >15 | unsure",
    ]);
  });

  it("a name's own second line under it, no label, stays with its name", () => {
    const read = rows(
      page(
        DAY,
        line(52, 40, 10, "Alkaline"),
        line(470, 45, 15, "61 U/L"),
        line(52, 53, 10, "Phosphatase"),
        line(52, 67, 8.5, "Normal value: 40 - 120 U/L"),
      ),
    );
    expect(read.map((row) => row.split(" | ")[0])).toEqual(["Alkaline Phosphatase"]);
    expect(read[0]).toContain("61 | U/L | 40-120");
  });
});

describe("cards set side by side", () => {
  /** A card down from `y` at the edge `x`: the name, the value in large type under it, the range's line. */
  const tile = (x: number, y: number, name: string, value: string, range: string) => [
    line(x, y, 10, name),
    line(x, y + 16, 19, value),
    line(x, y + 42, 8, range),
  ];
  const HEAD = line(40, 20, 9, "Collected 2026-03-09");

  it("are read a column at a time where a range stands across a row, each filled and for a look", () => {
    const read = rows(
      page(
        HEAD,
        ...tile(46, 60, "Calcium", "9.1", "Normal range: 8.6 - 10.3 mg/dL"),
        ...tile(320, 60, "Phosphorus", "5.2 High", "Normal range: 2.5 - 4.5 mg/dL"),
        ...tile(46, 136, "Ferritin", "44", "Normal range: >15 ng/mL"),
        ...tile(320, 136, "Magnesium", "2.0", "Normal range: 1.6 - 2.6 mg/dL"),
      ),
    );
    expect(read).toEqual([
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | unsure",
      "Ferritin | 44 | ng/mL | >15 | unsure",
      "Phosphorus | 5.2 | mg/dL | 2.5-4.5 | unsure",
      "Magnesium | 2.0 | mg/dL | 1.6-2.6 | unsure",
    ]);
  });

  it("a card with no neighbour under a run of them is read by itself", () => {
    const read = rows(
      page(
        HEAD,
        ...tile(46, 60, "Calcium", "9.1", "Normal range: 8.6 - 10.3 mg/dL"),
        ...tile(320, 60, "Phosphorus", "3.3", "Normal range: 2.5 - 4.5 mg/dL"),
        ...tile(46, 136, "Magnesium", "2.0", "Normal range: 1.6 - 2.6 mg/dL"),
      ),
    );
    // The run of two ends on its row of ranges: the card under it is read by itself.
    expect(read.map((row) => row.split(" | ").slice(0, 2).join(" "))).toEqual([
      "Calcium 9.1",
      "Phosphorus 3.3",
      "Magnesium 2.0",
    ]);
  });

  it("a table of two columns is no pair of cards: no label stands across a row of it", () => {
    const read = rows(
      page(
        HEAD,
        line(46, 60, 10, "Calcium"),
        line(320, 60, 10, "9.1 mg/dL"),
        line(46, 76, 10, "Phosphorus"),
        line(320, 76, 10, "3.3 mg/dL"),
        line(46, 92, 10, "Fasting: yes"),
        line(320, 92, 10, "Drawn by: lab staff"),
      ),
    );
    expect(read.map((row) => row.split(" | ").slice(0, 2).join(" "))).toEqual([
      "Calcium 9.1",
      "Phosphorus 3.3",
    ]);
  });
});

describe("an earlier result with its own date beside it", () => {
  const read = (...lines: string[]) =>
    readLabReport(pastedText(["Collected: 05/21/2026", ...lines].join("\n").replaceAll(" | ", "\t"))).map(
      ({ doubt, reading: { values } }) =>
        [values.name, values.result, values.flag ?? "-", values.day, doubt ?? "ticked"].join(" | "),
    );

  it("under a heading nobody knows its date is left unread: the row asks, and no earlier result is made of it", () => {
    expect(
      read(
        "Test | Result | Flag | Units | Reference Interval | Previous | Prev Date",
        "Calcium | 9.1 |  | mg/dL | 8.6-10.3 | 10.9 H | 11/28/25",
        "Ferritin | 44 |  | ng/mL | 15-150 |  | ",
      ),
    ).toEqual(["Calcium | 9.1 | - | 2026-05-21 | unsure", "Ferritin | 44 | - | 2026-05-21 | ticked"]);
  });

  it("with no date beside it, or two, it is no row: nothing says its day", () => {
    const rows = read(
      "Test | Result | Units | Reference Interval | Previous | Prev Date",
      "Calcium | 9.1 | mg/dL | 8.6-10.3 | 10.9 | ",
      "Ferritin | 44 | ng/mL | 15-150 | 61 | 11/28/25 12/30/25",
    );
    expect(rows.map((row) => row.split(" | ").slice(0, 2).join(" "))).toEqual(["Calcium 9.1", "Ferritin 44"]);
  });
});

describe("what a fresh reader set to break these rules found", () => {
  const HEAD = line(40, 20, 9, "Collected: 03/09/2026");
  const table = (...lines: [string, string][]) =>
    lines.flatMap(([left, right], k) => [line(46, 40 + 14 * k, 10, left), line(300, 40 + 14 * k, 10, right)]);
  const short = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.day, doubt ?? "ticked"].join(" | "),
    );

  it("a table of two columns with one label said across a row of it is still a table", () => {
    expect(
      short(
        page(
          HEAD,
          ...table(
            ["Test", "Result"],
            ["HIV Antibody", "Positive"],
            ["Lab: Moss", "Lab: Moss"],
            ["HCV Antibody", "Negative"],
          ),
        ),
      ),
    ).toEqual([
      "HIV Antibody | Positive | 2026-03-09 | ticked",
      "HCV Antibody | Negative | 2026-03-09 | ticked",
    ]);
    // A range said across a row under a name and its value: a table's rows, never two cards.
    const ranged = short(
      page(
        HEAD,
        ...table(
          ["Calcium", "9.1 mg/dL"],
          ["Range: 8.6-10.3", "Range: 8.6-10.3"],
          ["Phosphorus", "3.3 mg/dL"],
          ["Range: 2.5-4.5", "Range: 2.5-4.5"],
        ),
      ),
    );
    expect(ranged.map((row) => row.split(" | ").slice(0, 2).join(" "))).toEqual([
      "Calcium 9.1",
      "Phosphorus 3.3",
    ]);
  });

  it("cards side by side each under a day of its own are not read by columns: no card takes the other's day", () => {
    const read = short(
      page(
        ...table(
          ["Collected: 03/09/2026", "Collected: 04/15/2026"],
          ["Calcium", "Sodium"],
          ["9.1 mg/dL", "141 mmol/L"],
          ["Range: 8.6-10.3", "Range: 135-145"],
        ),
      ),
    );
    expect(read.filter((row) => row.endsWith("ticked"))).toEqual([]);
  });

  const pasted = (...lines: string[]) =>
    short(pastedText(["Collected: 05/21/2026", ...lines].join("\n").replaceAll(" | ", "\t")));

  it("a date under the earlier result's heading with no earlier value beside it is left unread: the row asks", () => {
    // The paste dropped the empty Result cell: the value is the earlier one.
    expect(pasted("Test | Result | Previous | Prev Date", "Calcium | 10.9 mg/dL | 11/28/25")).toEqual([
      "Calcium | 10.9 | 2026-05-21 | unsure",
    ]);
  });

  it("an earlier result's date that reads two ways, or stands beside two earlier columns, gives no past row", () => {
    expect(
      pasted("Test | Result | Units | Previous | Prev Date", "Calcium | 9.1 | mg/dL | 10.9 | 06/04/2026"),
    ).toEqual(["Calcium | 9.1 | 2026-05-21 | unsure"]);
    expect(
      pasted(
        "Test | Result | Units | Previous | Prev Date | Previous | Prev Date",
        "Calcium | 9.1 | mg/dL | 10.9 |  | 8.8 | 01/15/25",
      ).filter((row) => row.endsWith("past")),
    ).toEqual([]);
  });
});

describe("what a second fresh reader found", () => {
  const short = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.flag ?? "-", doubt ?? "ticked"].join(" | "),
    );

  it("a chip under the left card of two is no flag of the right one: cards read by columns tick nothing", () => {
    const read = short(
      page(
        line(46, 20, 9, "Collected: 03/09/2026"),
        ...[
          ["Calcium", "Sodium"],
          ["11.1 mg/dL", "141 mmol/L"],
          ["Normal range: 8.6-10.3", "Normal range: 135-145"],
        ].flatMap(([left, right], k) => [
          line(46, 40 + 14 * k, 10, left!),
          line(300, 40 + 14 * k, 10, right!),
        ]),
        line(54, 82, 10, "High"),
      ),
    );
    expect(read.filter((row) => row.endsWith("ticked"))).toEqual([]);
  });

  it("a slightly turned table of a file's own text is read in step: no row takes its neighbour's value", () => {
    const turn = (x: number, y: number, text: string) =>
      line(x - 0.02 * (y - 60), y + 0.02 * (x - 46), 9, text);
    const tests = ["Sodium 141 mmol/L 135-145", "Potassium 4.1 mmol/L 3.5-5.1", "Chloride 101 mmol/L 98-107"];
    const all = [
      ...tests,
      "Calcium 9.4 mg/dL 8.6-10.3",
      "Glucose 91 mg/dL 65-99",
      "Albumin 4.1 g/dL 3.5-5.0",
    ];
    const many = [...all, ...all.map((row) => `Urine ${row}`), ...all.map((row) => `Serum ${row}`)];
    const read = short(
      page(
        turn(46, 30, "Collected: 03/09/2026"),
        ...["Test", "Result", "Units", "Reference Range"].map((head, i) =>
          turn([46, 400, 490, 560][i]!, 60, head),
        ),
        ...many.flatMap((row, k) => {
          const cells = row.split(" ");
          const [range, unit, value] = [cells.pop()!, cells.pop()!, cells.pop()!];
          const y = 72 + 12 * k;
          return [
            turn(46, y, cells.join(" ")),
            turn(420 - value.length * 4.5, y, value),
            turn(490, y, unit),
            turn(560, y, range),
          ];
        }),
      ),
    );
    const values = new Map(many.map((row) => [row.split(" ").slice(0, -3).join(" "), row.split(" ").at(-3)]));
    for (const row of read.filter((one) => one.endsWith("ticked"))) {
      const [name, result] = row.split(" | ");
      expect(result, row).toBe(values.get(name!));
    }
    expect(read.filter((row) => row.endsWith("ticked")).length).toBeGreaterThan(12);
  });
});

describe("what a third fresh reader found", () => {
  const short = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, doubt ?? "ticked"].join(" | "),
    );
  const DAY = line(40, 20, 9, "Collected: 03/19/2026");

  it("a turned table under a straight letter is read as before: no row takes its neighbour's value", () => {
    const letter = [
      "Harbor Clinic",
      "Alder Way",
      "Fox Harbor",
      "Patient copy",
      "Dear Ada Finch,",
      "Your results are below.",
    ];
    const tests: [string, string, string][] = [
      ["ALT", "19 U/L", "7-56"],
      ["Ferritin", "44 ng/mL", "15-150"],
      ["Magnesium", "2.0 mg/dL", "1.6-2.6"],
      ["Chloride", "101 mmol/L", "98-107"],
      ["Sodium", "141 mmol/L", "135-145"],
      ["Albumin", "4.2 g/dL", "3.5-5.0"],
      ["Calcium", "9.4 mg/dL", "8.6-10.3"],
    ];
    const turn = (x: number, y: number, text: string) =>
      line(x - 0.0305 * (y - 204), y + 0.0305 * (x - 46), 9, text);
    const read = short(
      page(
        DAY,
        ...letter.map((text, k) => line(40, 40 + 12 * k, 9, text)),
        line(46, 204, 9, "Test"),
        line(255.3, 204, 9, "Result"),
        line(403, 204, 9, "Reference Range"),
        ...tests.flatMap(([name, value, range], k) => {
          const y = 219.3 + 15.3 * k;
          return [turn(46, y, name), turn(255.3, y, value), turn(403, y, range)];
        }),
      ),
    );
    const values = new Map(tests.map(([name, value]) => [name, value.split(" ")[0]]));
    const ticked = read.filter((row) => row.endsWith("ticked"));
    for (const row of ticked) expect(row.split(" | ")[1], row).toBe(values.get(row.split(" | ")[0]!));
    expect(ticked.length).toBeGreaterThanOrEqual(6);
  });

  it("cards with a second labelled line or a stray word by the value are no plain cards: read as before", () => {
    const card = (y: number, name: string, value: string, range: string) => [
      line(52, y, 9, name),
      line(200, y + 5, 11.7, value),
      line(110, y + 7, 8, "View"),
      line(52, y + 14, 9, "Note: fasting"),
      line(52, y + 28, 9, `Reference range: ${range}`),
    ];
    const read = short(
      page(
        DAY,
        ...card(40, "Sodium", "141 mmol/L", "135-145 mmol/L"),
        ...card(102, "Calcium", "9.1 mg/dL", "8.6-10.3 mg/dL"),
        ...card(164, "Potassium", "4.1 mmol/L", "3.5-5.1 mmol/L"),
      ),
    );
    expect(read.filter((row) => row.endsWith("ticked"))).toEqual([]);
  });
});

describe("a page read by the rules for cards", () => {
  it("fills its rows and ticks none: every one is for a look", () => {
    const card = (y: number, name: string, value: string, range: string) => [
      line(52, y, 10, name),
      line(470, y + 3, 15, value),
      line(52, y + 14, 8.5, `Normal value: ${range}`),
    ];
    const read = readLabReport(
      page(
        line(40, 20, 9, "Collected: 03/19/2026"),
        ...card(60, "Calcium", "9.1 mg/dL", "8.6 - 10.3 mg/dL"),
        ...card(110, "Sodium", "141 mmol/L", "135 - 145 mmol/L"),
        ...card(160, "Potassium", "4.1 mmol/L", "3.5 - 5.1 mmol/L"),
      ),
    );
    expect(read.map(({ doubt, reading: { values } }) => [values.name, values.result, doubt])).toEqual([
      ["Calcium", "9.1", "unsure"],
      ["Sodium", "141", "unsure"],
      ["Potassium", "4.1", "unsure"],
    ]);
  });
});

describe("what a fifth reader found on ordinary pages, against the landed rules", () => {
  const X = [46, 190, 270, 350];
  const DAY = line(40, 20, 9, "Collected: 03/19/2026");
  const row = (y: number, ...cells: string[]) => cells.map((text, i) => line(X[i]!, y, 9, text));
  const head = (y: number) => row(y, "Test", "Result", "Units", "Reference Range");
  const read = (...lines: ReturnType<typeof line>[]) =>
    readLabReport(page(DAY, ...lines)).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.day ?? "no day", doubt ?? "ticked"].join(" | "),
    );

  it("a street's number at a page's foot is no laboratory's code: the names keep their own digits", () => {
    expect(
      read(
        ...head(50),
        ...row(64, "Vitamin B 12", "450", "pg/mL", "232-1245"),
        ...row(78, "Holo Vitamin B 12", "88", "pmol/L", "35-140"),
        ...row(92, "Sodium", "141", "mmol/L", "135-145"),
        line(46, 120, 9, "12 Harbor Row, Moss Bay Clinic, Alder"),
      )
        .slice(0, 2)
        .map((one) => one.split(" | ")[0]),
    ).toEqual(["Vitamin B 12", "Holo Vitamin B 12"]);
  });

  it("nor is a sentence that opens on a number, and a row that opens on two digits is no list's line", () => {
    const hpv = readLabReport(
      page(
        DAY,
        ...["Test", "Result", "Reference Range"].map((text, i) => line(X[i]!, 50, 9, text)),
        ...["HPV 16", "Not Detected", "Not Detected"].map((text, i) => line(X[i]!, 64, 9, text)),
        ...["HPV 18", "Not Detected", "Not Detected"].map((text, i) => line(X[i]!, 78, 9, text)),
        line(46, 110, 9, "16 and 18 are the high risk types"),
        line(46, 122, 9, "18 is found with adenocarcinoma more often"),
      ),
    ).map((one) => one.reading.values.name);
    expect(hpv.slice(0, 2)).toEqual(["HPV 16", "HPV 18"]);
    expect(
      read(
        ...head(50),
        ...row(64, "Sodium 01", "141", "mmol/L", "135-145"),
        ...row(78, "17 Hydroxyprogesterone LCMS 02", "44", "ng/dL", "<200"),
        ...row(92, "Calcium 01", "9.4", "mg/dL", "8.6-10.3"),
        line(46, 130, 9, "01 NGTN Northgate Tennyson, 5 Cedar Commons"),
        line(46, 142, 9, "02 WLRF Willow Reference, 9 Larch Yard"),
      ).map((one) => one.split(" | ")[0]),
    ).toEqual(["Sodium", "17 Hydroxyprogesterone LCMS", "Calcium"]);
  });

  it("a day said in words between two tables leaves the rows under it with no day of the page's", () => {
    for (const said of [
      "Results of the 9th of January",
      "Drawn January the 9th",
      "Results from May, on the 4th",
    ]) {
      const rows = read(
        ...head(50),
        ...row(64, "Sodium", "141", "mmol/L", "135-145"),
        ...row(78, "Potassium", "4.1", "mmol/L", "3.5-5.1"),
        line(46, 110, 9, said),
        ...head(130),
        ...row(144, "Calcium", "9.4", "mg/dL", "8.6-10.3"),
        ...row(158, "Glucose", "91", "mg/dL", "65-99"),
      );
      expect(
        rows.slice(2).filter((one) => one.endsWith("ticked")),
        said,
      ).toEqual([]);
    }
  });

  it("a panel's heading close under a row is no end of that row's name", () => {
    expect(
      read(
        ...head(50),
        ...row(66, "Sodium", "141", "mmol/L", "135-145"),
        ...row(82, "Glucose", "118", "mg/dL", "65-99"),
        line(46, 93, 9, "Thyroid"),
        ...row(112, "Calcium", "9.4", "mg/dL", "8.6-10.3"),
        ...row(128, "Albumin", "4.2", "g/dL", "3.5-5.0"),
      )[1],
    ).toBe("Glucose | 118 | 2026-03-19 | ticked");
  });

  it("a row of two cells under a run of three cards is a row of its own", () => {
    const three = (y: number, ...cells: string[]) =>
      cells.map((text, i) => line([46, 286, 526][i]!, y, 9, text));
    const rows = read(
      ...three(50, "Sodium", "Leptin", "Hemoglobin"),
      ...three(64, "141 mmol/L", "7.7 ng/mL", "13.9 g/dL"),
      ...three(78, "Reference range: 135-145", "Reference range: 0.5-12.7", "Reference range: 12.0-16.0"),
      line(46, 130, 9, "Hematocrit"),
      line(286, 130, 9, "41.2 % 36.0-46.0"),
    );
    expect(rows.find((one) => one.startsWith("Hematocrit"))).toBe("Hematocrit | 41.2 | 2026-03-19 | ticked");
  });
});

describe("what the last reader found on ordinary pages, against the landed rules", () => {
  const X = [46, 230, 300, 360, 450];
  /** A page of placed rows: a string is a line alone, an array a row of cells at `xs`. */
  const placed = (xs: number[], ...lines: (string | string[])[]) =>
    readLabReport(
      page(
        ...lines.flatMap((one, at) =>
          typeof one === "string"
            ? [line(46, 20 + 16 * at, 9, one)]
            : one.flatMap((cell, i) => (cell ? [line(xs[i]!, 20 + 16 * at, 9, cell)] : [])),
        ),
      ),
    ).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.flag ?? "-", doubt ? "asked" : "ticked"].join(" | "),
    );
  const DATE = "Collected: 03/19/2026";
  const HEAD = ["Test", "Result", "Flag", "Units", "Reference Range"];

  it("a test named by a number alone is a row", () => {
    expect(
      placed(X, DATE, HEAD, ["14", "1.6", "", "ug/mL", ">1.3"], ["19F", "1.9", "", "ug/mL", ">1.3"]).map(
        (one) => one.split(" | ")[0],
      ),
    ).toEqual(["14", "19F"]);
  });

  it("a name whose two digits come off as a laboratory's code is filled and never ticked", () => {
    const rows = placed(
      X,
      DATE,
      HEAD,
      ["HPV 16", "Not Detected", "", "", "Not Detected"],
      ["HPV 18", "Not Detected", "", "", "Not Detected"],
      "16 High risk type, linked with squamous cancer",
      "18 High risk type, linked with glandular cancer",
    );
    expect(rows).toHaveLength(2);
    expect(rows.filter((one) => one.endsWith("ticked"))).toEqual([]);
  });

  it("a date under the earlier results' column leaves every row of its table for a look", () => {
    const rows = placed(
      X,
      DATE,
      ["Test", "Result", "Previous", "Units", "Reference Range"],
      ["Glucose", "118", "92", "mg/dL", "65-99"],
      ["Sodium", "141", "139", "mmol/L", "135-145"],
      ["", "", "02/11/2026"],
      ["Glucose", "101", "92", "mg/dL", "65-99"],
    );
    expect(rows.map((one) => one.split(" | ").slice(0, 2).join(" "))).toEqual([
      "Glucose 118",
      "Sodium 141",
      // The earlier result the date stands under, with that day: asked as any earlier one.
      "Sodium 139",
      "Glucose 101",
    ]);
    expect(rows.filter((one) => one.endsWith("ticked"))).toEqual([]);
  });

  it("a header that names its names' column over dates heads a table of its own, under a table of results", () => {
    const rows = placed(
      [46, 230, 330, 430],
      DATE,
      ["Test", "Result", "Previous", "Units"],
      ["Glucose", "101", "92", "mg/dL"],
      ["Test", "2026-10-14", "2026-08-14"],
      ["Sodium", "141 mmol/L", "139 mmol/L"],
    );
    expect(rows.map((one) => one.split(" | ").slice(0, 2).join(" "))).toEqual([
      "Glucose 101",
      "Sodium 141",
      "Sodium 139",
    ]);
  });

  it("words close under a row that may start the next row's name leave that row for a look too", () => {
    const at = (y: number, ...cells: string[]) => cells.map((cell, i) => line(X[i]!, y, 9, cell));
    const rows = readLabReport(
      page(
        line(46, 20, 9, DATE),
        ...at(50, "Test", "Result", "Units", "Reference Range"),
        ...at(66, "Sodium", "141", "mmol/L", "135-145"),
        line(46, 78, 9, "Alkaline"),
        ...at(94, "Phosphatase", "61", "U/L", "40-120"),
      ),
    );
    expect(rows.map((row) => row.reading.values.result)).toEqual(["141", "61"]);
    expect(rows.filter((row) => !row.doubt)).toEqual([]);
    expect(rows[1]!.source).toContain("Alkaline");
  });

  it("one code alone proves no laboratory's list: names that all end on the same two digits keep them", () => {
    expect(
      placed(
        X,
        DATE,
        HEAD,
        ["Vitamin B 12", "450", "", "pg/mL", "232-1245"],
        ["Holo Vitamin B 12", "88", "", "pmol/L", "35-140"],
        "",
        "12 Harbor Row, Moss Bay Clinic, Alder",
      ).map((one) => one.split(" | ")[0]),
    ).toEqual(["Vitamin B 12", "Holo Vitamin B 12"]);
  });

  it("'Normal' and 'Abnormal' head no halves of a result's column: the table's own Result column is read", () => {
    expect(
      placed(
        [46, 200, 300, 400, 480],
        DATE,
        ["Test", "Result", "Normal", "Abnormal"],
        ["Protein", "Trace", "Negative", "A"],
        ["Color", "Yellow", "Yellow", ""],
      ).map((one) => one.split(" | ").slice(0, 2).join(" ")),
    ).toEqual(["Protein Trace", "Color Yellow"]);
  });

  it("a result's column in two halves, whichever way round, fills its rows and ticks none", () => {
    for (const rows of [
      placed(
        [46, 180, 250, 400, 232],
        DATE,
        ["Test", "Out of Range", "In Range", "Reference"],
        ["HIV", "", "", "Non-reactive", "Non-reactive"],
      ),
      placed(
        [40, 150, 230, 320, 400, 470],
        DATE,
        ["Test", "In Range", "Out of Range", "Result", "Units", "Reference"],
        ["Nitrite", "Negative", "", "Negative", "", "Negative"],
      ),
    ]) {
      expect(rows).toHaveLength(1);
      expect(rows.filter((one) => one.endsWith("ticked"))).toEqual([]);
    }
  });
});

it("'In Range | Out Of Range' beside a day's column of results ticks nothing: the half flags the row's own result only", () => {
  const xs = [40, 244, 325, 406, 500];
  const at = (y: number, ...cells: (string | null)[]) =>
    cells.flatMap((text, i) => (text ? [line(xs[i]!, y, 9, text)] : []));
  const rows = readLabReport(
    page(
      line(40, 20, 9, "Collected: 03/19/2026"),
      ...at(50, "Test Name", "In Range", "Out Of Range", "Reference Range", "Jun 1, 2026"),
      ...at(66, "Glucose", null, "134", "65-99 mg/dL", "90"),
      ...at(80, "Sodium", "139", null, "135-146 mmol/L", "140"),
    ),
  );
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
});

describe("a national lab's page that prints where each test was run", () => {
  /** A test of the layout: its name with the site's code, its cells level with it, the earlier result's date under. */
  const X = [31, 214, 309, 403, 475];
  const HEAD = ["Test", "Current Result and Flag", "Previous Result and Date", "Units", "Reference Interval"];
  const test = (
    y: number,
    name: string,
    result: string,
    flag: string,
    before: string,
    unit: string,
    range: string,
  ) => [
    line(31, y, 8, name),
    line(214, y + 1, 8, result),
    ...(flag ? [line(236, y + 1, 8, flag)] : []),
    ...(before ? [line(309, y + 1, 8, before), line(309, y + 13, 6, "12/02/2025")] : []),
    line(403, y + 1, 8, unit),
    line(475, y + 1, 8, range),
  ];
  const read = (...tests: ReturnType<typeof line>[][]) =>
    readLabReport(
      page(
        line(403, 74, 8, "Date collected: 03/14/2026"),
        ...HEAD.map((text, i) => line(X[i]!, 153, 7, text)),
        line(31, 172, 9, "CBC With Differential/Platelet"),
        ...tests.flat(),
        line(
          28,
          700,
          7,
          "01 BN Brookline North Laboratory, 14 Alder Way, Fenwick, NC 27000 Dir: Rowan Hale, MD",
        ),
        line(
          28,
          710,
          7,
          "02 CS Cedar South Reference Lab, 9 Larch Yard, Moss Bay, NC 27001 Dir: Ines Quill, PhD",
        ),
      ),
    ).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.unit, values.flag ?? "-", doubt ?? "ticked"].join(" | "),
    );

  it("a code with a leading zero after most names comes off them, and the rows tick", () => {
    expect(
      read(
        test(185, "WBC 01", "5.2", "", "5.6", "x10E3/uL", "3.4-10.8"),
        test(209, "RBC 01", "3.51", "Low", "3.72", "x10E6/uL", "3.77-5.28"),
        test(233, "Platelets 01", "250", "", "", "x10E3/uL", "150-450"),
        test(257, "Ferritin 02", "44", "", "51", "ng/mL", "15-150"),
      ).filter((row) => !row.endsWith("past")),
    ).toEqual([
      "WBC | 5.2 | x10E3/uL | - | ticked",
      "RBC | 3.51 | x10E6/uL | low | ticked",
      "Platelets | 250 | x10E3/uL | - | ticked",
      "Ferritin | 44 | ng/mL | - | ticked",
    ]);
  });

  it("two digits with no leading zero are a name's own, however many names end on them", () => {
    expect(
      read(
        test(185, "Vitamin B 12", "450", "", "", "pg/mL", "232-1245"),
        test(209, "HPV 16", "0.2", "", "", "index", "0.0-0.9"),
        test(233, "HPV 18", "0.1", "", "", "index", "0.0-0.9"),
      ).map((row) => row.split(" | ")[0]),
    ).toEqual(["Vitamin B 12", "HPV 16", "HPV 18"]);
  });

  it("'(calc)' after a unit or a range is nobody's value", () => {
    const rows = readLabReport(
      page(
        line(40, 20, 9, "COLLECTED: 03/19/2026"),
        ...["Test Name", "Result", "Reference Range"].map((text, i) => line([40, 244, 406][i]!, 50, 9, text)),
        ...["LDL-CHOLESTEROL", "88", "<100 mg/dL (calc)"].map((text, i) =>
          line([40, 244, 406][i]!, 66, 9, text),
        ),
        ...["A/G RATIO", "1.6", "1.0-2.5 (calc)"].map((text, i) => line([40, 244, 406][i]!, 80, 9, text)),
      ),
    ).map(({ doubt, reading: { values } }) =>
      [
        values.name,
        values.result,
        values.unit ?? "-",
        values.rangeText ?? `${values.low}-${values.high}`,
        doubt ?? "ticked",
      ].join(" | "),
    );
    expect(rows).toEqual([
      "LDL-CHOLESTEROL | 88 | mg/dL | <100 | ticked",
      "A/G RATIO | 1.6 | - | 1.0-2.5 | ticked",
    ]);
  });
});

describe("an earlier result with its date on the line under it", () => {
  const X = [31, 214, 309, 403, 475];
  const HEAD = ["Test", "Current Result and Flag", "Previous Result and Date", "Units", "Reference Interval"];
  const read = (collected: string) =>
    readLabReport(
      page(
        line(403, 74, 8, `Date collected: ${collected}`),
        ...HEAD.map((text, i) => line(X[i]!, 153, 7, text)),
        ...["WBC", "5.2", "5.6", "x10E3/uL", "3.4-10.8"].map((text, i) => line(X[i]!, 186, 8, text)),
        line(309, 198, 6, "12/02/2025"),
        ...["RBC", "3.51", "3.72", "x10E6/uL", "3.77-5.28"].map((text, i) => line(X[i]!, 210, 8, text)),
        line(309, 222, 6, "12/02/2025"),
      ),
    ).map(({ doubt, reading: { values } }) =>
      [values.name, values.result, values.day ?? "-", doubt ?? "ticked"].join(" | "),
    );

  it("is that day's value, asked as any earlier one, where the page's own dates show how it writes them", () => {
    // "03/14/2026" reads one way only, month first: so does "12/02/2025".
    expect(read("03/14/2026")).toEqual([
      "WBC | 5.2 | 2026-03-14 | ticked",
      "WBC | 5.6 | 2025-12-02 | past",
      "RBC | 3.51 | 2026-03-14 | ticked",
      "RBC | 3.72 | 2025-12-02 | past",
    ]);
  });

  it("is left unread where nothing on the page shows which way its date reads", () => {
    expect(read("Mar 14, 2026").filter((row) => row.endsWith("past"))).toEqual([]);
    // The same number twice shows no order, however each is written.
    expect(read("01/1/2026").filter((row) => row.endsWith("past"))).toEqual([]);
  });
});

describe("a portal's page as a browser prints it", () => {
  /** A sheet's lines, each under the sheet before it, as a PDF's own text gives them. */
  const on = (sheet: number, ...lines: ReturnType<typeof line>[]) =>
    [
      line(28, 20, 6.4, "10/22/24, 7:48 PM"),
      line(504, 20, 6.4, "Harborview Portal - Test Results"),
      ...lines,
      line(28, 739, 6.4, "https://portal.harborview-example.org/results/detail?order=7"),
      line(574, 739, 6.4, `${sheet + 1}/2`),
    ].map((one) => ({ ...one, box: { ...one.box, y: one.box.y + 760 * sheet }, page: sheet }));
  /** A card of the print: the value at the right, a hair over its name; the range's line under; words for a flag. */
  const flagged = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
      [
        values.name,
        values.result,
        values.unit,
        `${values.low}-${values.high}`,
        values.flag ?? "-",
        doubt ? [doubt, ...unsure].join(" ") : "ticked",
      ].join(" | "),
    );
  const test = (y: number, name: string, value: string, range: string, flag?: string) => [
    line(545, y, 9.7, value),
    line(30, y + 0.8, 8.2, name),
    line(30, y + 11, 7.1, `Standard range: ${range}`),
    ...(flag ? [line(521, y + 14.5, 7.1, flag)] : []),
  ];
  const text = () => ({
    barcodes: [],
    lines: [
      ...on(
        0,
        line(28, 136, 7.9, "Collected: Oct 16, 2024 9:07 AM"),
        line(28, 188.6, 9.4, "CBC AND DIFFERENTIAL"),
        ...test(209.2, "WBC", "3.1 K/uL", "4.0 - 11.0 K/uL", "Below low normal"),
        ...test(243.7, "RBC", "4.22 M/uL", "3.90 - 5.20 M/uL"),
        ...test(274.5, "Hemoglobin", "12.4 g/dL", "11.7 - 15.5 g/dL"),
        ...test(306, "Hematocrit", "37.2 %", "35.0 - 47.0 %"),
      ),
      ...on(
        1,
        line(28, 60, 9.4, "COMPREHENSIVE METABOLIC PANEL"),
        ...test(80, "Glucose, Fasting", "84 mg/dL", "70 - 99 mg/dL"),
        ...test(112, "Potassium", "3.4 mmol/L", "3.5 - 5.0 mmol/L", "Below low normal"),
        ...test(144, "Sodium", "140 mmol/L", "135 - 145 mmol/L"),
      ),
    ],
  });
  const read = () => flagged(text());

  it("words for a flag beside the range are the flag; a panel's heading is no test; the rows tick", () => {
    expect(read().slice(0, 4)).toEqual([
      "WBC | 3.1 | K/uL | 4.0-11.0 | low | ticked",
      "RBC | 4.22 | M/uL | 3.90-5.20 | - | ticked",
      "Hemoglobin | 12.4 | g/dL | 11.7-15.5 | - | ticked",
      "Hematocrit | 37.2 | % | 35.0-47.0 | - | ticked",
    ]);
  });

  it("its next sheet has the first one's day: when it was printed is no day of the report's", () => {
    expect(read().slice(4)).toEqual([
      "Glucose, Fasting | 84 | mg/dL | 70-99 | - | ticked",
      "Potassium | 3.4 | mmol/L | 3.5-5.0 | low | ticked",
      "Sodium | 140 | mmol/L | 135-145 | - | ticked",
    ]);
    expect(readLabReport(text()).map(({ reading: { values } }) => values.day)).toEqual(
      Array.from({ length: 7 }, () => "2024-10-16"),
    );
    // A sheet alone has no day: the print's time is none.
    expect(
      readLabReport({
        barcodes: [],
        lines: on(1, ...test(80, "Sodium", "140 mmol/L", "135 - 145 mmol/L")),
      }).map(({ reading: { values } }) => values.day),
    ).toEqual([undefined]);
  });

  it("two reports' numbers on two sheets are two reports: the second has no day of the first's", () => {
    const days = readLabReport({
      barcodes: [],
      lines: [
        ...on(
          0,
          line(28, 120, 7.9, "Report ID: LB123456"),
          line(28, 136, 7.9, "Collected: Oct 16, 2024 9:07 AM"),
          ...test(209.2, "RBC", "4.22 M/uL", "3.90 - 5.20 M/uL"),
        ),
        ...on(
          1,
          line(28, 60, 7.9, "Report ID: LB654321"),
          ...test(80, "Sodium", "140 mmol/L", "135 - 145 mmol/L"),
        ),
      ],
    }).map(({ reading: { values } }) => [values.name, values.day]);
    expect(days).toEqual([
      ["RBC", "2024-10-16"],
      ["Sodium", undefined],
    ]);
  });
});
