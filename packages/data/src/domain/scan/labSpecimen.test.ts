import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { at } from "./pages.fixture";
import { level } from "./scanText";
import { askedSpecimen } from "./specimenAsked";

const linesOf = (pages: readonly string[][]) =>
  level(
    pages.flatMap((lines, page) =>
      lines.flatMap((line, i) =>
        line.split(" | ").map((text, k) => ({ ...at([40, 300, 420, 540][k]!, i + 1, text), page })),
      ),
    ),
  );
/** What each row of a page is in doubt by, but for whose it is; "line" where no answer to those would tick it. */
const doubtsOf = (page: string[]) =>
  readLabReport({ lines: linesOf([page]), barcodes: [] }).map(({ reading, byField }) =>
    [...reading.unsure, ...(byField ? [] : ["line"])].join(),
  );
/** Each row's name: a star after a sure urine test's, "?U" or "?B" after one asked about, by its likelier answer. */
const rowsOf = (...pages: string[][]) =>
  readLabReport({
    lines: linesOf(pages),
    barcodes: [],
  }).map(({ reading: { values } }) => ({ ...values, asked: askedSpecimen(values.specimenAsked) }));
const read = (...pages: string[][]) =>
  rowsOf(...pages).map(
    ({ name, specimen, asked }) =>
      `${name}${specimen === "urine" ? "*" : asked ? `?${asked.likely === "urine" ? "U" : "B"}` : ""}`,
  );
const groups = (...pages: string[][]) =>
  new Set(rowsOf(...pages).flatMap(({ asked }) => (asked ? [asked.group] : []))).size;

const HEAD = "Test | Result | Units | Range";
const URINALYSIS = ["Urinalysis, Complete", HEAD, "Specific Gravity | 1.015", "Glucose | 12 | mg/dL"];
/** Tests both have, whose rows tell nothing by themselves. */
const EITHERS = ["Creatinine | 88 | mg/dL", "Sodium | 100 | mmol/L"];

