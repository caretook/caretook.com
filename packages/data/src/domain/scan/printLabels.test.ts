import { describe, expect, it } from "vitest";
import { SCAN_LABELS } from "./labels.fixture";
import { PRINT_CODE_PREFIX, PRINT_LABELS, printCode, printLabel } from "./printLabels.fixture";

describe("the print labels", () => {
  it("are made-up labels, the two that wrap among them", () => {
    for (const label of PRINT_LABELS) expect(SCAN_LABELS).toContain(label);
    expect(PRINT_LABELS.map(({ id }) => id)).toEqual(expect.arrayContaining(["Hyphen", "UnitBelow"]));
  });

  it("each have a code of their own that leads back to them", () => {
    const codes = PRINT_LABELS.map(printCode);
    expect(new Set(codes).size).toBe(PRINT_LABELS.length);
    for (const label of PRINT_LABELS) expect(printLabel(printCode(label))).toBe(label);
    expect(printLabel(`${PRINT_CODE_PREFIX}Nothing`)).toBeNull();
    expect(printLabel("0300450449100")).toBeNull();
  });
});
