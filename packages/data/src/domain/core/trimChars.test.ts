import { describe, expect, it } from "vitest";

import { emailKey } from "../../db/schema/auth/emailKey";
import { trimEndChars, trimStartChars } from "./trimChars";

// The patterns these trims replaced (B-3070): the results must stay the same for every input.
const EDGE_SPACE = /^[ \t\n\r]+|[ \t\n\r]+$/g;
const SPACE = " \t\n\r";

/** Every string of up to `max` of `parts`. */
const strings = (parts: readonly string[], max: number): string[] => {
  let last = [""];
  const all = [""];
  for (let n = 0; n < max; n++) {
    last = last.flatMap((s) => parts.map((part) => s + part));
    all.push(...last);
  }
  return all;
};

describe("trimStartChars and trimEndChars", () => {
  it("trim an address's ends as the old pattern did, other whitespace left in", () => {
    // Trimmed: space, tab, newline, return. Not: vertical tab, form feed, no-break space, the BOM, line separator.
    const parts = [" ", "\t", "\n", "\r", "\v", "\f", "\u00a0", "\ufeff", "\u2028", "a"];
    const differs = strings(parts, 4).filter(
      (s) => trimEndChars(trimStartChars(s, SPACE), SPACE) !== s.replace(EDGE_SPACE, ""),
    );
    expect(differs).toEqual([]);
  });

  it("trim closing punctuation as the old patterns did", () => {
    const cases = [
      [".!?", /[.!?]+$/],
      [`)"'”’].,!?:;`, /[)"'”’\].,!?:;]+$/],
    ] as const;
    const parts = [".", "!", "?", ")", "]", "”", "’", ";", "\\", "[", "\n", "😀", "a"];
    for (const [chars, pattern] of cases)
      expect(strings(parts, 3).filter((s) => trimEndChars(s, chars) !== s.replace(pattern, ""))).toEqual([]);
  });

  it("key an inbox by the trimmed address", () => {
    const rest = ["\u00a0", "\v", "\ufeff"];
    expect(emailKey(" \t\r\n Rosa.Lind+care@Gmail.com \n\t")).toBe("rosalind@gmail.com");
    expect(emailKey(" \n\r\t ")).toBe("");
    for (const ch of rest) expect(emailKey(` rosa@example.com${ch} `)).toBe(`rosa@example.com${ch}`);
  });
});
