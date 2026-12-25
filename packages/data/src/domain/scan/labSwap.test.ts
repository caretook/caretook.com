import { appendFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SwapCount, SwapKind } from "./labSwap";
import { readLabReport } from "./labRules";
import { LAB_PAGES } from "./labScore";
import { compareSwap, NO_SWAPS, swapPage } from "./labSwap";
import { level } from "./scanText";

// The measure of the rules: a page said in other words, in words nobody knows, or with its columns moved
// reads the same, or asks. `LAB_SWAP=<file>` writes each kind's totals and every fault there.

const read = (lines: Parameters<typeof level>[0]) => readLabReport({ lines: level(lines), barcodes: [] });
const KINDS: readonly (readonly [SwapKind, number])[] = [
  ["words", 0],
  ["words", 1],
  ["words", 2],
  ["unknown", 0],
  ["columns", 0],
  ["reversed", 0],
];

function swapAll() {
  const totals = new Map<SwapKind, SwapCount & { pages: number }>();
  const faults: string[] = [];
  const lost: string[] = [];
  for (const page of LAB_PAGES) {
    const before = read(page.lines);
    for (const [kind, turn] of KINDS) {
      const { lines, swapped } = swapPage(page, kind, turn);
      if (!swapped) continue;
      const got = compareSwap(before, read(lines));
      const total = totals.get(kind) ?? { ...NO_SWAPS, pages: 0 };
      for (const key of Object.keys(NO_SWAPS) as (keyof SwapCount)[]) total[key] += got[key];
      total.pages++;
      totals.set(kind, total);
      faults.push(...got.faults.map((fault) => `${page.id} ${kind}${turn || ""}: ${fault}`));
      if (got.lost || got.askedAnew || got.changedAsked)
        lost.push(
          `${page.id} ${kind}${turn || ""}: lost ${got.lost}, asked anew ${got.askedAnew}, changed and asked ${got.changedAsked}`,
        );
    }
  }
  return { totals, faults, lost };
}

describe("the swap test: a label only helps", () => {
  const { totals, faults, lost } = swapAll();
  const out = process.env.LAB_SWAP;
  if (out) {
    writeFileSync(out, "");
    for (const [kind, total] of totals) appendFileSync(out, `${kind}: ${JSON.stringify(total)}\n`);
    appendFileSync(out, `\nFAULTS (${faults.length})\n${faults.join("\n")}\n\nBY PAGE\n${lost.join("\n")}\n`);
  }

  it("every kind of swap finds pages to swap", () => {
    for (const kind of ["words", "unknown", "columns", "reversed"] as const)
      expect(totals.get(kind)?.pages ?? 0, kind).toBeGreaterThan(5);
  });

  /** The most rows that change and still open ticked, a kind: to go down to nought, never up. */
  const MOST: Record<SwapKind, number> = { words: 4, unknown: 0, columns: 0, reversed: 0 };
  it("no more rows change and still open ticked than before", () => {
    for (const [kind, total] of totals)
      expect(total.changedTicked + total.inventedTicked, kind).toBeLessThanOrEqual(MOST[kind]);
  });
});
