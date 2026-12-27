import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { h, p, paper, PAPER_DRUGS, t, title } from "./papers.fixture";
import { level } from "./scanText";

// A hospital's record read as a medication list. All made up.

const names = drugNames(PAPER_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, names),
  nearestNames: (text) => nearestDrugs(text, names),
  nearName: (text) => nearDrug(text, names),
  genericOf: (name) => genericOfDrug(name, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const read = (...items: Parameters<typeof paper>[0][number]) =>
  target
    .readRows({ lines: level(paper([items])), barcodes: [] })
    .map(({ reading, given }) => [reading.values.name, !!given]);

describe("a paper read as a list", () => {
  it("marks what the hospital gave, and not what to take at home", () => {
    const rows = read(
      title("Discharge Instructions"),
      h("Medications to take at home"),
      p("Lisinopril 10 mg tablet - 1 tablet daily", "Metoprolol 25 mg tablet - 1 tablet twice a day"),
      h("Medications given during your stay"),
      t(["Medication", "Last given"], ["Ondansetron 4 mg IV", "12/19/2026 9:15 PM"]),
    );
    expect(rows).toContainEqual(["Lisinopril", false]);
    expect(rows).toContainEqual(["Metoprolol", false]);
    expect(rows).toContainEqual(["Ondansetron", true]);
  });

  it("marks a dose refused or held, whatever stands over it", () => {
    const rows = read(
      title("Medications"),
      p("Lisinopril 10 mg tablet - refused", "Metoprolol 25 mg tablet - 1 tablet twice a day"),
    );
    expect(rows).toContainEqual(["Lisinopril", true]);
    expect(rows).toContainEqual(["Metoprolol", false]);
  });

  it("marks nothing on a plain list", () => {
    expect(
      read(title("My medications"), p("Lisinopril 10 mg daily", "Metoprolol 25 mg twice a day")).some(
        ([, given]) => given,
      ),
    ).toBe(false);
  });

  it("marks a dose omitted where nothing else on the page says given", () => {
    const rows = read(
      title("Medications"),
      p("Lisinopril 10 mg tablet - omitted", "Metoprolol 25 mg tablet daily"),
    );
    expect(rows).toContainEqual(["Lisinopril", true]);
  });

  it.each(["Medication Administration Record", "Meds given at bedtime"])(
    "marks nothing on a home aide's sheet of what is taken every day: %s",
    (heading) => {
      const rows = read(
        title(heading),
        p("Lisinopril 10 mg tablet - 1 tablet daily", "Metoprolol 25 mg tablet - held if pulse under 60"),
      );
      expect(rows).toHaveLength(2);
      expect(rows.some(([, given]) => given)).toBe(false);
    },
  );
});
