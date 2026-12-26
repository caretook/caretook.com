import { drugNames, matchDrug, medicationTarget, nearestDrugs } from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { describe, expect, it } from "vitest";
import { liveReading, READ_EVERY_MS } from "./liveReading";

const NAMES = drugNames(["Lisinopril", "Zestril", "Metformin"]);
// The careful way, as each reading here is (`liveReading(…, false)`).
const target = medicationTarget({
  fillFirst: false,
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
    box: { x: 10, y: 20 * from, width: 10 * text.length, height: 20 * tall },
  }));
  const reading = liveReading(target.knowsWord, false);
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
    const reading = liveReading(target.knowsWord, false);
    let at = 0;
    const hold = (items: Moment, ms: number) => {
      const lines = items.map(({ id, rows: held, from = 0 }) => ({
        id,
        text: held.join("\n"),
        // As wide as its words: rows that all ended at one place would be cut there.
        box: {
          x: 10,
          y: 20 * from,
          width: 10 * Math.max(...held.map((row) => row.length)),
          height: 20 * held.length,
        },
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
    const reading = liveReading(target.knowsWord, false);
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
    const { values, unsure } = reading.final();
    expect(values).toMatchObject(LABEL.fields);
    // The name was shown as read while its row was still a part of one.
    expect(unsure.filter((key) => key !== "nameRead")).toEqual([]);
  });
});

describe("a label held still with a side of it out of view", () => {
  /** Every row from its `from`th letter to its `to`th, as a bottle's side or the camera's frame cuts them. */
  const held = (from: number, to: number) => {
    const reading = liveReading(target.knowsWord, false);
    const lines = LABEL.lines.flatMap(({ text }, i) => {
      const seen = text.slice(from, to).trim();
      const at = text.indexOf(seen, from);
      return seen
        ? [{ text: seen, box: { x: 10 * (at - from), y: 26 * i, width: 10 * seen.length, height: 20 } }]
        : [];
    });
    reading.see({ lines, barcodes: [] }, 0);
    for (let i = 1; i <= 15; i++) reading.read(target, i * READ_EVERY_MS);
    return reading.final().values;
  };

  it("reads nothing from a row cut at the right, only the rows that end before the cut", () => {
    // "TAKE 1 TABLET B", "ONCE DAILY IN T", "LISINOPRIL 10 M", "DATE FILLED: 12": none of them is a value.
    expect(held(0, 15)).toEqual({
      rxNumber: "6104427",
      type: "prescription",
      quantity: "30",
      refillsLeft: "2",
    });
  });

  it("reads nothing from a row cut at the left: a strength, a count or a date may have lost its start", () => {
    // "0 MG TABLET", "0", "2/04/2026". The form's word is whole.
    expect(held(12, 99)).toEqual({ form: "tablet" });
  });

  it("reads it all when all of it is in view", () => {
    expect(held(0, 99)).toMatchObject(LABEL.fields);
  });
});

