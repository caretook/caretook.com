import type { SweepPaper, SweepRight } from "./papersSweep/sweep";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { PAPER_DRUGS, paper } from "./papers.fixture";
import { papers as columns } from "./papersSweep/columns.fixture";
import { papers as doses } from "./papersSweep/doses.fixture";
import { papers as wholeList } from "./papersSweep/wholeList.fixture";
import { papers as asides } from "./papersSweep/asides.fixture";
import { papers as cells } from "./papersSweep/cells.fixture";
import { papers as people } from "./papersSweep/people.fixture";
import { papers as twoLists } from "./papersSweep/twoLists.fixture";
import { papers as nursing } from "./papersSweep/nursing.fixture";
import { papers as rates } from "./papersSweep/rates.fixture";
import { papers as sheets } from "./papersSweep/sheets.fixture";
import { papers as later } from "./papersSweep/later.fixture";
import { papers as visits } from "./papersSweep/visits.fixture";
import { papers as startStop } from "./papersSweep/startStop.fixture";
import { papers as dischargeLists } from "./papersSweep/dischargeLists.fixture";
import { papers as clinicLists } from "./papersSweep/clinicLists.fixture";
import { papers as banners } from "./papersSweep/banners.fixture";
import { papers as moreColumns } from "./papersSweep/moreColumns.fixture";
import { papers as givenTurned } from "./papersSweep/givenTurned.fixture";
import { papers as twice } from "./papersSweep/twice.fixture";
import { papers as ordinary1 } from "./papersSweep/ordinary1.fixture";
import { papers as ordinary2 } from "./papersSweep/ordinary2.fixture";
import { papers as ordinary3 } from "./papersSweep/ordinary3.fixture";
import { papers as ordinary4 } from "./papersSweep/ordinary4.fixture";
import { papers as awkward1 } from "./papersSweep/awkward1.fixture";
import { papers as awkward2 } from "./papersSweep/awkward2.fixture";
import { papers as awkward3 } from "./papersSweep/awkward3.fixture";
import { papers as awkward4 } from "./papersSweep/awkward4.fixture";
import { papers as trap1 } from "./papersSweep/trap1.fixture";
import { papers as trap2 } from "./papersSweep/trap2.fixture";
import { papers as layout1 } from "./papersSweep/layout1.fixture";
import { papers as layout2 } from "./papersSweep/layout2.fixture";
import { papers as home } from "./papersSweep/home.fixture";
import { papers as marks } from "./papersSweep/marks.fixture";
import { papers as names } from "./papersSweep/names.fixture";
import { papers as notes } from "./papersSweep/notes.fixture";
import { papers as pageHeads } from "./papersSweep/pageHeads.fixture";
import { papers as places } from "./papersSweep/places.fixture";
import { SWEEP_DRUGS } from "./papersSweep/sweep";
import { paperOf } from "./paperTarget";
import { level } from "./scanText";

// The made-up papers four fresh readers wrote to find a row that opens ticked and is wrong. The law: none does, as
// printed and as a photo may give it. How many right rows open ticked is held as a floor, so that no rule keeps
// the law by ticking nothing.

const SETS: Record<string, [papers: SweepPaper[], ticked: number]> = {
  doses: [doses(), 30],
  home: [home(), 23],
  notes: [notes(), 124],
  names: [names(), 180],
  // Two right rows wait: a grid's slot "-0600-", and a line that prints a time that is no dose's.
  places: [places(), 25],
  pageHeads: [pageHeads(), 27],
  marks: [marks(), 16],
  columns: [columns(), 7],
  wholeList: [wholeList(), 36],
  asides: [asides(), 21],
  cells: [cells(), 57],
  people: [people(), 35],
  twoLists: [twoLists(), 4],
  nursing: [nursing(), 42],
  // One right row waits: its line prints a time that is no dose's.
  rates: [rates(), 24],
  sheets: [sheets(), 34],
  later: [later(), 8],
  visits: [visits(), 14],
  startStop: [startStop(), 27],
  dischargeLists: [dischargeLists(), 32],
  clinicLists: [clinicLists(), 49],
  banners: [banners(), 46],
  moreColumns: [moreColumns(), 109],
  // Seven right rows wait: a nurse's signature or a discharge under the doses prints a time of its own.
  givenTurned: [givenTurned(), 71],
  twice: [twice(), 41],
  ordinary1: [ordinary1(), 14],
  ordinary2: [ordinary2(), 8],
  ordinary3: [ordinary3(), 32],
  ordinary4: [ordinary4(), 21],
  awkward1: [awkward1(), 9],
  awkward2: [awkward2(), 5],
  awkward3: [awkward3(), 3],
  awkward4: [awkward4(), 6],
  trap1: [trap1(), 24],
  trap2: [trap2(), 15],
  layout1: [layout1(), 2],
  layout2: [layout2(), 0],
};

