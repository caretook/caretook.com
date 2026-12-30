import type { TurnedPaper } from "./papersTurned.fixture";
import type { ScanLine } from "./scanText";

import { paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { PAPER_DRUGS, paper } from "./papers.fixture";
import { TURNED_DRUGS } from "./papersTurned.fixture";
import { paperOf } from "./paperTarget";
import { level } from "./scanText";

/** The names the papers of `PAPERS_TURNED` are read with. */
export const TICKED_LISTS = paperListsOf([...PAPER_DRUGS, ...TURNED_DRUGS]);

/** The rows of a printed page that open ticked, each said in a line as `PAPERS_TURNED` says them. */
export const sureIn = (lines: ScanLine[]) =>
  paperOf({ lines: level(lines), barcodes: [] }, TICKED_LISTS)
    .rows.filter(({ doubt }) => !doubt)
    .map(({ reading }) => {
      const { part, said, name, strength, amount, directions } = reading.values;
      return [part, said, name, strength ?? amount, ...(part === "given" ? dosesOf(reading) : [directions])]
        .filter(Boolean)
        .join(" · ");
    });

/** The same of a made-up paper. */
export const sureOf = ({ pages, head, foot }: Pick<TurnedPaper, "pages" | "head" | "foot">) =>
  sureIn(paper(pages, head, foot));
