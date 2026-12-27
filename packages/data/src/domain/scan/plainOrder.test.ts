import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { h, p, paper, PAPER_DRUGS, t, title } from "./papers.fixture";
import { isPlainOrder } from "./plainOrder";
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

  it.each([
    "ask Ana which bottle",
    "Humana by mail",
    "kept in the kitchen",
    "lowers blood pressure",
    "para mi abuela",
  ])("keeps the update of a line on a plain list with words nobody knows: %s", (words) => {
    const rows = read(
      title("My medications"),
      p(`Lisinopril 20 mg tablet daily - ${words}`, "Metoprolol 25 mg tablet daily"),
    );
    expect(rows).toContainEqual(["Lisinopril", false]);
  });

  // The line as its own rule reads it: some make no row, or a stopped one, before this is asked.
  it.each([
    "given at noon",
    "taken 9 AM",
    "took this morning",
    "did not take",
    "last dose 9 PM",
    "old dose",
    "now 40 mg daily",
    "switched to 10 mg",
    "reduce to 10 mg",
    "from 10 mg",
    "replaced by losartan",
    "paused",
    "expired",
    "ended in March",
    "discontinue",
    "taper off",
    "refused",
    "12/19 9:00 AM",
    "IV push",
    "oral once",
    "finished",
    "hold until seen",
    "suspendido",
    "PO 0815 R. Sample RN",
  ])("is no plain order on a plain list where it tells of a dose given, ended or changed: %s", (words) => {
    expect(
      isPlainOrder(`Lisinopril 20 mg tablet daily - ${words}`, "Lisinopril", undefined, { list: true }),
    ).toBe(false);
  });

  it.each(["switched to 10 mg", "paused", "last dose 9 PM"])(
    "marks the row of such a line on a plain list: %s",
    (words) => {
      const rows = read(
        title("My medications"),
        p(`Lisinopril 20 mg tablet daily - ${words}`, "Metoprolol 25 mg tablet daily"),
      );
      expect(rows).toContainEqual(["Lisinopril", true]);
      expect(rows).toContainEqual(["Metoprolol", false]);
    },
  );

  it("reads a hospital's page as strictly as a paper, though it is read as a list", () => {
    const page = (name: string) =>
      read(title(name), p("Lisinopril 20 mg tablet daily - ask Ana", "Metoprolol 25 mg tablet daily"));
    expect(page("Hospital Discharge Summary")).toContainEqual(["Lisinopril", true]);
    expect(page("My medications")).toContainEqual(["Lisinopril", false]);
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
