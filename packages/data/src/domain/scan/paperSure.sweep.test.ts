import type { TurnedPaper } from "./papersTurned.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { mayTurn, onlyGiven, saysGiven, saysHome, stopsSome, withoutLater } from "./paperSure";
import { paperOf } from "./paperTarget";
import { h, p, paper, PAPER_DRUGS, t, title } from "./papers.fixture";
import { NOT_TAKEN_HEADS, PAPERS_TURNED, TURNED_DRUGS } from "./papersTurned.fixture";
import { level } from "./scanText";

// What may open ticked: a wrong row ticked is a wrong medicine or a dose nobody gave, saved unseen.

const LISTS = paperListsOf([...PAPER_DRUGS, ...TURNED_DRUGS]);

const sureOf = ({ pages, head, foot }: Pick<TurnedPaper, "pages" | "head" | "foot">) =>
  sureIn(paper(pages, head, foot));
const sureIn = (lines: ScanLine[]) =>
  paperOf({ lines: level(lines), barcodes: [] }, LISTS)
    .rows.filter(({ doubt }) => !doubt)
    .map(({ reading }) => {
      const { part, said, name, strength, amount, directions } = reading.values;
      return [part, said, name, strength ?? amount, ...(part === "given" ? dosesOf(reading) : [directions])]
        .filter(Boolean)
        .join(" · ");
    });

describe("the rows that open ticked", () => {
  it.each(PAPERS_TURNED.map((one) => [one.id, one] as const))("ticks only what is sure on %s", (_, one) => {
    expect(sureOf(one)).toEqual(one.sure);
  });

  it.each(NOT_TAKEN_HEADS)("ticks nothing under “%s”", (heading) => {
    const list = (...rows: string[][]) => t(["Medicine", "Dose", "How to take"], ...rows);
    const sure = sureOf({
      pages: [
        [
          title("Discharge Instructions"),
          p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
          h("Medicines to take at home"),
          list(["carvedilol", "6.25 mg", "1 tablet twice a day"]),
          h(heading),
          list(
            ["losartan", "50 mg", "1 tablet once a day"],
            ["glipizide", "5 mg", "1 tablet before breakfast"],
          ),
        ],
      ],
    });
    expect(sure.filter((row) => /Losartan|Glipizide/.test(row))).toEqual([]);
  });
});

/** The same print as a phone may give it: a leaning page, cells centred under their heads, or a row as one line. */
const asPhoto: Record<string, (lines: ScanLine[]) => ScanLine[]> = {
  tilted: (lines) =>
    lines.map((line) => ({ ...line, box: { ...line.box!, y: line.box!.y + line.box!.x * Math.tan(0.03) } })),
  "in centred cells": (lines) =>
    lines.map((line) => {
      const column = lines.filter(({ box, page }) => page === line.page && box!.x === line.box!.x);
      const wide = Math.max(...column.map(({ box }) => box!.width));
      const x = line.box!.x + (line.box!.x ? (wide - line.box!.width) / 2 : 0);
      return { ...line, box: { ...line.box!, x } };
    }),
  "with each row as one line": (lines) => {
    const rows: ScanLine[] = [];
    for (const line of [...lines].sort(
      (one, two) => (one.page ?? 0) - (two.page ?? 0) || one.box!.y - two.box!.y || one.box!.x - two.box!.x,
    )) {
      const over = rows.at(-1);
      if (over && over.page === line.page && over.box!.y === line.box!.y)
        rows[rows.length - 1] = {
          ...over,
          text: `${over.text} ${line.text}`,
          box: { ...over.box!, width: line.box!.x + line.box!.width - over.box!.x },
        };
      else rows.push(line);
    }
    return rows;
  },
};

/** Right as printed ("10 units given 12/18/2026 9:00 PM; blood sugar 212"), and held only where a table is over it. */
const RIGHT_TOO = "7-10 ordered/verified: given · Insulin glargine · 10 units · 2026-12-18T21:00";

describe("the same papers as photos", () => {
  it.each(Object.keys(asPhoto))(
    "tick nothing more %s",
    (shape) => {
      // Another way to take it may be read; never another medicine, dose or moment.
      const bare = (row: string) => row.split(" · ").slice(0, row.startsWith("given") ? undefined : -1);
      const more = PAPERS_TURNED.flatMap((one) => {
        const lines = asPhoto[shape]!(paper(one.pages, one.head, one.foot));
        const right = one.sure.map(bare);
        return sureIn(lines)
          .filter((row) => !right.some((known) => bare(row).every((word) => known.includes(word))))
          .map((row) => `${one.id}: ${row}`);
      });
      expect(more.filter((row) => row !== RIGHT_TOO)).toEqual([]);
      // Every paper is read by both readers: on a busy machine that is long past the usual five seconds.
    },
    20_000,
  );
});

