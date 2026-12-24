import { describe, expect, it } from "vitest";
import { SCAN_LABELS, SHOWN_LABELS } from "./labels.fixture";
import { PRINT_CODE_PREFIX, PRINT_LABELS, printCode, printLabel } from "./printLabels.fixture";

describe("the print labels", () => {
  it("are made-up labels: every one the check shows, and the two that wrap", () => {
    for (const label of PRINT_LABELS) expect(SCAN_LABELS).toContain(label);
    expect(PRINT_LABELS.map(({ id }) => id)).toEqual(
      expect.arrayContaining([...SHOWN_LABELS.map(({ id }) => id), "Hyphen", "UnitBelow"]),
    );
  });

  it("each have a code of their own that leads back to them", () => {
    const codes = PRINT_LABELS.map(printCode);
    expect(new Set(codes).size).toBe(PRINT_LABELS.length);
    for (const label of PRINT_LABELS) expect(printLabel(printCode(label))).toBe(label);
    expect(printLabel(`${PRINT_CODE_PREFIX}99`)).toBeNull();
    expect(printLabel("0300450449100")).toBeNull();
  });

  it("keep the codes sheets were printed with", () => {
    const code = (id: string) => printCode(SCAN_LABELS.find((label) => label.id === id)!);
    expect([code("A"), code("OtherWords"), code("Hyphen"), code("UnitBelow")]).toEqual([
      "CTK-01",
      "CTK-08",
      "CTK-09",
      "CTK-10",
    ]);
  });
});
