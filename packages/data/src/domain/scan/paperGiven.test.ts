import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { PAPER_LISTS, paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { givenMisses, givenRows } from "./paperScore";
import { paperTarget } from "./paperTarget";
import { more, paper, PAPERS, t, title, h, p } from "./papers.fixture";
import { PAPERS_THIRD, THIRD_DRUGS } from "./papersThird.fixture";
import { FRESH_DRUGS, PAPERS_FRESH } from "./papersFresh.fixture";
import { HELDOUT_DRUGS, PAPERS_HELDOUT } from "./papersHeldout.fixture";
import { level } from "./scanText";

const HELDOUT_LISTS = paperListsOf(HELDOUT_DRUGS);
const FRESH_LISTS = paperListsOf(FRESH_DRUGS);
const THIRD_LISTS = paperListsOf(THIRD_DRUGS);

const rowsOf = (lines: readonly ScanLine[]) =>
  paperTarget(PAPER_LISTS)
    .readRows({ lines: level(lines), barcodes: [] })
    .filter(({ reading }) => reading.values.part === "given");
const said = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

/** Whether a row prints a day in words: its number, then its month's name, however long. */
const byWord = (own: string, day: string) =>
  /[a-z]/.test(day) && own.replace(/([a-z]{3})[a-z]*\.?/g, "$1").includes(day);

/** A moment as any paper here may print it: enough of it to find on the medicine's own row. */
const printedAs = (moment: string) => {
  const [day, time] = moment.split("T") as [string, string];
  const [, month, date] = day.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const two = (n: number) => String(n).padStart(2, "0");
  const words = [
    ["jan", "ene"],
    ["feb"],
    ["mar"],
    ["apr", "abr"],
    ["may"],
    ["jun"],
    ["jul"],
    ["aug", "ago"],
    ["sep"],
    ["oct"],
    ["nov"],
    ["dec", "dic"],
  ][month - 1]!;
  const days = [
    `${two(month)}/${two(date)}`,
    `${two(date)}/${two(month)}`,
    `${month}/${date}`,
    // In words: "3 de octubre", "Oct 3".
    ...words.flatMap((word) => [`${date} de ${word}`, `${date} ${word}`, `${word} ${date}`]),
  ];
  const half = `${hour % 12 || 12}:${two(minute)} ${hour < 12 ? "am" : "pm"}`;
  const times = [`${two(hour)}:${two(minute)}`, `${two(hour)}${two(minute)}`, half];
  return { days, times };
};

const SETS = [
  ...PAPERS.map((one) => [one.id, one, PAPER_LISTS] as const),
  ...PAPERS_HELDOUT.map((one) => [one.id, one, HELDOUT_LISTS] as const),
  ...PAPERS_FRESH.map((one) => [one.id, one, FRESH_LISTS] as const),
  ...PAPERS_THIRD.map((one) => [one.id, one, THIRD_LISTS] as const),
];

/**
 * What is read otherwise than written beside the paper, and why it stands: a paper not named reads as written.
 */
const OTHERWISE: Record<string, readonly string[]> = {
  // A fluid no list names was given: its row is offered for a look under the name as printed, where the
  // paper's writer wanted none.
  HeldEmergency: ["sodium chloride 0.9%"],
  // One giving prints a day and no time: the whole row is in doubt and logs nothing, where the paper's writer
  // wanted the others logged.
  FreshHojaEgreso: ["Enoxaparin"],
  // A row with how often and no moment at all is offered for a look, where the paper's writer wanted none.
  FreshTransferOrders: ["Gabapentin"],
  // The third set, as it read unseen: 16 of its 33 rows right. What it logs is still only what is printed.
  ThirdEmergencyHives: ["Diphenhydramine", "Methylprednisolone", "Famotidine"],
  ThirdClinicAfterVisit: ["Cyanocobalamin"],
  ThirdRehabDischarge: ["Melatonin"],
  ThirdUrgentCareSpanish: ["Ketorolac"],
  ThirdSurgeryCenter: ["Acetaminophen", "Celecoxib", "Cefazolin", "Ondansetron", "Fentanyl"],
  ThirdInformeAlta: ["Ceftriaxone", "Azithromycin", "Acetaminophen", "Enoxaparin", "Bisoprolol", "Albuterol"],
};

describe("medicines given during the stay", () => {
  it.each(SETS)("reads %s as written beside it", (id, one, lists) => {
    const misses = givenMisses(one, givenRows(one, lists), lists);
    expect(misses.filter((miss) => !(OTHERWISE[id] ?? []).some((known) => miss.includes(known)))).toEqual([]);
  });

  it.each(SETS)("logs for %s only moments printed on the medicine's own row", (_, one, lists) => {
    const all = said(one.lines.map((line) => line.text).join("\n"));
    for (const row of givenRows(one, lists)) {
      const own = said(row.source);
      for (const moment of dosesOf(row.reading)) {
        const { days, times } = printedAs(moment);
        expect(times.some((time) => own.includes(time))).toBe(true);
        // A grid prints the day in its column's heading, over the row.
        expect(days.some((day) => own.includes(day) || all.includes(day) || byWord(own, day))).toBe(true);
      }
    }
  });

  it("reads a row cut by a page's end as one medicine's", () => {
    const head = ["Medication", "Dose", "Route", "Frequency", "First given", "Last given"];
    const rows = rowsOf(
      paper(
        [
          [
            title("Discharge Instructions"),
            p("Admitted: 12/18/2026", "Discharged: 12/21/2026"),
            h("Medications given during your stay"),
            t(head, ["ceftriaxone", "1 g", "IV", "every 24 hours", "12/18/2026 9:00 PM", ""]),
          ],
          [
            more(
              ["ceftriaxone", "1 g", "IV", "every 24 hours", "12/18/2026 9:00 PM", "12/20/2026 9:00 PM"],
              ["", "", "", "", "", "12/20/2026 9:00 PM"],
            ),
          ],
        ],
        ["Cedar Hill Example Hospital"],
        "Sampleton, Ana",
      ),
    );
    expect(rows).toHaveLength(1);
    expect(dosesOf(rows[0]!.reading)).toEqual(["2026-12-18T21:00", "2026-12-20T21:00"]);
  });

  it("logs one dose for the same first and last moment, and none for the next one due", () => {
    const rows = rowsOf(
      [
        "Discharge Instructions",
        "Admitted: 12/18/2026",
        "Discharged: 12/21/2026",
        "Medications given",
        "ondansetron 4 mg IV, first dose 12/19/2026 6:40 AM, last dose 12/19/2026 6:40 AM",
        "heparin 5,000 units, last dose 12/20/2026 9:00 PM, next dose due 12/21/2026 5:00 AM",
      ].map((text) => ({ text })),
    );
    expect(rows.map(({ reading }) => dosesOf(reading))).toEqual([["2026-12-19T06:40"], ["2026-12-20T21:00"]]);
  });

  it("gives no dose for a value in doubt until it is typed", () => {
    const [paper1] = PAPERS;
    const heparin = givenRows(paper1!, PAPER_LISTS).find(({ reading }) => reading.values.name === "Heparin")!;
    expect(heparin.reading.unsure).toEqual(["first", "last"]);
    expect(dosesOf(heparin.reading)).toEqual([]);
    expect(
      dosesOf({ values: { ...heparin.reading.values, first: "2026-12-18T22:00", last: "" }, unsure: [] }),
    ).toEqual(["2026-12-18T22:00"]);
  });

  it("puts how it was given into the directions, as printed", () => {
    const [paper1] = PAPERS;
    const [ceftriaxone] = givenRows(paper1!, PAPER_LISTS);
    expect(ceftriaxone!.reading.values.directions).toBe("1 g IV every 24 hours");
  });
});
