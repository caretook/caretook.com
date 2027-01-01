import type { ScanRow } from "./target";

import { describe, expect, it, vi } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { foldHead } from "./pageColumns";
import { h, p, paper, PAPER_DRUGS, t, title } from "./papers.fixture";
import { isPlainOrder, markTold } from "./plainOrder";
import { level } from "./scanText";

vi.mock("./pageColumns", { spy: true });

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
    .map(({ reading, told }) => [reading.values.name, !!told]);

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
        p("Lisinopril 10 mg tablet - 1 tablet daily", "Metoprolol 25 mg tablet - 1 tablet at bedtime"),
      );
      expect(rows).toHaveLength(2);
      expect(rows.some(([, given]) => given)).toBe(false);
    },
  );

  it.each([
    "held for SBP under 100",
    "Missed",
    "Not taken",
    "no se le dio",
    "se omitió",
    "Given 12/19/2026 0900",
  ])("marks a dose whose own line tells what became of it: %s", (told) => {
    const rows = read(
      title("Medications"),
      p(`Lisinopril 20 mg tablet - ${told}`, "Metoprolol 25 mg tablet daily"),
    );
    expect(rows).toContainEqual(["Lisinopril", true]);
    expect(rows).toContainEqual(["Metoprolol", false]);
  });

  it.each(["Medications given in the ED", "Medications administered in clinic", "Inpatient Medications"])(
    "marks what a heading says was given in a place of care: %s",
    (heading) => {
      const rows = read(
        title("Summary"),
        h(heading),
        p("Lisinopril 20 mg tablet at 0900", "Metoprolol 25 mg tablet at 0905"),
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every(([, given]) => given)).toBe(true);
    },
  );

  it.each(["Refused:", "Old doses", "Not taking", "Previous medications", "Omitidos:"])(
    "marks what stands under a line that says it is not taken now: %s",
    (over) => {
      const rows = read(title("Medications"), p(over, "Lisinopril 10 mg tablet - 1 tablet daily"));
      expect(rows.filter(([name]) => name === "Lisinopril").every(([, told]) => told)).toBe(true);
    },
  );
});

describe("a plain current order", () => {
  it.each([
    "Lisinopril 10 mg Once every morning, with or without food.",
    "Lisinopril 10 mg Take 1/2 tablet by mouth 2 (two) times a day at 9:00 AM",
    "Lisinopril 10 mg 1 tablet daily, last filled 12/01/2026, prescribed by Ana Sampleton, MD",
    "Lisinopril 10 mg 1 tableta al día para la presión arterial",
  ])("is one: %s", (line) => expect(isPlainOrder(line, "Lisinopril")).toBe(true));

  it.each([
    "Lisinopril 10 mg PO 12/19 9:00 AM",
    "Lisinopril 10 mg PO May 3 at 9 AM",
    "Lisinopril 10 mg PO 12/19/2026 9:00 AM",
    "Lisinopril 10 mg daily, now 40 mg daily",
    "Lisinopril 10 mg antes, ahora 40 mg",
    "Lisinopril 10 mg daily (old dose)",
    "Lisinopril 10 mg daily ✗",
    "Lisinopril 10 mg daily (?)",
    "Lisinopril 10 mg oral once",
    "Lisinopril 10 mg daily - finished",
  ])("is none: %s", (line) => expect(isPlainOrder(line, "Lisinopril")).toBe(false));
});

it("folds each row and line of a long paper once", () => {
  const lines = Array.from({ length: 80 * 10 }, (_, i) => ({
    text: i % 2 ? `Take ${i} drops daily` : `Fictazine ${i} mg tablet`,
    page: Math.floor(i / 10),
  }));
  const rows = lines.flatMap(({ text }, i): ScanRow<string>[] =>
    i % 2
      ? []
      : [
          {
            reading: { values: { name: "Fictazine" }, unsure: [] },
            source: `${text}\n${lines[i + 1]!.text}`,
          },
        ],
  );
  const fold = vi.mocked(foldHead);
  fold.mockClear();
  expect(markTold(rows, { lines, barcodes: [] }, () => false)).toHaveLength(rows.length);
  const times = new Map<string, number>();
  for (const [text] of fold.mock.calls) times.set(text, (times.get(text) ?? 0) + 1);
  expect(Math.max(...rows.map(({ source }) => times.get(source) ?? 0))).toBe(1);
  // As one of the paper's lines, and as one of its row's.
  expect(Math.max(...lines.map(({ text }) => times.get(text) ?? 0))).toBe(2);
});
