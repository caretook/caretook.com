import type { LabFixturePage } from "./labPages.fixture";
import type { LabKey } from "./labRules";
import type { LabWordKind } from "./labWords";
import type { ScanLine } from "./scanText";
import type { ScanRow } from "./target";

import { LAB_WORDS, labWordKind } from "./labWords";
import { foldHead } from "./pageColumns";

// The swap test's tools: a made-up page said again in other words, in words nobody knows, and with its
// columns moved. A label only helps, so the reading must not change, or must ask. For tests only: no index
// exports this.

/** A made-up word for each kind, short enough for any column: no table holds one. */
export const UNKNOWN_WORDS: Readonly<Record<LabWordKind, string>> = {
  taken: "Zorved",
  otherDate: "Quilled",
  name: "Bremo",
  result: "Tavu",
  previous: "Mexo",
  unit: "Plin",
  range: "Dast",
  flag: "Vork",
};

type Cell = { line: number; text: string; x: number | null; y: number | null };
type Label = { cell: number; start: number; end: number; kind: LabWordKind };

const DATE_AFTER =
  /^\s*:?\s*(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|\d{1,2}[- ][A-Za-z]{3,9}[- ]\d{2,4})/;

/** A page's cells: a placed line is one, a pasted line one for each tab. */
const cellsOf = (lines: readonly ScanLine[]): Cell[][] => {
  if (lines.some((line) => line.box)) {
    const rows = new Map<number, Cell[]>();
    lines.forEach((line, at) => {
      const y = Math.round(line.box?.y ?? 0);
      rows.set(y, [...(rows.get(y) ?? []), { line: at, text: line.text, x: line.box?.x ?? 0, y }]);
    });
    return [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row.sort((a, b) => a.x! - b.x!));
  }
  return lines.map((line, at) => line.text.split("\t").map((text) => ({ line: at, text, x: null, y: null })));
};

const WORDINGS = Object.values<readonly string[]>(LAB_WORDS)
  .flat()
  .sort((a, b) => b.length - a.length);
/** A wording as it may stand in a line: its words with any marks between. */
const inLine = (wording: string) => wording.split(" ").join("[^\\p{L}\\p{N}\\t:]+");
const LABEL_COLON = new RegExp(`(?<![\\p{L}\\p{N}])(${WORDINGS.map(inLine).join("|")})(?=\\s*:)`, "giu");
const LABEL_FIRST = new RegExp(`^\\s*(${WORDINGS.map(inLine).join("|")})(?![\\p{L}\\p{N}])`, "iu");
/** A label alone on its line that is no value's word too. */
const ALONE = /^(?:result|results|value|units|range|reference|flag|previous)$/;

/** Whether a row of cells is a table's header: two cells or more that are headings of different kinds. */
const isHeader = (row: readonly Cell[]) =>
  row.length >= 2 &&
  new Set(row.flatMap((cell) => labWordKind(cell.text.replace(/:\s*$/, "")) ?? [])).size >= 2;

/** Every label on a page, by the cell it stands in. */
function labelsOf(rows: readonly Cell[][]): { row: number; label: Label }[] {
  const found: { row: number; label: Label }[] = [];
  rows.forEach((row, r) => {
    const header = isHeader(row);
    row.forEach((cell, c) => {
      const whole = labWordKind(cell.text.replace(/:\s*$/, ""));
      const bare = cell.text.replace(/:\s*$/, "").trimEnd();
      if (
        whole &&
        (header || (row.length === 1 && (ALONE.test(foldHead(bare)) || foldHead(bare).includes(" "))))
      ) {
        found.push({
          row: r,
          label: {
            cell: c,
            start: cell.text.length - cell.text.trimStart().length,
            end: bare.length,
            kind: whole,
          },
        });
        return;
      }
      const taken = new Set<number>();
      for (const said of cell.text.matchAll(LABEL_COLON)) {
        const kind = labWordKind(said[1]!);
        if (!kind) continue;
        found.push({
          row: r,
          label: { cell: c, start: said.index, end: said.index + said[1]!.length, kind },
        });
        taken.add(said.index);
      }
      // A date's label with no colon, right before its date.
      const first = LABEL_FIRST.exec(cell.text);
      const kind = first && labWordKind(first[1]!);
      const start = first ? first[0].length - first[1]!.length : 0;
      if (
        first &&
        (kind === "taken" || kind === "otherDate") &&
        !taken.has(start) &&
        DATE_AFTER.test(cell.text.slice(first[0].length))
      )
        found.push({ row: r, label: { cell: c, start, end: first[0].length, kind } });
    });
  });
  return found;
}

