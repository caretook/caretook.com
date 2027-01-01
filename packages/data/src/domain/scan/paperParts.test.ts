import type { ScanLine, ScanText } from "./scanText";

import { describe, expect, it } from "vitest";
import { LAB_HELDOUT } from "./labHeldout.fixture";
import { LAB_PAGES } from "./labPages.fixture";
import { CONTACT_PAGES, MEDICATION_PAGES } from "./pages.fixture";
import { paperPages, paperParts, weighPaper } from "./paperParts";
import { h, p, paper, PAPERS, t, title } from "./papers.fixture";
import { PAPERS_REACH } from "./papersReach.fixture";
import { level } from "./scanText";

const textOf = (lines: readonly ScanLine[]): ScanText => ({ lines: level(lines), barcodes: [] });
const said = (text: ScanText) => text.lines.map((line) => line.text.toLowerCase()).join("\n");

describe("a paper's parts", () => {
  it.each([...PAPERS, ...PAPERS_REACH].map((paper) => [paper.id, paper] as const))(
    "parts %s by its headings",
    (_, paper) => {
      const parts = paperParts(textOf(paper.lines))
        .filter((part) => part.heading)
        .map((part) => `${part.kind}${part.said ? `/${part.said}` : ""}: ${part.heading}`);
      expect(parts).toEqual(paper.parts);
    },
  );

  it.each(PAPERS.flatMap((paper) => (paper.leaflet ? [[paper.id, paper] as const] : [])))(
    "keeps %s's leaflet medicines out of every medicine part",
    (_, paper) => {
      const medicines = paperParts(textOf(paper.lines))
        .filter(({ kind }) => kind === "homeMedicines" || kind === "medicineChanges" || kind === "given")
        .map((part) => said(part.text))
        .join("\n");
      for (const name of paper.leaflet!) expect(medicines).not.toContain(name.toLowerCase());
    },
  );

  it("keeps a dose's last time at two pages' feet, and drops a foot printed alike with its hour", () => {
    const page = (name: string, ...times: string[]) => [
      title("Medication Administration Record"),
      t(["Medication", "Dose", "Given"], [name, "600 mg", times.join("\n")]),
    ];
    const kept = paperParts(
      textOf(
        paper([
          page("Clindamycin IV", "12/18/2026 1400", "12/18/2026 2205"),
          page("Ampicillin IV", "12/19/2026 0600", "12/20/2026 0610"),
        ]),
      ),
    );
    const words = kept.map((part) => said(part.text)).join("\n");
    expect(words).toContain("12/18/2026 2205");
    expect(words).toContain("12/20/2026 0610");

    // Nor is a print's line a dose's for the page number after it.
    const numbered = paperParts(
      textOf(
        [1, 2].flatMap((n) =>
          paper([page("Clindamycin IV", "12/18/2026 1400")], [], `Printed 12/20/2026 06:10 ${n} of 2`).map(
            (line) => ({ ...line, page: n - 1 }),
          ),
        ),
      ),
    );
    expect(numbered.map((part) => said(part.text)).join("\n")).not.toContain("06:10");

    const foot = paperParts(
      textOf(
        paper(
          [page("Clindamycin IV", "12/18/2026 1400"), page("Ampicillin IV", "12/19/2026 0600")],
          [],
          "Printed 12/20/2026 10:14",
        ),
      ),
    );
    expect(foot.map((part) => said(part.text)).join("\n")).not.toContain("10:14");
  });

  it("drops what each page repeats at its ends, so a table over a page's end is one part", () => {
    const [paper] = PAPERS;
    const parts = paperParts(textOf(paper!.lines));
    const all = parts.map((part) => said(part.text)).join("\n");
    expect(all).not.toContain("cedar hill");
    expect(all).not.toContain("page 2 of 3");
    const list = said(parts.find(({ kind }) => kind === "homeMedicines")!.text);
    expect(list).toContain("metoprolol");
    expect(list).toContain("acetaminophen");
  });

  it("takes a known heading's words after its colon as the part's first", () => {
    const parts = paperParts({
      lines: [{ text: "Discharge Instructions" }, { text: "Follow-up: See Dr. Sample in 1 week" }],
      barcodes: [],
    });
    expect(parts.at(-1)).toMatchObject({ kind: "followUp", heading: "Follow-up" });
    expect(said(parts.at(-1)!.text)).toBe("see dr. sample in 1 week");
  });

  it("takes what not to take, with what it did, for an allergy and not for a medicine to stop", () => {
    const kindOf = (line: string) =>
      paperParts(textOf(paper([[title("Discharge Instructions"), p(line, "You came in with pain.")]]))).map(
        ({ kind }) => kind,
      );
    expect(kindOf("Do not take: examplol (flushing and itching), samplin (seizure, 2009)")).toEqual([
      "visit",
      "allergies",
      "other",
    ]);
    expect(kindOf("Do not take: examplol, samplin (2009)")).toContain("medicineChanges");
    // A stop with what it did to them is still a stop.
    expect(kindOf("Stop taking: examplol 10 mg (swelling of the lips)")).toContain("medicineChanges");
  });

  it("ends a list of medicines at a list of things to do, which is never sure", () => {
    const parts = paperParts(
      textOf(
        paper([
          [
            h("Your medicines"),
            p("Examplol 10 mg once a day"),
            h("5. Things for you to do"),
            p("Flu shot in October"),
          ],
        ]),
      ),
    );
    expect(parts.map(({ kind, loose }) => [kind, loose])).toEqual([
      ["homeMedicines", undefined],
      ["followUp", true],
    ]);
  });

  it("numbers several files' pages on, as one paper", () => {
    const one: ScanText = {
      lines: [
        { text: "a", page: 0 },
        { text: "b", page: 1 },
      ],
      barcodes: [],
    };
    const two: ScanText = { lines: [{ text: "c" }], barcodes: [], seen: true };
    const joined = paperPages([one, two]);
    expect(joined.lines.map((line) => line.page)).toEqual([0, 1, 2]);
    expect(joined.seen).toBe(true);
  });
});

