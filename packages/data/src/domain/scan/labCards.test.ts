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
  it("a test the app knows over a line it doesn't: the test is the upper, the line under it shown, for a look", () => {
    const table = placed(
      "Ferritin",
      "Marlo Quist",
      "Normal range: 15-150 ng/mL",
      "Date | Result | Flag",
      "01/09/2026 | 12 ng/mL | L",
      "04/02/2026 | 40 ng/mL",
    );
    expect(rows(table)).toEqual(["Ferritin | 12 | past name", "Ferritin | 40 | past name"]);
    expect(sources(table)[0]).toBe("Ferritin\nMarlo Quist\n01/09/2026 12 ng/mL L");
    expect(
      rows(
        pasted(
          "Ferritin",
          "Marlo Quist",
          "Expected: 15 - 150 ng/mL",
          "Jan 9, 2026 — 12 ng/mL  Low",
          "Apr 2, 2026 — 40 ng/mL",
        ),
      ),
    ).toEqual(["Ferritin | 12 | past name", "Ferritin | 40 | past name"]);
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
    ).toEqual(["TSH | 5.2 | past name", "TSH | 3.9 | past name"]);
    // The name's end stands so too: nothing is dropped unseen.
    expect(
      sources(pasted("Hepatitis B Surface", "Antibody", "Expected: <10 mIU/mL", "Jan 9, 2026 — 4 mIU/mL")),
    ).toEqual(["Hepatitis B Surface\nAntibody\nJan 9, 2026 — 4 mIU/mL"]);
  });

  it("a title over the test: the test is the lower, as before, and sure of its name where the app knows it", () => {
    for (const title of ["My results", "Marlo Quist", "Iron"])
      expect(
        rows(pasted(title, "Ferritin", "Expected: 15 - 150 ng/mL", "Jan 9, 2026 — 12 ng/mL  Low")),
        title,
      ).toEqual(["Ferritin | 12 | past"]);
  });

  it("a name no list knows under a line that could be the name too is for a look, that line shown", () => {
    const lines = ["Expected: 15 - 150 ng/mL", "Jan 9, 2026 — 12 ng/mL  Low"];
    expect(rows(pasted("Northside Clinic", "Zonulin", ...lines))).toEqual(["Zonulin | 12 | past name"]);
    expect(sources(pasted("Northside Clinic", "Zonulin", ...lines))).toEqual([
      "Northside Clinic\nZonulin\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
    // Neither known: the lower still, and it says so.
    expect(sources(pasted("Zonulin", "Marlo Quist", ...lines))).toEqual([
      "Zonulin\nMarlo Quist\nJan 9, 2026 — 12 ng/mL  Low",
    ]);
    expect(rows(pasted("Zonulin", "Marlo Quist", ...lines))).toEqual(["Marlo Quist | 12 | past name"]);
  });

  it("a rare test alone in its place stays sure of its name, the second of two histories too", () => {
    expect(
      rows(
        pasted(
          "Ferritin",
          "Expected: 15 - 150 ng/mL",
          "Jan 9, 2026 — 12 ng/mL  Low",
          "Zonulin",
          "Expected: 20 - 50 ng/mL",
          "Jan 9, 2026 — 30 ng/mL",
        ),
      ),
    ).toEqual(["Ferritin | 12 | past", "Zonulin | 30 | past"]);
  });
});
