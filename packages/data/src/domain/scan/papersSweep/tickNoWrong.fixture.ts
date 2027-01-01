import type { ScanLine } from "../scanText";
import type { SweepPaper, SweepRight } from "./sweep";

import { describe, expect, it } from "vitest";
import { paperListsOf } from "../paperLists.fixture";
import { dosesOf } from "../paperMedicines";
import { PAPER_DRUGS, paper } from "../papers.fixture";
import { paperOf } from "../paperTarget";
import { level } from "../scanText";
import { SWEEP_DRUGS } from "./sweep";

// The made-up papers four fresh readers wrote to find a row that opens ticked and is wrong. The law: none does, as
// printed and as a photo may give it. How many right rows open ticked is held as a floor, so that no rule keeps
// the law by ticking nothing. Each kind of paper has its own test file, because CI stops a file that runs past 300 s
// as hung: a new set of papers joins its kind's file, and a file that grows past a minute there is split.

/** A lookup that remembers its answers: the lists never change, and the papers ask the same words over and over. */
function remembered<T>(look: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    if (!known.has(text)) known.set(text, look(text));
    return known.get(text)!;
  };
}

const lists = paperListsOf([...PAPER_DRUGS, ...SWEEP_DRUGS]);
const LISTS = {
  ...lists,
  matchName: remembered(lists.matchName),
  nearestNames: remembered(lists.nearestNames),
  genericOf: remembered(lists.genericOf),
  nearName: remembered(lists.nearName),
};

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

/** Sweeps each set of papers in every layout: no wrong row ticked, and at least `ticked` right ones as printed. */
export function tickNoWrongRow(sets: Record<string, [papers: SweepPaper[], ticked: number]>) {
  describe.each(Object.entries(LAYOUTS))("papers written to mislead, %s", (layout, laid) => {
    it.each(Object.entries(sets))(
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
}
