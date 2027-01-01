import type { ScanLine, ScanText } from "./scanText";

/** The most pasted text that is read: a long page's worth, several times over. */
export const PASTED_MAX = 20_000;

/**
 * The longest line the readers are given. Their rules look over a line again and again, so the time one takes grows
 * faster than its length: past this a paste of odd text could hold the phone for seconds. No printed line is near it.
 */
export const LINE_MAX = 1000;
/** More spaces or tabs in a row than this say nothing more: a wide gap is one long before. */
const GAP_MAX = 20;
const LONG_GAP = new RegExp(`(\\s{${GAP_MAX}})\\s+`, "gu");

/**
 * A line as the lines the readers take: its longest gaps shortened, and one past `LINE_MAX` broken, no word left
 * out. It breaks after a sentence or a comma where one ends in its later half, so a medicine keeps its strength;
 * else at its last space; else, with none, where the length ends.
 */
export function shortLines(line: string): string[] {
  let rest = line.replace(LONG_GAP, "$1");
  const parts: string[] = [];
  while (rest.length > LINE_MAX) {
    const most = rest.slice(0, LINE_MAX);
    const ends = [/[.;!?]\s/g, /,\s/g, /\s/g].map((mark) => [...most.matchAll(mark)].at(-1)?.index ?? -1);
    const at = ends.find((end) => end >= LINE_MAX / 2) ?? ends.at(-1)!;
    const cut = at > 0 ? at + 1 : LINE_MAX;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  return [...parts, rest].filter((part, i) => !i || part);
}

/**
 * A PDF's lines as the readers take them (`shortLines`). What a long one becomes stands one under another: beside
 * each other the parts would be one row again.
 */
export const shortRows = (lines: readonly ScanLine[]): ScanLine[] =>
  lines.flatMap((line) =>
    shortLines(line.text).map((text, i) =>
      i ? { ...line, id: undefined, text, ...(line.box && { box: under(line.box, i) }) } : { ...line, text },
    ),
  );
const under = (box: NonNullable<ScanLine["box"]>, by: number) => ({ ...box, y: box.y + by * box.height });

/** A list's mark before its words: a dot, a dash, a star. Never a number, which may be a strength's. */
const BULLET = /^\s*(?:[•·▪◦●○■□‣⁃*–—-])\s+/u;

/**
 * Pasted text as a scan's: a line each, without a place, a tab still parting a table's cells. Empty lines and
 * list marks go. Past `PASTED_MAX` characters it ends at the last whole line that fits: half a line would read
 * as another medicine or strength. A very long line is several (`shortLines`). `cut`: words were left out there.
 */
export function pastedText(pasted: string): ScanText & { cut: boolean } {
  const lines: { text: string }[] = [];
  let room = PASTED_MAX;
  let cut = false;
  for (const raw of pasted.split(/\r\n?|\n/)) {
    room -= raw.length + 1;
    if (room < -1) {
      // Words left out may say anything of the lines read ("stop taking both"): whoever reads this must know.
      cut ||= !!raw.trim();
      continue;
    }
    // A tab at a line's start or end is a table's empty cell, and stays to say so.
    const text = raw.replace(BULLET, "").replace(/^ +|(?<! ) +$/g, "");
    if (text.trim()) lines.push(...shortLines(text).map((part) => ({ text: part })));
  }
  return { lines, barcodes: [], cut };
}
