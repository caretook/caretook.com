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

describe("a bottle turned", () => {
  const rows = LABEL.lines.map((line) => line.text);
  const [front, back] = [rows.slice(0, 7), rows.slice(7)];
  const { type: _type, pharmacyName: _pharmacyName, ...read } = LABEL.fields;
  type Moment = { id: string; rows: string[]; from?: number }[];
  /** Each moment held for its milliseconds, then nothing in view, then Done. */
  const turn = (...moments: [Moment, number][]) => {
    const reading = liveReading();
    let at = 0;
    const hold = (items: Moment, ms: number) => {
      const lines = items.map(({ id, rows: held, from = 0 }) => ({
        id,
        text: held.join("\n"),
        box: { x: 10, y: 20 * from, width: 300, height: 20 * held.length },
      }));
      reading.see({ lines, barcodes: [] }, at);
      for (const end = at + ms; at < end;) reading.read(target, (at += READ_EVERY_MS));
    };
    for (const [items, ms] of moments) hold(items, ms);
    hold([], 2000);
    return reading.final();
  };
  const apart = (held: string[], name: string) =>
    held.map((text, i) => ({ id: `${name}${i}`, rows: [text], from: i }));

  it("keeps the front's fields after it left the view, a row an item", () => {
    const { values, unsure } = turn([apart(front, "f"), 1500], [apart(back, "b"), 3000]);
    expect(values).toMatchObject(read);
    expect(unsure).toEqual([]);
  });

  it("keeps them when one item holds each side", () => {
    const { values, unsure } = turn([[{ id: "f", rows: front }], 1500], [[{ id: "b", rows: back }], 3000]);
    expect(values).toMatchObject(read);
    expect(unsure).toEqual([]);
  });

  it("keeps them when one item goes from the front's rows to the back's", () => {
    const { values, unsure } = turn([[{ id: "a", rows: front }], 1500], [[{ id: "a", rows: back }], 3000]);
    expect(values).toMatchObject(read);
    expect(unsure).toEqual([]);
  });

  it("keeps them when one item's rows slide past, a few at a time", () => {
    const slide = Array.from({ length: rows.length - 4 }, (_, i): [Moment, number] => [
      [{ id: "a", rows: rows.slice(i, i + 5) }],
      800,
    ]);
    const { values, unsure } = turn(...slide);
    expect(values).toMatchObject(read);
    expect(unsure).toEqual([]);
  });

  it("joins every row as it slides past sideways, some words in view at a time", () => {
    const reading = liveReading();
    const wide = Math.max(...rows.map((row) => row.length));
    const seen = Math.round(wide * 0.6);
    let at = 0;
    for (let from = 0; from <= wide - seen; from += 0.5) {
      const lines = rows.flatMap((row, i) => {
        const words = [...row.matchAll(/\S+/g)].filter(
          ({ index, 0: word }) => index >= from && index + word.length <= from + seen,
        );
        const [first, last] = [words[0], words.at(-1)];
        if (!first || !last) return [];
        const text = words.map(([word]) => word).join(" ");
        const box = { x: (first.index - from) * 10, y: i * 26, width: text.length * 10, height: 20 };
        return [{ text, box }];
      });
      for (let i = 0; i < 2; i++) {
        reading.see({ lines, barcodes: [] }, at);
        reading.read(target, (at += 100));
      }
      // The first moment is longer: the person starts to turn.
      if (!from) for (let i = 0; i < 5; i++) reading.read(target, (at += READ_EVERY_MS));
    }
    for (let i = 0; i < 5; i++) reading.read(target, (at += READ_EVERY_MS));
    expect(reading.final()).toMatchObject({ values: LABEL.fields, unsure: [] });
  });
});
