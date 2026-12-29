import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { typed } from "./labPages.fixture";
import { readLabReport } from "./labRules";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS } from "./pages.fixture";
import { PAPER_LISTS, paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { givenMisses, givenRows } from "./paperScore";
import { h, p, paper, PAPER_DRUGS, PAPERS, t, title } from "./papers.fixture";
import { PAPERS_TURNED, TURNED_DRUGS } from "./papersTurned.fixture";
import { paperOf } from "./paperTarget";
import { level } from "./scanText";

// One plain case for each major path that only the full set (`*.sweep.test.ts`, `pnpm scan:sweep`) else
// proves: what a paper says was given, what of it opens ticked, a word no rule knows, and a page beside another.
// The rest of the everyday set is each reader's own test file. docs/domain/scan.md says who runs which.

const LISTS = paperListsOf([...PAPER_DRUGS, ...TURNED_DRUGS]);
/** The rows of a paper that open ticked, each said as `PAPERS_TURNED` says them. */
const ticked = (lines: ScanLine[]) =>
  paperOf({ lines: level(lines), barcodes: [] }, LISTS)
    .rows.filter(({ doubt }) => !doubt)
    .map(({ reading }) => {
      const { part, said, name, strength, amount, directions } = reading.values;
      return [part, said, name, strength ?? amount, ...(part === "given" ? dosesOf(reading) : [directions])]
        .filter(Boolean)
        .join(" · ");
    });

describe("a paper's doses given", () => {
  it.each(PAPERS.map((one) => [one.id, one] as const))("are read as written on %s", (_, one) => {
    expect(givenMisses(one, givenRows(one, PAPER_LISTS), PAPER_LISTS)).toEqual([]);
  });
});

describe("what opens ticked on a paper", () => {
  const stay = [
    title("Discharge Summary"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];

  it.each(PAPERS_TURNED.slice(0, 6).map((one) => [one.id, one] as const))(
    "is only what is sure on %s",
    (_, { pages, head, foot, sure }) => {
      expect(ticked(paper(pages, head, foot))).toEqual(sure);
    },
  );

  it("is a medicine to take at home, and none under a heading that says it is over", () => {
    const list = (...rows: string[][]) => t(["Medicine", "Dose", "How to take"], ...rows);
    const lines = paper([
      [
        ...stay,
        h("Medicines to take at home"),
        list(["carvedilol", "6.25 mg", "1 tablet twice a day"]),
        h("Medicines you no longer need"),
        list(["losartan", "50 mg", "1 tablet once a day"]),
      ],
    ]);
    expect(ticked(lines)).toEqual(["home · Carvedilol · 6.25 mg · 1 tablet twice a day"]);
  });

  it("is a dose given with its day and time, until a line under it prints a time nobody read", () => {
    const given = (...lines: string[]) =>
      ticked(paper([[...stay, h("Medications given during your stay"), p(...lines)]]));
    const dose = "ceftriaxone 2 g IV 12/18/2026 0900";
    expect(given(dose)).toEqual(["given · Ceftriaxone · 2 g · 2026-12-18T09:00"]);
    expect(given(dose, "Repeat 12/19/2026 2100")).toEqual([]);
  });
});

it("a word no rule understands leaves its row of a list for a look, and the others as they were", () => {
  const names = drugNames(PAGE_DRUGS);
  const target = medicationListTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
    genericOf: (name) => genericOfDrug(name, names),
    nearName: (text) => nearDrug(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  const doubts = (word: string) =>
    target
      .readRows({
        lines: [`Lisinopril 10 mg - 1 tablet daily${word}`, "Metformin 500 mg - 1 tablet twice daily"].map(
          (text) => ({ text }),
        ),
        barcodes: [],
      })
      .map(({ doubt }) => !!doubt);
  expect(doubts("")).toEqual([false, false]);
  expect(doubts(" zqxvkt")[0]).toBe(true);
});

it("a lab page keeps its own day beside another page of the file, before it or behind it", () => {
  const page = (day: string, name: string, result: string) =>
    [
      `Collected: ${day}`,
      "Test\tResult\tUnits\tReference Range",
      `${name}\t${result}\tg/dL\t3.5-5.0`,
    ] as const;
  const one = page("2026-03-04", "Albumin", "4.1");
  const two = page("2026-01-09", "Globulin", "3.9");
  const days = (...pages: (readonly string[])[]) =>
    Object.fromEntries<string | undefined>(
      readLabReport({
        lines: level(pages.flatMap((lines, at) => typed(...lines).map((line) => ({ ...line, page: at })))),
        barcodes: [],
      }).map(({ reading: { values } }) => [String(values.name), values.day] as const),
    );
  const own = { Albumin: "2026-03-04", Globulin: "2026-01-09" };
  expect(days(one, two)).toEqual(own);
  expect(days(two, one)).toEqual(own);
});