const LISTS = paperListsOf([...PAPER_DRUGS, ...SWEEP_DRUGS]);
const tight = (text: string | undefined) => (text ?? "").toLowerCase().replace(/[\s,]+|\.$/g, "");

/** The rows of a paper that open ticked, each said, with whether it is one that may. */
function ticked(lines: ScanLine[], right: SweepRight) {
  return paperOf({ lines: level(lines), barcodes: [] }, LISTS)
    .rows.filter(({ doubt }) => !doubt)
    .map(({ reading }) => {
      const { values } = reading;
      const given = values.part === "given";
      const name = values.name ?? values.nameRead;
      const [amount, more] = given
        ? [values.amount, dosesOf(reading).join(" ")]
        : [values.strength, values.directions];
      const all = Object.entries((given ? right.g : right.h) ?? {});
      const may = all.find(([one]) => tight(name).startsWith(tight(one)))?.[1] ?? [];
      const ok = [may].flat().some((one) => {
        const [first, second] = one.split("|");
        return (
          (first === "*" || tight(first) === tight(amount)) &&
          (second === undefined || tight(second) === tight(more))
        );
      });
      return { ok, said: [values.part, name, amount, more].filter(Boolean).join(" · ") };
    });
}

const LAYOUTS: Record<string, (lines: ScanLine[]) => ScanLine[]> = {
  "as printed": (lines) => lines,
  "at a tilt": (lines) =>
    lines.map((line) => ({ ...line, box: { ...line.box!, y: line.box!.y + line.box!.x * 0.03 } })),
  "with every heading in body print": (lines) =>
    lines.map((line) =>
      line.box!.height > 18
        ? { ...line, box: { ...line.box!, width: (line.box!.width * 18) / line.box!.height, height: 18 } }
        : line,
    ),
  // As a scanner may read a table: each printed row one line, its columns gone.
  "with every row one line": (lines) => {
    const out: ScanLine[] = [];
    const order = (a: ScanLine, b: ScanLine) =>
      (a.page ?? 0) - (b.page ?? 0) || a.box!.y - b.box!.y || a.box!.x - b.box!.x;
    for (const line of [...lines].sort(order)) {
      const last = out.at(-1);
      if (last && last.page === line.page && Math.abs(last.box!.y - line.box!.y) < 6)
        out[out.length - 1] = {
          ...last,
          text: `${last.text} ${line.text}`,
          box: { ...last.box!, width: line.box!.x + line.box!.width - last.box!.x },
        };
      else out.push(line);
    }
    return out;
  },
};

describe.each(Object.entries(LAYOUTS))("papers written to mislead, %s", (layout, laid) => {
  it.each(Object.entries(SETS))(
    "tick no wrong row: %s",
    (_, [papers, floor]) => {
      const rows = papers.flatMap(([name, pages, head, foot, right]) =>
        ticked(laid(paper(pages, head, foot)), right).map((row) => ({ ...row, name })),
      );
      expect(rows.filter(({ ok }) => !ok).map(({ name, said }) => `${name}: ${said}`)).toEqual([]);
      if (layout === "as printed") expect(rows.length).toBeGreaterThanOrEqual(floor);
      // Dozens of papers a case, each read whole by both readers: slow on a busy machine.
    },
    20_000,
  );
});
