import { describe, expect, it } from "vitest";
import { paperConditions } from "./paperConditions";
import { paperParts } from "./paperParts";
import { h, p, paper, t, title } from "./papers.fixture";

// The conditions a made-up paper lists. Nobody here is real.

const rows = (...lines: string[]) =>
  paperConditions(
    paperParts({
      lines: paper([
        [title("Discharge Instructions"), p("Discharged: 12/21/2026"), h("Diagnoses"), p(...lines)],
      ]),
      barcodes: [],
    }),
  );
const read = (...lines: string[]) => rows(...lines).map(({ reading }) => reading.values.name);

describe("a paper's conditions", () => {
  it("are in its own words, without the number or the code beside them", () => {
    expect(
      read(
        "1. Kidney infection (pyelonephritis)",
        "2. Essential hypertension I10",
        "• Type 2 diabetes, stable.",
      ),
    ).toEqual(["Kidney infection (pyelonephritis)", "Essential hypertension", "Type 2 diabetes, stable"]);
  });

  it("keep a name that only looks like a code, and what they come without", () => {
    const names = [
      "Vitamin B12 deficiency",
      "Low vitamin B12",
      "T12 compression fracture",
      "Elevated hemoglobin A1C",
      "Type 2 diabetes mellitus without complications",
    ];
    expect(read(...names)).toEqual(names);
    expect(
      read("I10 Essential hypertension", "Gout (M10.9)", "Eczema ICD-10: L30.9", "Heart failure (I50)"),
    ).toEqual(["Essential hypertension", "Gout", "Eczema", "Heart failure"]);
  });

  it("wait for a look where a code by its place alone was taken off, or may be the name's own end", () => {
    const seen = rows(
      "Essential hypertension I10",
      "Hypertension I10, stable",
      "Lesion at T10.5",
      "Gout (M10)",
      "Eczema L30.9",
      "Hepatitis A B15.9",
      "Low vitamin B12",
    ).map(({ reading, doubt }) => [reading.values.name, doubt ?? "sure"]);
    expect(seen).toEqual([
      ["Essential hypertension", "unsure"],
      ["Hypertension, stable", "unsure"],
      ["Lesion at T10.5", "unsure"],
      ["Gout", "sure"],
      ["Eczema", "sure"],
      ["Hepatitis A", "sure"],
      ["Low vitamin B12", "sure"],
    ]);
  });

  it("are two where two lines have a code each, however they are written", () => {
    const seen = (...lines: string[]) =>
      rows(...lines).map(({ reading, doubt }) => [reading.values.name, doubt ?? "sure"]);
    expect(seen("Eczema L30.9", "asthma J45.9", "gout M10.9")).toEqual([
      ["Eczema", "sure"],
      ["asthma", "sure"],
      ["gout", "sure"],
    ]);
    expect(read("Eczema, ruled out L30.9", "asthma J45.9")).toEqual(["asthma"]);
    // But one where the first can't end there.
    expect(read("No evidence of eczema (L30.9) or", "asthma (J45.9)")).toEqual([]);
    expect(read("Gout M10.9 with", "asthma J45.9")).toEqual(["Gout with asthma"]);
  });

  it("are one a line where each has a code, wherever a comma stands beside it", () => {
    const seen = (...lines: string[]) =>
      rows(...lines).map(({ reading, doubt }) => [reading.values.name, doubt ?? "sure"]);
    const LAYOUTS = [
      (name: string, code: string) => `${name}, ${code}`,
      (name: string, code: string) => `${name} ${code},`,
      (name: string, code: string) => `${name}, ${code},`,
      (name: string, code: string) => `${name} (${code}),`,
      (name: string, code: string) => `${name}, (${code})`,
      (name: string, code: string) => `${code}, ${name},`,
      (name: string, code: string) => `${code} ${name},`,
    ];
    for (const lay of LAYOUTS)
      for (const first of ["eczema", "Eczema"]) {
        const lines = [lay(first, "L30.9"), lay("asthma", "J45.9"), lay("gout", "M10.9")];
        // A line that opens with its code is told from the one before it by that alone.
        expect(seen(...lines), lines.join(" / ")).toEqual([
          [first, "sure"],
          ["asthma", "sure"],
          ["gout", "sure"],
        ]);
      }
    // After something denied, a comma may go on with the denial.
    expect(seen("no evidence of eczema (L30.9),", "asthma (J45.9),", "gout (M10.9)")).toEqual([
      ["asthma", "unsure"],
      ["gout", "unsure"],
    ]);
    // A joining word before the comma still goes on.
    expect(read("eczema with, L30.9", "asthma, J45.9")).toEqual(["eczema with, asthma"]);
    // But an "a" there ends a name.
    for (const [one, other] of [
      ["hepatitis a, B15.9", "asthma, J45.9"],
      ["Influenza A, J10.1", "asthma, J45.9"],
      ["hepatitis a (B15.9),", "asthma (J45.9)"],
      ["Hepatitis A (B15.9)", "asthma (J45.9)"],
    ] as const)
      expect(seen(one, other), one).toEqual([
        [expect.stringMatching(/ a$/i), "sure"],
        ["asthma", "sure"],
      ]);
    // A comma with no second code still goes on.
    expect(read("fracture of the hip, S72.0,", "left side")).toEqual(["fracture of the hip, left side"]);
  });

  it("have one comma where a code stood between two", () => {
    expect(read("Hepatitis, B18, chronic")).toEqual(["Hepatitis, chronic"]);
    expect(read("Hepatitis, B18.2, chronic")).toEqual(["Hepatitis, chronic"]);
  });

  it("are only those ticked in a list of boxes", () => {
    expect(
      read("☑ Essential hypertension", "☐ Diabetes mellitus", "[x] Gout [ ] Asthma", "[ ] Anemia"),
    ).toEqual(["Essential hypertension", "Gout"]);
    // With none ticked the boxes may be its bullets: each waits for a look.
    expect(rows("☐ Essential hypertension", "☐ Gout").map(({ doubt }) => doubt)).toEqual([
      "unsure",
      "unsure",
    ]);
  });

  it("are one a line in a list with no capitals", () => {
    expect(read("hypertension", "diabetes", "fracture of the", "left hip")).toEqual([
      "hypertension",
      "diabetes",
      "fracture of the left hip",
    ]);
  });

  it("wait for a look where a line in small letters may go on from the one over it, or not", () => {
    const seen = (...lines: string[]) =>
      rows(...lines).map(({ reading, doubt }) => [reading.values.name, doubt ?? "sure"]);
    expect(seen("chronic kidney disease", "stage 3", "gout.", "anemia")).toEqual([
      ["chronic kidney disease", "sure"],
      ["stage 3", "unsure"],
      ["gout", "unsure"],
      ["anemia", "sure"],
    ]);
    expect(seen("Hypertension", "diabetes", "Gout")).toEqual([
      ["Hypertension diabetes", "unsure"],
      ["Gout", "sure"],
    ]);
    // Its own mark, or a line that can't end there, says which it is.
    expect(seen("- hypertension", "- diabetes", "Fracture of the", "left hip")).toEqual([
      ["hypertension", "sure"],
      ["diabetes", "sure"],
      ["Fracture of the left hip", "sure"],
    ]);
  });

  it("wait for a look where something is denied after a label or a name, for either may be meant", () => {
    const seen = rows(
      "Chest: no pneumonia",
      "Chest X-ray (two views): no pneumonia",
      "Left wrist - no fracture",
      "Diabetes - no retinopathy",
      "Asthma - no exacerbations",
      "High cholesterol; no diabetes",
      "Gout",
    ).map(({ reading, doubt }) => [reading.values.name, doubt ?? "sure"]);
    expect(seen).toEqual([
      ["Chest X-ray (two views): no pneumonia", "unsure"],
      ["Left wrist - no fracture", "unsure"],
      ["Diabetes - no retinopathy", "unsure"],
      ["Asthma - no exacerbations", "unsure"],
      ["High cholesterol; no diabetes", "sure"],
      ["Gout", "sure"],
    ]);
  });

  it("are none that is ruled out, only possible, over, or somebody else's", () => {
    expect(
      read(
        "No evidence of pneumonia",
        "2. No diabetes",
        "Pneumonia ruled-out",
        "Without signs of infection",
        "Possible gout",
        "Pulmonary embolism, ruled out",
        "Suspected sepsis",
        "Family history of stroke",
        "Kidney stone, resolved",
        "Sin signos de fractura",
        "Probable migraña",
        "Riesgo de caídas",
        "High blood pressure",
      ),
    ).toEqual(["High blood pressure"]);
  });

  it("put a wrapped line together, and list each once", () => {
    expect(
      read("Acute deep vein thrombosis of the", "left femoral vein", "Hypothyroidism", "Hypothyroidism"),
    ).toEqual(["Acute deep vein thrombosis of the left femoral vein", "Hypothyroidism"]);
  });

  it("are no sentence about how it went", () => {
    expect(
      read(
        "You came in with a fever and pain in your side and were treated with fluids and antibiotics for three days",
      ),
    ).toEqual([]);
  });

  it("are without the person another column names beside them, wrapped first name and all", () => {
    const table = paperParts({
      lines: paper([
        [
          title("After Visit Summary"),
          h("Problems"),
          t(
            ["Gallstone (K80.20) (574.20)", "Ostrow, Delia"],
            ["Gout (M10.9)", "Vega Salinas,\nRosa"],
            ["Asthma", "Halden, ARNP\nMarit"],
          ),
          p("Shingles"),
        ],
      ]),
      barcodes: [],
    });
    expect(paperConditions(table).map(({ reading }) => reading.values.name)).toEqual([
      "Gallstone",
      "Gout",
      "Asthma",
      "Shingles",
    ]);
  });
});
