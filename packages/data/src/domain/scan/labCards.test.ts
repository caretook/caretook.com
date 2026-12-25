import { describe, expect, it } from "vitest";
import { at } from "./labPages.fixture";
import { readLabReport } from "./labRules";
import { pastedText } from "./pastedText";

// A portal's page: one test's history under its title, and cards of a test each. Every page here is made up.

const X = [0, 200, 320, 440, 560];
/** As a PDF gives them: cells parted by " | ", each at its column's place. */
const placed = (...lines: string[]) => ({
  barcodes: [],
  lines: lines.flatMap((line, y) => line.split(" | ").map((cell, x) => at(X[x]!, y, cell.trim()))),
});
const pasted = (...lines: string[]) => pastedText(lines.join("\n").replaceAll(" | ", "\t"));
/** Each row in a line: its name, its value, and what is in doubt ("ticked" for nothing). */
const rows = (text: Parameters<typeof readLabReport>[0]) =>
  readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
    [values.name, values.result, doubt ? [doubt, ...unsure].join(" ") : "ticked"].join(" | "),
  );
const sources = (text: Parameters<typeof readLabReport>[0]) => readLabReport(text).map((row) => row.source);

describe("one test's history under two lines that could each be its name", () => {
  const lines = ["Expected: 15 - 150 ng/mL", "Jan 9, 2026 — 12 ng/mL  Low"];
  const history = (...over: string[]) => pasted(...over, ...lines);

  it("a test the app knows over a person's name: the test is the upper, sure, the name under it read into nothing", () => {
    const table = placed(
      "Ferritin",
      "Marlo Quist",
      "Normal range: 15-150 ng/mL",
      "Date | Result | Flag",
      "01/09/2026 | 12 ng/mL | L",
      "04/02/2026 | 40 ng/mL",
    );
    expect(rows(table)).toEqual(["Ferritin | 12 | past", "Ferritin | 40 | past"]);
    expect(sources(table)[0]).toBe("Ferritin\n01/09/2026 12 ng/mL L");
    expect(rows(history("Ferritin", "Marlo Quist"))).toEqual(["Ferritin | 12 | past"]);
    expect(
      rows(
        pasted(
          "TSH",
          "Quist, Marlo T",
          "Ref Interval 0.40 - 4.50 mIU/L",
          "Collected | Value",
          "01/09/2026 | 5.2 H",
          "04/02/2026 | 3.9",
        ),
      ),
    ).toEqual(["TSH | 5.2 | past", "TSH | 3.9 | past"]);
  });

  it("a line under the test that holds a word of a test's name may be the name's end: shown, the name for a look", () => {
    const ended = pasted("Hepatitis B Surface", "Antibody", "Expected: <10 mIU/mL", "Jan 9, 2026 — 4 mIU/mL");
    expect(rows(ended)).toEqual(["Hepatitis B Surface | 4 | past name"]);
    expect(sources(ended)).toEqual(["Hepatitis B Surface\nAntibody\nJan 9, 2026 — 4 mIU/mL"]);
    // A person whose name is a test's word stands so too.
    expect(rows(history("Ferritin", "Marlo Iron"))).toEqual(["Ferritin | 12 | past name"]);
    expect(sources(history("Ferritin", "Marlo Iron"))).toEqual([
      "Ferritin\nMarlo Iron\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
  });

  it("a title over the test: the test is the lower, as before, and sure of its name where the app knows it", () => {
    for (const title of ["My results", "Marlo Quist", "Iron Studies"])
      expect(rows(history(title, "Ferritin")), title).toEqual(["Ferritin | 12 | past"]);
  });

  it("two lines the app knows as tests: the lower, for a look, the upper shown", () => {
    for (const title of ["Iron", "Marlo Iron"]) {
      expect(rows(history(title, "Ferritin")), title).toEqual(["Ferritin | 12 | past name"]);
      expect(sources(history(title, "Ferritin"))[0], title).toBe(
        `${title}\nFerritin\nJan 9, 2026 — 12 ng/mL  Low`,
      );
    }
  });

  it("a name no list knows under a line that could be the name too is for a look, that line shown", () => {
    expect(rows(history("Northside Clinic", "Zonulin"))).toEqual(["Zonulin | 12 | past name"]);
    expect(sources(history("Northside Clinic", "Zonulin"))).toEqual([
      "Northside Clinic\nZonulin\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
    // Neither known: the lower still, and it says so.
    expect(rows(history("Zonulin", "Marlo Quist"))).toEqual(["Marlo Quist | 12 | past name"]);
    expect(sources(history("Zonulin", "Marlo Quist"))).toEqual([
      "Zonulin\nMarlo Quist\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
  });

  it("a rare test alone in its place stays sure of its name, the second of two histories too", () => {
    expect(
      rows(pasted("Ferritin", ...lines, "Zonulin", "Expected: 20 - 50 ng/mL", "Jan 9, 2026 — 30 ng/mL")),
    ).toEqual(["Ferritin | 12 | past", "Zonulin | 30 | past"]);
  });
});

describe("each result with its own day on the line under it", () => {
  const days = (text: Parameters<typeof readLabReport>[0]) =>
    readLabReport(text).map(({ doubt, reading: { values, unsure } }) =>
      [values.name, values.day, doubt ? unsure.join() : "ticked"].join(" | "),
    );

  it("a card's day under its range is that card's, never the next one's, and stays for a look", () => {
    expect(
      days(
        pasted(
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Collected on Jan 9, 2026",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
          "Collected on Feb 3, 2026",
          "TSH",
          "2.1 mIU/L",
          "Range: 0.4-4.5",
          "Collected on Mar 12, 2026",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day", "TSH | 2026-03-12 | day"]);
  });

  it("a table's row with its day on the line under it, and a line read by its shape", () => {
    expect(
      days(
        placed(
          "Test | Result | Flag | Units | Range",
          "Ferritin | 12 | Low | ng/mL | 15-150",
          "Collected: 01/09/2026 08:10",
          "Vitamin B12 | 410 |  | pg/mL | 200-900",
          "Collected: 02/03/2026 09:30",
          "TSH | 2.1 |  | mIU/L | 0.4-4.5",
          "Collected: 03/12/2026 07:45",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day", "TSH | 2026-03-12 | day"]);
    expect(
      days(
        pasted(
          "Sodium 131 mmol/L (135-145) L",
          "Drawn 01/09/2026",
          "Potassium 4.1 mmol/L (3.5-5.1)",
          "Drawn 02/03/2026",
          "Chloride 101 mmol/L (98-107)",
          "Drawn 03/12/2026",
        ),
      ),
    ).toEqual(["Sodium | 2026-01-09 | day", "Potassium | 2026-02-03 | day", "Chloride | 2026-03-12 | day"]);
  });

  it("days over their results are read as before: the day at or over a row", () => {
    expect(
      days(
        pasted(
          "Collected: Jan 9, 2026",
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Collected: Feb 3, 2026",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | day", "Vitamin B12 | 2026-02-03 | day"]);
    // One day for the page, over its cards: sure.
    expect(
      days(
        pasted(
          "Collected: Jan 9, 2026",
          "Ferritin",
          "12 ng/mL  Low",
          "Range: 15-150",
          "Vitamin B12",
          "410 pg/mL",
          "Range: 200-900",
        ),
      ),
    ).toEqual(["Ferritin | 2026-01-09 | ticked", "Vitamin B12 | 2026-01-09 | ticked"]);
  });
});