describe("what is no medicine at all", () => {
  const rowsOf = (...pages: TurnedPaper["pages"][number][]) =>
    paperOf({ lines: level(paper(pages)), barcodes: [] }, LISTS).rows.map(
      ({ reading: { values } }) => `${values.part} ${values.name ?? values.nameRead}`,
    );

  it("makes no row from a lab sheet, whose results name the medicines they measure", () => {
    const table = t(
      ["Test", "Result", "Reference Range", "Collected"],
      ["Potassium", "4.1 mmol/L", "3.5 - 5.1 mmol/L", "12/18/2026 6:10 AM"],
      ["Digoxin level", "0.9 ng/mL", "0.8 - 2.0 ng/mL", "12/18/2026 6:10 AM"],
      ["Vancomycin trough", "14.2 mcg/mL", "10 - 20 mcg/mL", "12/18/2026 8:30 PM"],
    );
    const lines = p("Calcium 9.1 mg/dL (8.5 - 10.2 mg/dL) 12/18/2026 6:10 AM");
    expect(rowsOf([title("Laboratory Results"), h("Drug Levels"), table, h("Chemistry"), lines])).toEqual([]);
  });

  it("makes no medicine for home of a dose refused, in a record by the clock", () => {
    const record = t(
      ["Time", "Medicine", "Dose", "Route", "Outcome"],
      ["0900", "furosemide", "40 mg", "IV", "Given"],
      ["1400", "heparin", "5,000 units", "subq", "Refused"],
    );
    // The refused one prints its time, so it stays to look at (`paperGiven.sweep.test.ts`: never ticked).
    expect(rowsOf([title("Medication Administration Record"), record])).toEqual([
      "given Furosemide",
      "given Heparin",
    ]);
  });

  it("makes no dose of the next page's top line, the person's name and record number", () => {
    const given = t(
      ["Medication", "Dose", "Route", "Given"],
      ["cefepime", "2 g", "IV", "12/18/2026 9:00 PM"],
    );
    expect(
      rowsOf([title("Discharge Summary"), h("Medications Given"), given], [t(["Pia Fictional", "4471902"])]),
    ).toEqual(["given Cefepime"]);
  });
});

describe("a medicine on hold that no name is given for", () => {
  const paperOn = (...rows: string[][]) => ({
    pages: [
      [
        title("Discharge Instructions"),
        h("Why you were in the hospital"),
        p("Your blood pressure ran low, so one of your medicines is on hold."),
        h("Your medication list"),
        t(["Medicine", "Dose", "How to take it", "Status"], ...rows),
      ],
    ],
  });
  const losartan = ["losartan", "50 mg", "1 tablet daily", "Continue"];

  it("leaves the whole list for a look where no row is the one", () => {
    expect(sureOf(paperOn(losartan))).toEqual([]);
  });

  it("is accounted for by the row the list stops", () => {
    expect(sureOf(paperOn(losartan, ["lisinopril", "10 mg", "", "STOPPED"]))).toEqual([
      "home · continue · Losartan · 50 mg · 1 tablet daily",
    ]);
  });
});

describe("the words of a heading or a line", () => {
  it.each([
    ["Discharge medications", 2],
    ["Your medications", 1],
    ["Medicinas para tomar en casa", 2],
    ["Previous medications", 0],
    ["Medicines on pause", 0],
    ["", 0],
  ])("reads “%s” as %i, how plainly it is to be taken", (heading, how) => {
    expect(saysHome(heading)).toBe(how);
  });

  it.each([
    ["Medications given during your stay", true],
    ["Medicamentos administrados", true],
    ["Medications to be given at your next visit", false],
    ["Active orders", false],
  ])("reads whether “%s” heads doses that were given", (heading, given) => {
    expect(saysGiven(heading)).toBe(given);
  });

  it.each([
    ["40 mg IV given 12/18/2026 9:00 AM by T. Mockridge, RN", true],
    ["0900 due", false],
    ["2100 H", false],
    ["(0900)", false],
    ["del 09/03/2027 20:00 al 11/03/2027 20:00", false],
  ])("reads whether “%s” says a dose and nothing else", (text, only) => {
    expect(onlyGiven(text)).toBe(only);
  });

  it("leaves out what a line says of a later dose", () => {
    expect(withoutLater("given 4:15 PM, next at 10:15 PM")).toBe("given 4:15 PM,");
  });

  it.each([
    ["Your doctor wants you off this for now", true],
    ["Losartan: go to 100 mg once a day", true],
    ["There are no changes to this medicine", false],
    ["Do not stop this medicine", false],
  ])("reads whether “%s” may turn a row round", (text, turns) => {
    expect(mayTurn(text)).toBe(turns);
  });

  it("finds a stop said of medicines it doesn't name", () => {
    expect(stopsSome("Do not take any of the medicines below")).toBe(true);
    expect(stopsSome("Take your medicines with food")).toBe(false);
  });
});