describe("whose a page's results are", () => {
  it("asks once a group on a page with both, the likelier answer by its heading", () => {
    const page = [...URINALYSIS, "Metabolic Panel", HEAD, "BUN | 14 | mg/dL | 7 - 20", ...EITHERS];
    expect(read(page)).toEqual(["Specific Gravity", "Glucose?U", "BUN", "Creatinine?B", "Sodium?B"]);
    expect(groups(page)).toBe(2);
    expect(rowsOf(page).flatMap(({ asked }) => asked?.head ?? [])).toEqual([
      ...["Urinalysis, Complete", "Metabolic Panel", "Metabolic Panel"],
    ]);
  });

  it("asks nothing of a page of blood's, and a urinalysis once a group for what its rows don't tell", () => {
    expect(read(["Metabolic Panel", HEAD, "Glucose | 92 | mg/dL | 70 - 99", ...EITHERS])).toEqual([
      ...["Glucose", "Creatinine", "Sodium"],
    ]);
    const urine = [
      ...["Urinalysis, Complete", "Collected: 11/18/2026 8:00 AM", "Specimen: Urine, Clean Catch", HEAD],
      ...["Color | Yellow", "Specific Gravity | 1.015", "Protein | 12 | mg/dL", "Glucose | Negative"],
      ...["Microscopic Examination", "WBC | 2 | /hpf | 0 - 5"],
    ];
    expect(read(urine)).toEqual(["Color", "Specific Gravity", "Protein?U", "Glucose*", "WBC*"]);
  });

  it("takes no heading for proof that a page is all urine's, nor another row's printed word", () => {
    for (const over of ["Urine, Random", "No urine received", "Urine Culture | Pending"])
      for (const got of [read([over, HEAD, ...EITHERS]), read([HEAD, ...EITHERS, over])])
        expect(got.filter((name) => /^(?:Creatinine|Sodium)/.test(name))).toEqual([
          expect.stringMatching(/^Creatinine\?/),
          expect.stringMatching(/^Sodium\?/),
        ]);
    expect(read([HEAD, "Protein, Urine | 12 | mg/dL", EITHERS[0]!]).at(-1)).toMatch(/\?/);
  });

  it("shows the heading a date stands under, not the date", () => {
    const [row] = rowsOf([
      "Kidney Tests",
      "Collected: 11/18/2026",
      HEAD,
      EITHERS[0]!,
      "Urine Culture | Pending",
    ]);
    expect(row?.asked?.head).toBe("Kidney Tests");
  });

  // What the last review of the earlier rule found: each settled a row by its heading.
  it.each([
    ["CREATININE", "a test's own name"],
    ["*** Current Lab Test Results ***", "a starred one of column words"],
    ["Lab Results", "column words alone"],
    ["Basic Metabolic Panel | Final", "one read as a result"],
    ["CREATININE | Final", "a test's own name with a status"],
    ["CREATININE | Final 12/13/2026", "a status with a date"],
    ["CREATININE | 12/13/2026", "a date beside it"],
    ["*** 12/13/2026 ***", "a starred date"],
    ["CREATININE | Approved", "a status nobody listed"],
    ["12/13/2026 Final", "a date with a status"],
    ["---------", "a divider"],
    ["Note: serum below", "a remark"],
    ["*** Basic Renal Function Panel ***", "a starred heading of four words"],
    ["*** Zorb Quarterly Renal Function Panel ***", "a longer starred one"],
    ["Metabolic Panel", "a plain one"],
    ["zorbium", "one nobody knows"],
    ["No urine received", "one that only speaks of urine"],
    ["Order: Kidney Tests", "one after a label"],
  ])("asks under %s after a urinalysis (%s)", (heading) => {
    for (const over of [[heading, HEAD], [HEAD, heading], [`${heading} | Result | Units | Range`]]) {
      const rows = rowsOf([...URINALYSIS, ...over, EITHERS[0]!]);
      const last = rows.pop();
      expect([last?.name, last?.specimen, !!last?.asked]).toEqual(["Creatinine", undefined, true]);
      // Its own group, never the urinalysis's.
      expect(rows.slice(0, 2).map(({ asked }) => asked?.group)).not.toContain(last?.asked?.group);
    }
  });

  it.each([
    "CREATININE | Final",
    "CREATININE | Final 12/13/2026",
    "CREATININE | Approved",
    "CREATININE | 12/13/2026",
    "Final | 12/13/2026",
    "12/13/2026 Final",
    "Final",
    "Glucose, Fasting | 12/13/2026",
    "(CREATININE) | 12/13/2026",
  ])("takes %s over a row for no result and no part of a name", (heading) => {
    for (const over of [
      [heading, HEAD],
      [HEAD, heading],
    ]) {
      const page = [...URINALYSIS, ...over, "Creatinine | 1.1 | mg/dL"];
      // Only the page's day holds a row from its tick, as under any heading.
      expect(doubtsOf(page)).toEqual(["day", "day", "day"]);
      const rows = rowsOf(page);
      expect(rows.map(({ name, result }) => [name, result])).toEqual([
        ["Specific Gravity", "1.015"],
        ["Glucose", "12"],
        ["Creatinine", "1.1"],
      ]);
      const [, glucose, creatinine] = rows.map(({ asked }) => asked?.group);
      expect([glucose, creatinine]).not.toContain(undefined);
      expect(creatinine).not.toBe(glucose);
    }
  });

  it("keeps a status that no real result follows as a row, and a name's end over a date", () => {
    expect(read([HEAD, "Urine Culture | Final", EITHERS[0]!])[0]).toBe("Urine Culture");
    for (const end of ["A1c", "A2"]) {
      const page = [HEAD, "Hemoglobin | 5.7 | %", `${end} | 12/13/2026`, EITHERS[1]!];
      expect(rowsOf(page).map(({ name }) => name)).toEqual([`Hemoglobin ${end}`, "Sodium"]);
    }
  });

  it("parts two tables at a urinalysis's word with a status, never at one with a result", () => {
    const page = (row: string) => [...URINALYSIS, row, EITHERS[1]!];
    expect(groups(page("Yeast Culture | Final"))).toBe(2);
    expect(groups(page("Yeast | Present"))).toBe(1);
  });

  it.each(["CREATININE", "*** Random Urine Chemistry Panel ***"])(
    "asks under %s after a blood panel, on a page that says urine",
    (heading) => {
      const got = read([
        ...["Lipid Panel", HEAD, "Triglycerides | 120 | mg/dL | 0 - 150", heading, HEAD, EITHERS[0]!],
        "Urine Culture | Pending",
      ]);
      expect(got.find((name) => name.startsWith("Creatinine"))).toMatch(/\?[UB]$/);
    },
  );

  it("goes by what a row itself prints, whatever stands over it", () => {
    for (const over of ["Metabolic Panel", "Urinalysis"])
      expect(
        read([
          ...[
            "Urine Culture | Pending",
            over,
            HEAD,
            "WBC | 5 | /hpf | 0 - 5",
            "WBC | 7.1 | x10E3/uL | 3.4 - 10.8",
          ],
          "Glucose | 92 | mg/dL | 70 - 99",
        ]).filter((name) => !name.startsWith("Urine")),
      ).toEqual(["WBC*", "WBC", "Glucose"]);
  });

  it("asks on a page titled urinalysis that holds a row of blood's", () => {
    expect(read(["Urinalysis", HEAD, "Glucose | 12 | mg/dL", "TSH | 2.1 | uIU/mL", EITHERS[0]!])).toEqual([
      ...["Glucose?U", "TSH", "Creatinine?B"],
    ]);
    // A row with signs of both is no proof of either.
    const both = "Glucose | Negative | mg/dL | 70 - 99";
    expect(read(["Metabolic Panel", HEAD, both, "Urine Culture | Pending"])[0]).toBe("Glucose?B");
  });

  it("takes no name blood's panels print for proof of urine, and no unit list for whole", () => {
    expect(
      read([
        "Blood Gas",
        HEAD,
        "pH | 7.40",
        "Glucose | 85 | mg/dL",
        "Sodium | 138 | mmol/L",
        "Potassium | 4.0 | mmol/L",
      ]),
    ).toEqual(["pH", "Glucose", "Sodium", "Potassium"]);
    const page = ["Urine Electrolytes", HEAD, "Sodium | 52 | mEq/L", "Potassium | 26 | mEq/L"];
    expect(read([...page, "Metabolic Panel", HEAD, "Glucose | 92 | mg/dL | 70 - 99"])).toEqual([
      ...["Sodium?U", "Potassium?U", "Glucose"],
    ]);
  });

  it("knows a test by its other names, in urine and in blood", () => {
    const page = [
      ...[
        "Urinalysis",
        HEAD,
        "Specific Gravity | 1.015",
        "Erythrocytes | 2 | /hpf",
        "White Blood Cell Count | 3 | /hpf",
      ],
      ...[
        "CBC",
        HEAD,
        "Erythrocytes | 4.5 | x10E6/uL",
        "White Blood Cell Count | 7 | x10E3/uL",
        "Na | 139 | mmol/L",
      ],
    ];
    expect(read(page)).toEqual([
      ...["Specific Gravity", "Erythrocytes*", "White Blood Cell Count*"],
      ...["Erythrocytes", "White Blood Cell Count", "Na?B"],
    ]);
  });

  it("keeps a table one group past an earlier result's date under its row", () => {
    const page = [
      ...[
        "Urine Chemistry",
        HEAD,
        "Creatinine | 88 | mg/dL",
        "10/14/2026",
        "Sodium | 100 | mmol/L",
        "Oct 14, 2026",
      ],
      "Potassium | 40 | mmol/L",
    ];
    expect(groups(page)).toBe(1);
    expect(new Set(rowsOf(page).flatMap(({ asked }) => asked?.head ?? []))).toEqual(
      new Set(["Urine Chemistry"]),
    );
  });

  it("knows an earlier result's date in Spanish under its value", () => {
    const row = (y: number, ...cells: [number, string][]) => cells.map(([x, text]) => at(x, y, text));
    const rows = readLabReport({
      lines: level([
        ...row(1, [40, "Urine Chemistry"]),
        ...row(2, [40, "Test"], [300, "Result"], [420, "Units"], [540, "Previous Result"]),
        ...row(3, [40, "Creatinine"], [300, "88"], [420, "mg/dL"], [540, "80"]),
        ...row(4, [540, "14 de octubre de 2026"]),
        ...row(5, [40, "Sodium"], [300, "100"], [420, "mmol/L"], [540, "90"]),
      ]),
      barcodes: [],
    }).map(({ reading: { values } }) => values);
    expect(rows).toContainEqual(
      expect.objectContaining({ name: "Creatinine", result: "80", day: "2026-10-14" }),
    );
    // Both current rows and the earlier result are asked about, in one group.
    const asked = (name: string, result: string) =>
      askedSpecimen(rows.find((one) => one.name === name && one.result === result)?.specimenAsked)?.group;
    const group = asked("Creatinine", "88");
    expect(group).toBeDefined();
    expect([asked("Sodium", "100"), asked("Creatinine", "80")]).toEqual([group, group]);
  });

  it("leaves a name that says blood as it is, beside a urinalysis's rows", () => {
    expect(
      read([HEAD, "Specific Gravity | 1.015", "Azúcar en la Sangre | 94 | mg/dL", "FBS | 94 | mg/dL"]),
    ).toEqual([...["Specific Gravity", "Azúcar en la Sangre", "FBS"]]);
  });

  it("asks nothing of a dipstick's words, nor of a row named blood, which no blood test is", () => {
    expect(
      read([
        "Urinalysis",
        HEAD,
        "Specific Gravity | 1.015",
        "Blood | Negative",
        "Glucose | Negative",
        "Ketones | Negative",
      ]),
    ).toEqual([...["Specific Gravity", "Blood", "Glucose*", "Ketones"]]);
  });

  it("asks of a name with a word more than the test's", () => {
    const page = [
      ...["Urinalysis", HEAD, "Glucose Level | 12 | mg/dL"],
      ...["CMP", HEAD, "Glucose Level | 92 | mg/dL | 70 - 99"],
    ];
    expect(read(page)).toEqual([expect.stringMatching(/^Glucose Level\?/), "Glucose Level"]);
  });

  it("parts two tables with no line between them, by a test again or a row of the other kind", () => {
    const urine = ["Urinalysis", HEAD, "Specific Gravity | 1.015", "Glucose | 12 | mg/dL"];
    expect(groups([...urine, "Glucose | 92 | mg/dL", "Sodium | 139 | mmol/L"])).toBe(2);
    expect(groups([...urine, "ALT | 22 | U/L", "Sodium | 139 | mmol/L"])).toBe(2);
  });

  it("keeps a urinalysis one group past its companions in words, and a result with no digit before its point", () => {
    for (const row of [
      "Mucus Threads | Present",
      "Bacteria | Negative",
      "Yeast | Present",
      "Creatinine | .9 | mg/dL",
    ]) {
      const page = [
        "Urinalysis",
        HEAD,
        "Specific Gravity | 1.015",
        "Glucose | 12 | mg/dL",
        row,
        "Protein | 8 | mg/dL",
      ];
      expect(groups(page)).toBe(1);
      expect(read(page).at(-1)).toBe("Protein?U");
    }
  });

  it("begins a group at the same test by another name", () => {
    const page = ["Urinalysis", HEAD, "Glucose | 12 | mg/dL", "Glucose Level | 92 | mg/dL", ...EITHERS];
    const [urine, ...blood] = rowsOf(page).map(({ asked }) => asked?.group);
    expect(new Set(blood).size).toBe(1);
    expect(blood).not.toContain(urine);
  });

  it("begins a group at the first row that is surely blood's, under rows that tell nothing", () => {
    const page = [
      "Urine Chemistry",
      HEAD,
      "Protein | 8 | mg/dL",
      "Glucose | 92 | mg/dL | 70 - 99",
      ...EITHERS,
    ];
    const [protein, , ...rest] = rowsOf(page).map(({ asked }) => asked?.group);
    expect(protein).toBeDefined();
    expect(new Set(rest).size).toBe(1);
    expect(rest).not.toContain(protein);
    // Once blood's, its own rows that tell part it no more.
    expect(groups([...page, "Calcium | 9.4 | mg/dL", "Potassium | 4 | mmol/L"])).toBe(2);
  });

  it("weighs each page by itself", () => {
    expect(read(URINALYSIS, ["Metabolic Panel", HEAD, ...EITHERS])).toEqual([
      ...["Specific Gravity", "Glucose?U", "Creatinine", "Sodium"],
    ]);
  });
});
