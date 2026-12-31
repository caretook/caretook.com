import { describe, expect, it } from "vitest";

import { overLimits, stalls, summary } from "../browser-checks/tap-table.mjs";

const back = (settled) =>
  summary(
    "back from a contact",
    settled.map((ms) => ({ response: 17, settled: ms, gap: 26, marks: {}, wanted: [] })),
  );

describe("stalls", () => {
  it("counts a tap's stalled runs, though its median keeps the limits", () => {
    const row = back([45, 1040, 1050, 1046, 45, 44, 46]);
    expect(overLimits(row)).toEqual([]);
    expect(stalls([row, back([45, 46, 90, 44, 45])])).toEqual([expect.stringMatching(/3 of 7.*1050/)]);
  });

  it("counts them when most runs stalled", () => {
    expect(stalls([back([45, 1040, 1050, 1046, 1045, 44, 46])])).toEqual([
      expect.stringMatching(/4 of 7.*1050/),
    ]);
  });

  it("counts a mark's stalled runs, though every run settled in time", () => {
    const url = [269, 1200, 260, 275, undefined];
    const row = summary(
      "a filter",
      url.map((ms) => ({ response: 17, settled: 45, gap: 26, marks: { url: ms }, wanted: ["url"] })),
    );
    expect(stalls([row])).toEqual([expect.stringMatching(/url.*1 of 4.*1200/)]);
  });
});
