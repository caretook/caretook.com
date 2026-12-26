import type { ScanLine, ScanText } from "./scanText";

// A whole page's lines put in the order a person reads them, and cut into its
// entries. A photo is never square to the page, a table's cells and two lists
// side by side look the same from their places alone, and a wrong neighbour is a
// wrong strength: so what the places can't settle is asked of the words
// (`opens`), and what neither settles is said (`unsure`), never guessed.

/** Where something stands on the page once its rows are made level. */
export type PagePlace = { top: number; bottom: number; left: number; right: number };

/** What stands level on the page: its lines as read, the left column first and each column downward. */
export type PageRow = {
  cells: ScanLine[];
  /** The cells' words, a space between. */
  text: string;
  place: PagePlace;
  /** Each cell's own place. */
  places: PagePlace[];
  /** Printed rows ran together here, and were parted by the nearest: a line may be its neighbour's. */
  unsure?: true;
};

/** What a line starts: a kind of entry (two lists side by side hold the same kind), or nothing. */
export type Opens = (text: string) => string | false;

type Cell = PagePlace & { line: ScanLine; opens: string | false };

const height = (cell: PagePlace) => cell.bottom - cell.top;
const middle = (cell: PagePlace) => (cell.top + cell.bottom) / 2;
const median = (numbers: readonly number[]) =>
  [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

/** How far two stand over the same height, or the same width. */
const over = (a: PagePlace, b: PagePlace) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
const beside = (a: PagePlace, b: PagePlace) => Math.min(a.right, b.right) - Math.max(a.left, b.left);

/** Two lines are level when this much of the lower one's height is beside the other. */
const LEVEL = 0.3;
/** The most a row may still lean once the page is turned, in radians: more is a misread corner. */
const MOST_LEAN = 0.15;

/**
 * Each line where it would stand on a flat page. `level` (scanText.ts) has turned the page by its middle lean;
 * what is left is a page seen from an angle, whose rows fan out. A row's own lean says where it would meet the
 * page's middle, and short lines' leans are noise, so the lean is taken as a straight line down the page, the
 * wide lines counting most.
 */
function straight(lines: readonly ScanLine[], opens: Opens, flat: boolean): Cell[] {
  const boxes = lines.map((line) => line.box!);
  const turn = median(lines.flatMap(({ tilt }) => (tilt === undefined ? [] : [tilt])));
  const leans = lines.flatMap(({ tilt, box }) =>
    tilt === undefined ? [] : [{ lean: tilt - turn, y: box!.y + box!.height / 2, weight: box!.width ** 2 }],
  );
  const sum = (of: (one: (typeof leans)[number]) => number) => leans.reduce((all, one) => all + of(one), 0);
  const weight = sum((one) => one.weight);
  const [meanY, meanLean] = weight
    ? [sum((one) => one.weight * one.y) / weight, sum((one) => one.weight * one.lean) / weight]
    : [0, 0];
  const spread = sum((one) => one.weight * (one.y - meanY) ** 2);
  const perY =
    leans.length >= 3 && spread > 0
      ? sum((one) => one.weight * (one.y - meanY) * (one.lean - meanLean)) / spread
      : 0;
  const x0 =
    (Math.min(...boxes.map((box) => box.x)) + Math.max(...boxes.map((box) => box.x + box.width))) / 2;
  const cells = lines.map((line, i) => {
    const box = boxes[i]!;
    const [x, y] = [box.x + box.width / 2 - x0, box.y + box.height / 2];
    // Where this line's row crosses the page's middle: y = y0 + lean(y0) * x, the lean being a + b * y0.
    const [a, b] = [meanLean - perY * meanY, perY];
    const y0 = (y - Math.tan(a) * x) / (1 + b * x);
    const lean = Math.max(-MOST_LEAN, Math.min(MOST_LEAN, a + b * y0));
    const at = Number.isFinite(y0) ? y - Math.tan(lean) * x : y;
    return {
      line,
      opens: opens(line.text),
      top: at - box.height / 2,
      bottom: at + box.height / 2,
      left: box.x,
      right: box.x + box.width,
    };
  });
  // What lean is left, the lines show themselves: each one's nearest neighbour to its right stands a little
  // higher or lower, by the same slope all over the page. Twice, for the first pass may pair some wrongly.
  // A file's own text that stands as printed shows it by its edge: four lines or more start at one place,
  // to half a point, down a long stretch of the page. A turned page's lines each start a little further on.
  const proved =
    flat &&
    cells.some((cell) => {
      const edge = cells.filter((other) => Math.abs(other.left - cell.left) < 0.05);
      const tops = edge.map((other) => other.top);
      return (
        edge.length >= Math.max(4, cells.length / 5) &&
        Math.max(...tops) - Math.min(...tops) >= 10 * median(cells.map(height))
      );
    });
  for (let pass = 0; pass < 2 && !proved; pass++) {
    const slopes = cells.flatMap((cell) => {
      const right = cells.filter((other) => other.left >= cell.right);
      const next = right.sort(
        (a, b) => Math.abs(middle(a) - middle(cell)) - Math.abs(middle(b) - middle(cell)) || a.left - b.left,
      )[0];
      if (!next || Math.abs(middle(next) - middle(cell)) > height(cell)) return [];
      return [(middle(next) - middle(cell)) / ((next.left + next.right - cell.left - cell.right) / 2)];
    });
    const slope = Math.max(-MOST_LEAN, Math.min(MOST_LEAN, median(slopes)));
    if (slopes.length < 3 || Math.abs(slope) < 0.002) break;
    for (const cell of cells) {
      const down = slope * ((cell.left + cell.right) / 2 - x0);
      cell.top -= down;
      cell.bottom -= down;
    }
  }
  return cells;
}

/**
 * Each page straightened by its own lean: two pages of one file are two photographs, each held its own way,
 * and one lean for both would shear the one by the other's.
 */
function straightPages(lines: readonly ScanLine[], opens: Opens, flat: boolean): Cell[] {
  const pages = new Map<number, number[]>();
  lines.forEach((line, i) => pages.set(line.page ?? 0, [...(pages.get(line.page ?? 0) ?? []), i]));
  const cells: Cell[] = [];
  for (const at of pages.values())
    straight(
      at.map((i) => lines[i]!),
      opens,
      flat,
    ).forEach((cell, k) => (cells[at[k]!] = cell));
  return cells;
}

/** Lines with no places, as typed or pasted: a row each, a tab between cells, a line without tabs the row's width. */
function typed(lines: readonly ScanLine[], opens: Opens): Cell[] {
  const rows = lines.map((line) => line.text.split("\t").map((cell) => cell.trim()));
  const wide = Math.max(1, ...rows.map((row) => row.length));
  return rows.flatMap((row, y) =>
    row.flatMap((text, x) =>
      text
        ? [
            {
              // A cell keeps its line's page: a row's page is asked of its first cell.
              line:
                row.length === 1
                  ? { ...lines[y]!, text }
                  : { text, ...(lines[y]!.page !== undefined && { page: lines[y]!.page }) },
              opens: opens(text),
              top: y,
              bottom: y + 0.8,
              left: x,
              right: row.length === 1 ? wide - 0.1 : x + 0.9,
            },
          ]
        : [],
    ),
  );
}

/** The cells in groups that `joined` ties, one to the next. */
function groups<Placed>(cells: readonly Placed[], joined: (a: Placed, b: Placed) => boolean): Placed[][] {
  const group = cells.map((_, i) => i);
  const of = (i: number): number => (group[i] === i ? i : (group[i] = of(group[i]!)));
  cells.forEach((a, i) => {
    for (let k = i + 1; k < cells.length; k++) if (joined(a, cells[k]!)) group[of(i)] = of(k);
  });
  const found = new Map<number, Placed[]>();
  cells.forEach((cell, i) => found.set(of(i), [...(found.get(of(i)) ?? []), cell]));
  return [...found.values()];
}

const edge = (cells: readonly PagePlace[]): PagePlace => ({
  top: Math.min(...cells.map((cell) => cell.top)),
  bottom: Math.max(...cells.map((cell) => cell.bottom)),
  left: Math.min(...cells.map((cell) => cell.left)),
  right: Math.max(...cells.map((cell) => cell.right)),
});

/** What stands level: lines tied by standing beside each other, top to bottom. */
const strips = (cells: readonly Cell[]) => groups(cells, isLevel).sort((a, b) => edge(a).top - edge(b).top);

/** Columns: lines tied by standing over each other, left to right. */
const columns = (cells: readonly Cell[]) =>
  groups(cells, (a, b) => beside(a, b) > 0).sort((a, b) => edge(a).left - edge(b).left);

const isLevel = (a: PagePlace, b: PagePlace) => over(a, b) >= LEVEL * Math.min(height(a), height(b));

/** As read: the left column first, each column downward, what is level in one from the left. */
const asRead = <Placed extends PagePlace>(cells: readonly Placed[]): Placed[] =>
  groups(cells, (a, b) => beside(a, b) > 0)
    .sort((a, b) => edge(a).left - edge(b).left)
    .flatMap((column) => column.sort((a, b) => (isLevel(a, b) ? a.left - b.left : a.top - b.top)));

const row = (cells: readonly Cell[], unsure = false): PageRow => {
  const read = asRead(cells);
  return {
    cells: read.map((cell) => cell.line),
    text: read.map((cell) => cell.line.text.trim()).join(" "),
    place: edge(cells),
    places: read.map(({ top, bottom, left, right }) => ({ top, bottom, left, right })),
    ...(unsure && { unsure: true as const }),
  };
};

/** A line with where it stands. */
export type PlacedLine = { line: ScanLine; place: PagePlace };

/** The lines of several rows as one entry reads: a tall cell's lines together, whichever row each stood in. */
export const linesAsRead = (rows: readonly PageRow[]): PlacedLine[] =>
  asRead(rows.flatMap((one) => one.cells.map((line, i) => ({ ...one.places[i]!, line })))).map(
    ({ line, top, bottom, left, right }) => ({ line, place: { top, bottom, left, right } }),
  );

/**
 * A strip in which entries stand over each other: its rows ran together (a page that wasn't flat), or a line
 * beside them is as tall as several. Each other line goes to the entry it stands nearest, in the nearest column
 * of entries at or left of it, and under the entry above when it is in that column itself.
 */
function apart(strip: readonly Cell[]): PageRow[] {
  const starts = strip.filter((cell) => cell.opens);
  const stacks = columns(starts);
  if (stacks.every((stack) => stack.length < 2)) return [row(strip)];
  const half = median(strip.map(height)) / 2;
  const owned = new Map<Cell, Cell[]>(starts.map((start) => [start, [start]]));
  for (const cell of strip) {
    if (cell.opens) continue;
    const left = stacks.filter((stack) => edge(stack).left <= cell.left + half).at(-1) ?? stacks[0]!;
    const under = beside(edge(left), cell) > 0;
    const above = left.filter((start) => middle(start) <= middle(cell)).sort((a, b) => a.top - b.top);
    const nearest = [...left].sort(
      (a, b) => Math.abs(middle(a) - middle(cell)) - Math.abs(middle(b) - middle(cell)),
    )[0]!;
    owned.get(under ? (above.at(-1) ?? nearest) : nearest)!.push(cell);
  }
  return stacks.flatMap((stack) =>
    stack.sort((a, b) => a.top - b.top).map((start) => row(owned.get(start)!, true)),
  );
}

/**
 * The rows of these lines. Two lists side by side are read one after the other: where entries of one kind stand
 * over each other in two places, the page is cut between them, down every stretch that no line crosses and that
 * holds two of each, or one of each with lines of its own under it. A table's other columns open nothing, so its
 * rows stay whole.
 */
function rowsOf(cells: readonly Cell[]): PageRow[] {
  if (!cells.length) return [];
  const level = strips(cells);
  const half = median(cells.map(height)) / 2;
  const stacks = columns(cells.filter((cell) => cell.opens));
  for (const stack of stacks.slice(1)) {
    const cut = edge(stack).left;
    const kinds = new Set(stack.map((cell) => cell.opens));
    const crosses = (strip: readonly Cell[]) =>
      strip.some((cell) => cell.left < cut - half && cell.right > cut + half);
    /**
     * Whether both sides hold two entries of a kind this stack has, or one each with a line of its own under
     * it: two cards side by side. One entry beside a cell with nothing under it is a table's row.
     */
    const twoLists = (part: readonly Cell[]) =>
      [...kinds].some((kind) =>
        [(cell: Cell) => cell.right <= cut + half, (cell: Cell) => cell.left >= cut - half].every((side) => {
          const entries = part.filter((cell) => cell.opens === kind && side(cell));
          const under = (entry: Cell) =>
            part.some((cell) => !cell.opens && side(cell) && cell.top >= entry.bottom - half);
          return entries.length >= 2 || (entries.length === 1 && under(entries[0]!));
        }),
      );
    // Stretches of strips that nothing crosses, and the strips between them.
    const parts: Cell[][] = [];
    let open = false;
    for (const strip of level) {
      if (crosses(strip) || !open) parts.push([...strip]);
      else parts.at(-1)!.push(...strip);
      open = !crosses(strip);
    }
    if (!parts.some(twoLists)) continue;
    return parts.flatMap((part) =>
      twoLists(part)
        ? [
            ...rowsOf(part.filter((cell) => (cell.left + cell.right) / 2 < cut)),
            ...rowsOf(part.filter((cell) => (cell.left + cell.right) / 2 >= cut)),
          ]
        : rowsOf(part),
    );
  }
  return level.flatMap(apart);
}

/**
 * A page's rows in reading order. Lines with places are grouped by where they stand, whatever order they came
 * in, pages one under the other; lines without are a row each, a tab parting cells. `opens`: what a line starts,
 * for a page that holds entries; without it, only what stands level is a row. `flat`: the lines are a file's
 * own text; where their own left edge proves the page stands as printed, no lean is looked for in where they
 * stand: there a value in large type beside a small name, each card down the page, would pass for one.
 */
export function pageRows(text: Pick<ScanText, "lines">, opens: Opens = () => false, flat = false): PageRow[] {
  const lines = text.lines.filter((line) => line.text.trim());
  if (!lines.length) return [];
  return rowsOf(lines.every((line) => line.box) ? straightPages(lines, opens, flat) : typed(lines, opens));
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/** One entry's rows, or a row that is no entry's: a heading, a footer, what stands before the first. */
export type PagePart = { entry: PageRow[] } | { other: PageRow };

/** A row this far under the one before, in its own heights, is no part of it. */
const FAR = 2.5;
/** A space between rows this much more than the next largest, in a row's heights, parts two entries. */
const CLEARLY = 0.4;

/**
 * The rows cut into entries. A row that `starts` one opens it. The rows between two entries are the upper one's
 * wrapped lines, unless a clear space shows otherwise: then those under the space belong below, to the entry
 * when they stand beside its first line (a table's cell set in the middle of a tall row) and to none when
 * over it (a heading). `alone`: a row that is no entry's whatever stands round it.
 */
export function pageEntries(
  rows: readonly PageRow[],
  starts: (row: PageRow) => boolean,
  alone: (row: PageRow) => boolean = () => false,
  /** A row that ends what stands over it (a page's foot): what follows joins no entry above. */
  closes: (row: PageRow) => boolean = () => false,
): PagePart[] {
  const parts: PagePart[] = [];
  const tall = median(rows.map((one) => height(one.place))) || 1;
  let entry: PageRow[] | null = null;
  let between: PageRow[] = [];

  /** Sorts the rows between the entry above and `next`, and answers those that are `next`'s. */
  const settle = (next: PageRow | null): PageRow[] => {
    // The entry's lowest row: a line that stood before its first one is among its rows too.
    const foot = entry?.reduce((low, one) => (one.place.bottom > low.place.bottom ? one : low));
    const run = [...(foot ? [foot] : []), ...between, ...(next ? [next] : [])];
    // The space under each of the run's rows; a row higher up than the one before is another column's or page's.
    const spaces = run.slice(1).map((one, i) => {
      const above = run[i]!.place;
      return one.place.top < above.top - tall / 2 ? Infinity : one.place.top - above.bottom;
    });
    // `spaces[i + off - 1]` is the space over `between[i]`.
    const off = entry ? 1 : 0;
    const far = spaces.flatMap((space, i) => (space > FAR * tall ? [i] : []));
    const sorted = [...spaces].sort((a, b) => b - a);
    const clear =
      !far.length && sorted.length > 1 && sorted[0]! - sorted[1]! >= CLEARLY * tall
        ? spaces.indexOf(sorted[0]!)
        : -1;
    // The rows before `above` are the entry's wrapped lines; those from `below` on stand with `next`.
    const cut = far.length ? [far[0]!, far.at(-1)!] : clear >= 0 ? [clear, clear] : null;
    const above = !entry ? 0 : cut ? cut[0]! - off + 1 : between.length;
    const below = !next || !cut ? between.length : cut[1]! - off + 1;
    const first = next?.places[0];
    const mine: PageRow[] = [];
    const pageOf = (row: PageRow | undefined) => row?.cells[0]?.page ?? 0;
    /** The entry above stands on an earlier page than this row. */
    const turned = (row: PageRow) => entry !== null && pageOf(entry[0]) !== pageOf(row);
    let closed = false;
    between.forEach((one, i) => {
      closed ||= closes(one);
      if (alone(one)) parts.push({ other: one });
      else if (i < above && !closed) entry!.push(one);
      // Never across a page's end: what stands first on a page, beside its first entry, may be the end of the
      // last page's entry ("for 7 days" under a medicine the page cut).
      else if (i >= below && first && one.place.left >= first.right - tall / 4 && !turned(one))
        mine.push(one);
      else parts.push({ other: one });
    });
    between = [];
    return mine;
  };

  for (const one of rows) {
    if (!starts(one)) {
      between.push(one);
      continue;
    }
    const mine = settle(one);
    entry = [one, ...mine];
    parts.push({ entry });
  }
  settle(null);
  return parts;
}
