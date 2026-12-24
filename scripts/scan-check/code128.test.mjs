import { describe, expect, it } from "vitest";
import { code128, code128Svg, code128Symbols, QUIET } from "./code128.mjs";

describe("a Code 128 barcode", () => {
  it("is the start of set B, each character, the check symbol and the stop", () => {
    // C T K - A are 35 52 43 13 33; (104 + 35·1 + 52·2 + 43·3 + 13·4 + 33·5) mod 103 = 74.
    expect(code128Symbols("CTK-A")).toEqual([104, 35, 52, 43, 13, 33, 74, 106]);
    expect(code128("CTK-A").join("")).toBe(
      ["211214", "131321", "213311", "112331", "122132", "111323", "142211", "2331112"].join(""),
    );
  });

  it("gives every character of set B eleven modules of its own", () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    const drawn = all.map((character) => code128(character).slice(6, 12).join(""));
    expect(new Set(drawn).size).toBe(95);
    for (const one of drawn) expect([...one].reduce((sum, width) => sum + Number(width), 0)).toBe(11);
  });

  it("refuses a character outside set B, and nothing at all", () => {
    for (const value of ["CTK-é", "CTK\n", "CTK-😀", ""]) expect(() => code128(value)).toThrow();
  });

  it("is drawn with a quiet zone on each side, bars only where bars are", () => {
    const svg = code128Svg("CTK-A", 30);
    const modules = code128("CTK-A").reduce((sum, width) => sum + width, 0);
    expect(svg).toContain(`viewBox="0 0 ${modules + 2 * QUIET} 30"`);
    expect(svg.match(/<rect x=/g)).toHaveLength(code128("CTK-A").length / 2 + 0.5);
    expect(svg).toContain(`<rect x="${QUIET}" y="0" width="2"`);
  });
});