/** `word` written as `like` is: all capitals, a capital first, or small. */
const cased = (word: string, like: string) =>
  /\p{Ll}/u.test(like)
    ? /^\p{Lu}/u.test(like)
      ? word.replace(/^\p{L}/u, (first) => first.toUpperCase())
      : word
    : word.toUpperCase();

export type SwapKind = "words" | "unknown" | "columns" | "reversed";
export type Swapped = { lines: ScanLine[]; swapped: number };

/** The page with each label said in another of its kind's words (`turn` picks which), or in an unknown word. */
function reworded(page: LabFixturePage, unknown: boolean, turn: number): Swapped {
  const rows = cellsOf(page.lines);
  const texts = rows.map((row) => row.map((cell) => cell.text));
  const labels = labelsOf(rows).sort((a, b) => b.label.start - a.label.start);
  let swapped = 0;
  for (const { row, label } of labels) {
    const cell = rows[row]![label.cell]!;
    const text = texts[row]![label.cell]!;
    const old = text.slice(label.start, label.end);
    // A placed cell has room up to the next cell of its row.
    const next = rows[row]![label.cell + 1];
    const room =
      cell.x === null || !next ? Infinity : (next.x! - cell.x) / 10 - 2 - (text.length - old.length);
    const others = LAB_WORDS[label.kind].filter((word) => word !== foldHead(old) && word.length <= room);
    const word = unknown
      ? UNKNOWN_WORDS[label.kind]
      : others[(turn + row * 7 + label.cell) % Math.max(others.length, 1)];
    if (!word || word.length > room) continue;
    texts[row]![label.cell] = `${text.slice(0, label.start)}${cased(word, old)}${text.slice(label.end)}`;
    swapped++;
  }
  return { lines: linesOf(page.lines, rows, texts), swapped };
}

const linesOf = (
  lines: readonly ScanLine[],
  rows: readonly Cell[][],
  texts: readonly string[][],
): ScanLine[] => {
  if (lines.some((line) => line.box)) {
    const out = [...lines];
    rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        const line = lines[cell.line]!;
        const text = texts[r]![c]!;
        out[cell.line] = {
          ...line,
          text,
          ...(line.box && {
            box: { ...line.box, width: (line.box.width / Math.max(line.text.length, 1)) * text.length },
          }),
        };
      }),
    );
    return out;
  }
  return rows.map((row, r) => ({ ...lines[row[0]!.line]!, text: texts[r]!.join("\t") }));
};

/** The page with its tables' columns in another order: the first stays, the others turned by one or reversed. */
function moved(page: LabFixturePage, reversed: boolean): Swapped {
  const rows = cellsOf(page.lines);
  const placed = page.lines.some((line) => line.box);
  const out = [...page.lines];
  let swapped = 0;
  for (let r = 0; r < rows.length; r++) {
    if (!isHeader(rows[r]!)) continue;
    const head = rows[r]!;
    const count = head.length;
    if (count < 3) continue;
    const order = reversed
      ? [0, ...Array.from({ length: count - 1 }, (_, i) => count - 1 - i)]
      : [0, ...Array.from({ length: count - 1 }, (_, i) => ((i + 1) % (count - 1)) + 1)];
    // The table's rows: under the header, each cell in one of its columns.
    let end = r + 1;
    const columnOf = (cell: Cell, at: number) => (placed ? head.findIndex((one) => one.x === cell.x) : at);
    while (
      end < rows.length &&
      !isHeader(rows[end]!) &&
      // A line of one cell (a panel's title, a name's second line) stands in the table as it is.
      rows[end]!.every((cell, at) => columnOf(cell, at) >= 0 && columnOf(cell, at) < count)
    )
      end++;
    if (placed) {
      const widths = head.map((_, column) =>
        Math.max(
          ...rows
            .slice(r, end)
            .flatMap((row) =>
              row.filter((cell, at) => columnOf(cell, at) === column).map((cell) => cell.text.length * 10),
            ),
        ),
      );
      const lefts = new Map<number, number>();
      let left = head[0]!.x!;
      for (const column of order) {
        lefts.set(column, left);
        left += widths[column]! + 30;
      }
      for (const row of rows.slice(r, end))
        row.forEach((cell, at) => {
          const line = page.lines[cell.line]!;
          out[cell.line] = { ...line, box: { ...line.box!, x: lefts.get(columnOf(cell, at))! } };
        });
    } else
      for (const row of rows.slice(r, end)) {
        if (row.length < 2) continue;
        const cells = Array.from({ length: count }, (_, at) => row[at]?.text ?? "");
        out[row[0]!.line] = {
          ...page.lines[row[0]!.line]!,
          text: order
            .map((column) => cells[column]!)
            .join("\t")
            .replace(/\t+$/, ""),
        };
      }
    swapped++;
    r = end - 1;
  }
  return { lines: out, swapped };
}

