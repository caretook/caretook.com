import { expect, test } from "vitest";

import { spokenAsDigits } from "./quickEntrySpokenNumbers";

const read = (line: string, apart: (a: number, b: number) => boolean = () => false) => {
  const tokens = line.split(" ").map((raw) => ({ raw, w: raw.replace(/[,.]$/, "") }));
  const leads = (i: number) => /^(?:at|pulse|bp|over|weight)$/.test(tokens[i]!.w);
  return spokenAsDigits(tokens, { apart, leads })
    ?.tokens.map((token) => token.raw)
    .join(" ");
};

test("a number said in words is its digits", () => {
  expect(read("pulse seventy two")).toBe("pulse 72");
  expect(read("weight one hundred and forty two")).toBe("weight 142");
  expect(read("temp ninety nine point one")).toBe("temp 99.1");
  expect(read("bp one thirty over eighty five")).toBe("bp 130 over 85");
  expect(read("at seven thirty, slept")).toBe("at 730, slept");
  expect(read("at nine oh five")).toBe("at 905");
});

test("a count stays in words, and a small hour is said in halves only after its lead", () => {
  expect(read("gave two")).toBeUndefined();
  expect(read("at one thirty")).toBe("at 130");
  expect(read("gave one thirty")).toBe("gave one 30");
});

test("two things' numbers are never one", () => {
  expect(read("at eight ten minutes ago")).toBe("at 8 10 minutes ago");
  expect(read("seventy, two")).toBe("70, two");
  expect(read("seventy two", () => true)).toBe("70 two");
});
