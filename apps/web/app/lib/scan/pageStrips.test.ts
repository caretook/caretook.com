import type { ScanLine } from "@caretook/data/domain";

import { describe, expect, it, vi } from "vitest";
import { bandsOf, isSmallPrint, joinBands } from "./pageStrips";

const rows = (count: number, height: number, from = 0): ScanLine[] =>
  Array.from({ length: count }, (_, at) => ({
    text: `Row ${from + at}`,
    box: { x: 100, y: 40 + (from + at) * 50, width: 300, height },
  }));
const cut = {
  longer: 2000,
  scale: 1,
  bands: [0, 1].map((at) => ({ data: `band ${at}`, top: at * 900, height: 1100 })),
};

describe("a page's small print, read again in bands", () => {
  it("cuts two bands that share a fifth, covering the picture", () => {
    expect(bandsOf(3600)).toEqual([
      { top: 0, height: 2000 },
      { top: 1600, height: 2000 },
    ]);
  });

  it("knows a page by many lines or low ones, and leaves a label's large print alone", () => {
    expect(isSmallPrint(rows(30, 30), 2000)).toBe(true);
    expect(isSmallPrint(rows(10, 20), 2000)).toBe(true);
    expect(isSmallPrint(rows(13, 30), 2000)).toBe(false);
    expect(isSmallPrint(rows(4, 12), 2000)).toBe(false);
  });

  it("reads the bands one after the other and joins them by place", async () => {
    const read = vi.fn((data: string) => Promise.resolve(data === "band 0" ? rows(18, 20) : rows(4, 20, 2)));
    const joined = await joinBands(cut, rows(10, 20), read);
    expect(read.mock.calls).toEqual([["band 0"], ["band 1"]]);
    // The second band stands 900 down: its rows are put back there.
    expect(joined?.map(({ box }) => box?.y).slice(-4)).toEqual([1040, 1090, 1140, 1190]);
    // The bands were drawn twice as large as the picture kept: their lines are placed in that picture.
    const kept = await joinBands({ ...cut, scale: 0.5 }, rows(10, 20), read);
    expect(kept?.at(-1)?.box).toEqual({ x: 50, y: 595, width: 150, height: 10 });
  });

  it("lets the first reading stand for a label, a picture cut into nothing, a band unread, or bands that saw less", async () => {
    const read = vi.fn(() => Promise.resolve<ScanLine[] | null>(rows(3, 20)));
    expect(await joinBands(cut, rows(13, 30), read)).toBeNull();
    expect(await joinBands({ longer: 2000, scale: 1, bands: [] }, rows(10, 20), read)).toBeNull();
    expect(await joinBands(null, rows(10, 20), read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(await joinBands(cut, rows(10, 20), read)).toBeNull();
    read.mockResolvedValueOnce(null);
    expect(await joinBands(cut, rows(10, 20), read)).toBeNull();
  });
});