describe("how surely a text is a paper", () => {
  it.each([...PAPERS, ...PAPERS_REACH].map((paper) => [paper.id, paper] as const))(
    "weighs %s",
    (_, paper) => {
      const weight = weighPaper(textOf(paper.lines));
      if (paper.about === "none") expect(weight).toBe(0);
      else expect(weight).toBeGreaterThan(0);
    },
  );

  it("weighs nothing on a medication list, a page of contacts or a lab report", () => {
    const heavy = [...MEDICATION_PAGES, ...CONTACT_PAGES, ...LAB_PAGES, ...LAB_HELDOUT]
      .filter((page) => weighPaper(textOf(page.lines)) > 0)
      .map((page) => page.id);
    expect(heavy).toEqual([]);
  });

  it.each([
    [
      "a lab's report with a diagnosis and next steps",
      [
        title("Laboratory Report"),
        t(["Test", "Result", "Reference"], ["Potassium", "4.1 mmol/L", "3.5-5.1"]),
        h("Diagnosis"),
        p("Heart failure"),
        h("Next Steps"),
        p("Repeat the test in 2 weeks."),
      ],
    ],
    [
      "a care team's sheet with appointments",
      [
        title("Care Team"),
        t(["Name", "Role", "Phone"], ["Dana Fictional, MD", "Cardiology", "312-555-0101"]),
        h("Appointments"),
        p("Dana Fictional, MD 1/4/2027 9:00 AM"),
      ],
    ],
    [
      "a medication list with its diagnoses",
      [
        title("Medication List"),
        h("Medications"),
        t(["Medicine", "Dose", "How to take"], ["losartan", "50 mg", "1 tablet daily"]),
        h("Diagnoses"),
        p("High blood pressure"),
      ],
    ],
  ])("leaves %s to the reader that knows it", (_, items) => {
    expect(weighPaper(textOf(paper([items])))).toBe(0);
  });
});