describe("a misread number", () => {
  /** The label's rows shown in turn, tilted by some degrees, each for its milliseconds; then Done. */
  const show = (...moments: [rows: string[], ms: number, degrees?: number][]) => {
    const reading = liveReading(target.knowsWord, false);
    let at = 0;
    for (const [rows, ms, degrees = 0] of moments) {
      const tilt = (degrees * Math.PI) / 180;
      const lines = rows.map((text, i) => {
        const [x, y, width] = [10 + text.length * 5, 20 + 26 * i, text.length * 10];
        const middle = [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
        const box = { x: middle[0]! - width / 2, y: middle[1]! - 10, width, height: 20 };
        return { id: `${i}`, text, box, tilt };
      });
      reading.see({ lines, barcodes: [] }, at);
      for (const end = at + ms; at < end;) reading.read(target, (at += READ_EVERY_MS));
    }
    return reading.final();
  };

  it("never ends with a strength or a dose that lost its mark, whichever was seen first or longer", () => {
    const label = (strength: string, dose: string) => [
      `LISINOPRIL ${strength} TABLET`,
      `TAKE ${dose} TABLET DAILY`,
    ];
    const [right, wrong] = [label("2.5 MG", "1/2"), label("25 MG", "12")];
    for (const moments of [
      [
        [right, 2000],
        [wrong, 800],
      ],
      [
        [wrong, 2000],
        [right, 800],
      ],
      [
        [wrong, 800],
        [right, 4000],
      ],
    ] as [string[], number][][]) {
      const { values, unsure } = show(...moments);
      expect(values.strength).toBeUndefined();
      expect(values.directions).toBeUndefined();
      expect(unsure).toEqual(expect.arrayContaining(["strength", "directions"]));
    }
    expect(show([right, 2000]).values).toMatchObject({
      strength: "2.5 mg",
      directions: "TAKE 1/2 TABLET DAILY",
    });
  });

  it("reads a tilted label's rows in their order", () => {
    const rows = [
      "LISINOPRIL 10 MG TABLET",
      "TAKE 1 TABLET BY MOUTH TWICE DAILY",
      "FOR 5 DAYS",
      "REFILLS: 2",
    ];
    for (const degrees of [-15, -8, -3, 3, 8, 15])
      expect(show([rows, 2000, degrees]).values).toMatchObject({
        directions: "TAKE 1 TABLET BY MOUTH TWICE DAILY FOR 5 DAYS",
        refillsLeft: "2",
      });
  });
});

describe("filling first, a row at the edge of view", () => {
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    lookUpBarcode: () => null,
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  /** Rows held still, each from the left margin and as wide as said. */
  const held = (...rows: [text: string, width: number][]) => {
    const reading = liveReading(filling.knowsWord);
    const lines = rows.map(([text, width], i) => ({ text, box: { x: 10, y: 30 * i, width, height: 20 } }));
    reading.see({ lines, barcodes: [] }, 0);
    for (let i = 1; i <= 6; i++) reading.read(filling, i * READ_EVERY_MS);
    return reading.final();
  };

  it("fills a number that ends the row reaching the edge, and marks it for a turn", () => {
    const { values, doubt, cut } = held(
      ["LISINOPRIL 10 MG TABLET", 200],
      ["TAKE 1 TABLET DAILY", 180],
      ["RX 7741203", 300],
    );
    expect(values).toMatchObject({ name: "Lisinopril", strength: "10 mg", rxNumber: "7741203" });
    expect(doubt).toEqual(["rxNumber"]);
    expect(cut).toEqual(["rxNumber"]);
  });

  it("marks nothing of a row that ends short of the edge", () => {
    const { values, doubt } = held(
      ["LISINOPRIL 10 MG TABLET", 300],
      ["TAKE 1 TABLET DAILY", 180],
      ["RX 7741203", 120],
    );
    expect(values.rxNumber).toBe("7741203");
    expect(doubt).toBeUndefined();
  });
});

describe("a second bottle in view while the first is read", () => {
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    lookUpBarcode: () => null,
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  /** Each side held for so many readings; the reading at the end. */
  const held = (...sides: [string[], number][]) => {
    const reading = liveReading(filling.knowsWord);
    let at = 0;
    for (const [side, [rows, readings]] of sides.entries()) {
      const lines = rows.map((text, i) => ({
        id: `${side}-${i}`,
        text,
        box: { x: 10, y: 30 * i, width: 10 * text.length, height: 20 },
      }));
      reading.see({ lines, barcodes: [] }, at);
      for (let i = 0; i < readings; i++) reading.read(filling, (at += READ_EVERY_MS));
    }
    return reading.final();
  };
  const FRONT = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY"];

  // The first one's words, seen longer, win what is gathered: only what is in view alone tells (B-4040).
  it("puts a doubt on what it says otherwise, though it fills what the first lacked", () => {
    const { values, doubt } = held([FRONT, 8], [["LISINOPRIL 20 MG TABLET", "REFILLS: 5", "RX# 9988776"], 3]);
    expect(values).toMatchObject({ strength: "10 mg", refillsLeft: "5", rxNumber: "9988776" });
    expect(doubt).toContain("strength");
  });

  it("keeps the doubt however long the second is held, and through the first come back", () => {
    const second: [string[], number] = [["LISINOPRIL 20 MG TABLET", "REFILLS: 5", "RX# 9988776"], 40];
    expect(held([FRONT, 8], second).doubt).toContain("strength");
    // What the second filled is still in the record.
    expect(held([FRONT, 8], second, [FRONT, 40]).doubt).toContain("strength");
  });

  it("keeps it for one whose strength is out of view now and then", () => {
    const second = ["RX# 9988776", "REFILLS: 5", "QTY: 30"];
    const flickers = Array.from({ length: 12 }, (_, i): [string[], number] => [
      i % 3 === 2 ? second : ["LISINOPRIL 20 MG TABLET", ...second],
      1,
    ]);
    expect(held([FRONT, 8], ...flickers).doubt).toContain("strength");
  });

  it("tells another medicine by its name, though its strength is never read", () => {
    const { doubt } = held(
      [FRONT, 8],
      [["METFORMIN", "TAKE 1 TABLET TWICE DAILY", "RX# 9988776", "REFILLS: 5"], 6],
    );
    expect(doubt).toContain("name");
  });

  it("is a misreading, and no doubt, where all that was read was seen with the right value too", () => {
    const misread = [FRONT[0]!.replace("10", "70"), FRONT[1]!];
    const back: [string[], number] = [["RX# 7741203", "REFILLS: 5", "QTY: 30"], 15];
    // At the start, in the middle, and with fields coming in after it.
    expect(held([misread, 1], [FRONT, 20], back, [FRONT, 60]).doubt ?? []).not.toContain("strength");
    expect(held([FRONT, 8], [misread, 3], [FRONT, 2], back, [FRONT, 60]).doubt ?? []).not.toContain(
      "strength",
    );
    expect(held([FRONT, 8], [misread, 3], [FRONT, 2], [[...FRONT, ...back[0]], 80]).doubt ?? []).toEqual([]);
  });

  it("is no second bottle that a small note names the brand", () => {
    const { doubt } = held([FRONT, 8], [["ZESTRIL", "RX# 7741203", "REFILLS: 5", "QTY: 30"], 8]);
    expect(doubt ?? []).not.toContain("name");
  });

  it("asks a store's own box for no refills, and a package with a pharmacy's label on it for them", () => {
    const box = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", "DRUG FACTS"];
    const absent = (...more: string[]) => {
      const reading = liveReading(filling.knowsWord);
      const lines = [...box, ...more].map((text, i) => ({
        id: `r${i}`,
        text,
        box: { x: 10, y: 30 * i, width: 10 * text.length, height: 20 },
      }));
      reading.see({ lines, barcodes: [] }, 0);
      return reading.read(filling, READ_EVERY_MS).absent;
    };
    expect(absent("DISTRIBUTED BY: MAPLE EXAMPLE PHARMACY")).toEqual(["refillsLeft", "rxNumber"]);
    expect(absent("RX# 7741203")).toBeUndefined();
  });

  it("tells one medicine's two bottles by their numbers", () => {
    const { doubt } = held([[...FRONT, "RX# 7741203"], 8], [["RX# 9988776", "REFILLS: 5", "QTY: 30"], 3]);
    expect(doubt).toContain("rxNumber");
  });

  it("is nothing of the same bottle's other side", () => {
    const { doubt } = held([FRONT, 8], [["RX# 7741203", "REFILLS: 5", "LISINOPRIL 10 MG TABLET"], 8]);
    expect(doubt ?? []).not.toContain("strength");
    expect(doubt ?? []).not.toContain("name");
  });
});
