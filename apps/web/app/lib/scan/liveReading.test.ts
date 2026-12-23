import { drugNames, matchDrug, medicationTarget, nearestDrugs } from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { describe, expect, it } from "vitest";
import { liveReading, READ_EVERY_MS } from "./liveReading";

const NAMES = drugNames(["Lisinopril"]);
const target = medicationTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  lookUpBarcode: () => null,
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
const LABEL = SCAN_LABELS[0]!;

/** A label held still, its three large rows (5 to 7) one item, joined by `seam`: an iPhone's scanner did that. */
const readHeld = (seam: string) => {
  const rows = LABEL.lines.map((line) => line.text);
  const items = [
    ...rows.slice(0, 4).map((text, i) => ({ text, from: i, rows: 1 })),
    { text: rows.slice(4, 7).join(seam), from: 4, rows: 3 },
    ...rows.slice(7).map((text, i) => ({ text, from: i + 7, rows: 1 })),
  ];
  const lines = items.map(({ text, from, rows: tall }) => ({
    id: `i${from}`,
    text,
    box: { x: 10, y: 20 * from, width: 300, height: 20 * tall },
  }));
  const reading = liveReading();
  reading.see({ lines, barcodes: [] }, 0);
  for (let i = 1; i <= 10; i++) reading.read(target, i * READ_EVERY_MS);
  return reading.final();
};

describe("neighbouring rows in one item", () => {
  it("reads the label whole when the rows are parted", () => {
    const { values, unsure } = readHeld("\n");
    expect(values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
      directions: LABEL.fields.directions,
    });
    expect(unsure).toEqual([]);
  });

  it("leaves directions empty when they ran together, never with the medicine in them", () => {
    const { values, unsure } = readHeld(" ");
    expect(values.directions).toBeUndefined();
    expect(unsure).toContain("directions");
  });
});
