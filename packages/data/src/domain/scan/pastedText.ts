import type { ScanText } from "./scanText";

/** The most pasted text that is read: a long page's worth, several times over. */
export const PASTED_MAX = 20_000;

/** A list's mark before its words: a dot, a dash, a star. Never a number, which may be a strength's. */
const BULLET = /^\s*(?:[•·▪◦●○■□‣⁃*–—-])\s+/u;

/**
 * Pasted text as a scan's: a line each, without a place, a tab still parting a table's cells. Empty lines and
 * list marks go. Past `PASTED_MAX` characters it ends at the last whole line that fits: half a line would read
 * as another medicine or strength. `cut`: words were left out there.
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
    const text = raw.replace(BULLET, "").replace(/^ +| +$/g, "");
    if (text.trim()) lines.push({ text });
  }
  return { lines, barcodes: [], cut };
}
