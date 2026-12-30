import type { PagePlace, PageRow } from "./pageRows";

// A table's columns, found from its header row: which heading stands where, so that a cell further down can be
// asked which column it is in. A heading nobody knows is a column all the same: what stands under it is its own,
// and no neighbour's.

/** The headings a table may have: a kind, and what names it once the cell is folded (`foldHead`). */
export type Heads<Kind extends string> = readonly (readonly [Kind, Pick<RegExp, "test">])[];

/** One column of a table. `kind`: what its heading names, or nothing for a heading nobody knows. */
export type PageColumn<Kind extends string> = { place: PagePlace; kind: Kind | undefined; head: string };

/** A heading as compared: lower case, no accents, marks made spaces. */
export const foldHead = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A heading is a few words, never a sentence. */
const HEAD_WORDS = 5;

/**
 * The columns a header row names, left to right, or null for a row that is no header: one with fewer than two
 * headings known, with more unknown than known, with a cell too long to be a heading, or that `is` refuses
 * (a table needs its own columns: a name and a value).
 */
export function columnsOf<Kind extends string>(
  row: PageRow,
  heads: Heads<Kind>,
  is: (kinds: readonly Kind[]) => boolean = () => true,
): PageColumn<Kind>[] | null {
  if (row.cells.length < 2) return null;
  const columns = row.cells.map((cell, i) => {
    const said = foldHead(cell.text);
    return { place: row.places[i]!, kind: heads.find(([, pattern]) => pattern.test(said))?.[0], head: said };
  });
  if (columns.some(({ head }) => head.split(" ").length > HEAD_WORDS)) return null;
  const known = columns.flatMap(({ kind }) => (kind ? [kind] : []));
  if (known.length < 2 || known.length * 2 < columns.length || !is(known)) return null;
  return columns.sort((a, b) => a.place.left - b.place.left);
}

/** The most of a cell that may stand under a neighbouring heading and count for nothing, in the page's units. */
const SLIVER = 6;

/** Where a cell stands among the columns. `across`: it stands under more than one heading. */
export type ColumnAt<Kind extends string> = { column: PageColumn<Kind>; across?: true };

/**
 * The column a cell stands in: the one heading it stands under; under several, a short cell's is the one it
 * shares most with (`across` when a third of it is under another), a long cell's the one its left edge is in
 * (said as `across`); under none, the nearest.
 */
export function columnAt<Kind extends string>(
  columns: readonly PageColumn<Kind>[],
  place: PagePlace,
): ColumnAt<Kind> | null {
  if (!columns.length) return null;
  const apart = ({ place: head }: PageColumn<Kind>) =>
    Math.max(head.left, place.left) - Math.min(head.right, place.right);
  const wide = place.right - place.left;
  // A sliver under a neighbour's edge is no standing under it: a photo shifts a row a little.
  const sliver = (column: PageColumn<Kind>) =>
    Math.min(SLIVER, 0.2 * Math.min(wide, column.place.right - column.place.left));
  const touching = columns.filter((column) => apart(column) < 0);
  const real = touching.filter((column) => -apart(column) >= sliver(column));
  const under = real.length ? real : touching;
  if (under.length === 1) return { column: under[0]! };
  if (under.length > 1) {
    // A cell no wider than its heading stands under the one it shares most with: on a photo a short value
    // slips a little under its neighbour's edge. Only a real share of it under another leaves it in doubt.
    const [most, next] = [...under].sort((a, b) => apart(a) - apart(b));
    if (wide <= most!.place.right - most!.place.left)
      return { column: most!, ...(-apart(next!) * 3 >= wide && { across: true as const }) };
    const starts = columns.filter((column) => column.place.left <= place.left).at(-1) ?? under[0]!;
    return { column: starts, across: true };
  }
  return { column: [...columns].sort((a, b) => apart(a) - apart(b) || a.place.left - b.place.left)[0]! };
}
