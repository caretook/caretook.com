import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PLAIN_CODE_ALPHABET } from "../core/plainCode";
import { newSheetCode } from "./sheetCode";

describe("newSheetCode", () => {
  it("is 8 characters of the alphabet, every one of them drawn", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const code = newSheetCode(randomBytes);
      expect(code).toHaveLength(8);
      for (const ch of code) seen.add(ch);
    }
    expect([...seen].sort().join("")).toBe(PLAIN_CODE_ALPHABET);
  });
});