export const swapPage = (page: LabFixturePage, kind: SwapKind, turn = 0): Swapped =>
  kind === "words"
    ? reworded(page, false, turn)
    : kind === "unknown"
      ? reworded(page, true, 0)
      : moved(page, kind === "reversed");

export type SwapCount = {
  rows: number;
  same: number;
  asked: number;
  askedAnew: number;
  changedAsked: number;
  lost: number;
  /** Of `same`: rows asked before the swap and ticked after it, on no better ground. */
  tickedAnew: number;
  /** Of `asked`: rows the same but for a day no longer given, and asked for. */
  dayAsked: number;
  changedTicked: number;
  invented: number;
  inventedTicked: number;
};
export const NO_SWAPS: SwapCount = {
  rows: 0,
  same: 0,
  asked: 0,
  askedAnew: 0,
  changedAsked: 0,
  lost: 0,
  tickedAnew: 0,
  dayAsked: 0,
  changedTicked: 0,
  invented: 0,
  inventedTicked: 0,
};

const FIELDS = ["name", "result", "unit", "low", "high", "rangeText", "flag", "day"] as const;
const saidOf = (row: ScanRow<LabKey>) => FIELDS.map((key) => row.reading.values[key] ?? "").join("\u0001");

/**
 * A reading after a swap against the reading before it, row by row. `same`: every field the same and ticked as
 * before. `asked`: the same fields, asked; `askedAnew` of them were ticked before (a needless question).
 * `changedAsked`: a field differs and the row asks. `lost`: no row with its name and value is left.
 * `changedTicked`: a field differs and the row opens ticked, the one fault that must never be.
 */
export function compareSwap(
  before: readonly ScanRow<LabKey>[],
  after: readonly ScanRow<LabKey>[],
): SwapCount & { faults: string[] } {
  const count = { ...NO_SWAPS, rows: before.length };
  const faults: string[] = [];
  const left = [...after];
  const take = (is: (row: ScanRow<LabKey>) => boolean) => {
    const at = left.findIndex(is);
    return at < 0 ? undefined : left.splice(at, 1)[0];
  };
  for (const row of before) {
    const { name, result } = row.reading.values;
    const twin =
      take((one) => saidOf(one) === saidOf(row)) ??
      take((one) => one.reading.values.name === name && one.reading.values.result === result);
    if (!twin) count.lost++;
    else if (saidOf(twin) === saidOf(row)) {
      if (!twin.doubt) {
        count.same++;
        if (row.doubt) count.tickedAnew++;
      } else {
        count.asked++;
        if (!row.doubt) count.askedAnew++;
      }
    } else if (
      twin.doubt &&
      !twin.reading.values.day &&
      twin.reading.unsure.includes("day") &&
      saidOf({
        ...twin,
        reading: { ...twin.reading, values: { ...twin.reading.values, day: row.reading.values.day } },
      }) === saidOf(row)
    ) {
      // Its day's label went unknown: the day is asked, as it must be, and nothing else moved.
      count.asked++;
      count.dayAsked++;
    } else if (twin.doubt) count.changedAsked++;
    else {
      count.changedTicked++;
      faults.push(
        `${saidOf(row).replaceAll("\u0001", " | ")}  ->  ${saidOf(twin).replaceAll("\u0001", " | ")}`,
      );
    }
  }
  count.invented = left.length;
  count.inventedTicked = left.filter((row) => !row.doubt).length;
  for (const row of left.filter((one) => !one.doubt))
    faults.push(`invented: ${saidOf(row).replaceAll("\u0001", " | ")}`);
  return { ...count, faults };
}
