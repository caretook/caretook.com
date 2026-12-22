import { describe, expect, it } from "vitest";

import { overLimits, stalls, summary } from "../browser-checks/tap-table.mjs";

const back = (settled) =>
  summary(
    "back from a provider",
    settled.map((ms) => ({ response: 17, settled: ms, gap: 26, marks: {}, wanted: [] })),
  );

describe("stalls", () => {
  it("names a tap one run of which stalled, though its median keeps the limits", () => {
    const row = back([45, 46, 44, 1046, 45, 47, 43]);
    expect(overLimits(row)).toEqual([]);
    expect(stalls([row, back([45, 46, 90, 44, 45])])).toEqual([expect.stringContaining("1046")]);
  });
});
