import type { ScannedField } from "@caretook/data/domain";

import { drugNames, matchDrug, medicationTarget, nearestDrugs } from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { describe, expect, it } from "vitest";
import { liveReading, READ_EVERY_MS } from "./liveReading";

const NAMES = drugNames(["Lisinopril"]);
// The careful way, as each reading here is (`liveReading(…, false)`).
const target = medicationTarget({
  fillFirst: false,
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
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

describe("a package that says it is sold over the counter", () => {
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  const absent = (...more: string[]) => {
    const reading = liveReading(filling.knowsWord);
    const rows = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", "DRUG FACTS", ...more];
    const lines = rows.map((text, i) => ({
      id: `r${i}`,
      text,
      box: { x: 10, y: 30 * i, width: 10 * text.length, height: 20 },
    }));
    reading.see({ lines, barcodes: [] }, 0);
    return reading.read(filling, READ_EVERY_MS).absent;
  };

  it("is asked for no refills or number, a store's own box too, unless a pharmacy's label is on it", () => {
    expect(absent("DISTRIBUTED BY: MAPLE EXAMPLE PHARMACY")).toEqual(["refillsLeft", "rxNumber"]);
    expect(absent("RX# 7741203")).toBeUndefined();
  });
});

describe("what a view reads whole, over a longer look at less of it", () => {
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  type Placed = readonly [text: string, x?: number, width?: number];
  /** Views in turn, each row followed by its place in the list; the reading after each. */
  const readings = (...views: Placed[][]) => {
    const reading = liveReading(filling.knowsWord);
    return views.map((rows, i) => {
      const lines = rows.map(([text, x = 10, width = 10 * text.length], k) => ({
        id: `r${k}`,
        text,
        box: { x, y: 30 * k, width, height: 20 },
      }));
      reading.see({ lines, barcodes: [] }, i * READ_EVERY_MS);
      return reading.read(filling, (i + 1) * READ_EVERY_MS);
    });
  };
  const times = <T>(n: number, one: T) => Array.from({ length: n }, () => one);
  const PLAIN: Placed[] = [["LISINOPRIL"], ["10 MG TABLET"], ["TAKE 1 TABLET BY MOUTH DAILY"]];
  const WHOLE: Placed[] = [["LISINOPRIL"], ["ER 10 MG"], ["TAKE 1 TABLET BY MOUTH DAILY"]];

  it("keeps a release the row lost for longer than it showed it, sure once two views said it", () => {
    const last = readings(...times(8, PLAIN), ...times(2, WHOLE), ...times(8, PLAIN)).at(-1)!;
    expect(last.values.name).toBe("Lisinopril ER");
    expect(last.doubt ?? []).not.toContain("name");
  });

  it.each([1, 3, 8])("asks about one a single view said, the row without it seen %i times after", (after) => {
    const last = readings(...times(20, PLAIN), WHOLE, ...times(after, PLAIN)).at(-1)!;
    expect(last.values.name).toBe("Lisinopril ER");
    expect(last.doubt).toContain("name");
  });

  it.each(["Dr", "DR EXAMPLOR", "Dr EXAMPLOR", "EXAMPLOR ER"])(
    "asks about a name that stood clean before its row came into view whole, with %s",
    (end) => {
      const row = "LISINOPRIL 10 MG TABLET";
      const below: Placed[] = [["EXAMPLOR LABORATORIES"], ["DR PLACEHOLDER"], ["QTY: 30"]];
      const last = readings(
        ...times(10, [[row]] as Placed[]),
        ...times(10, [[`${row} ${end}`], ...below] as Placed[]),
      ).at(-1)!;
      expect(last.values.name).toBe("Lisinopril");
      expect(last.doubt).toContain("name");
    },
  );

  it("takes a doctor's title for no release", () => {
    const last = readings(...times(8, PLAIN), ...times(8, [...PLAIN, ["DR. A. PLACEHOLDER"] as const])).at(
      -1,
    )!;
    expect(last.values.name).toBe("Lisinopril");
  });

  it("ends the doubt of a strength cut at the edge once its row stands clear of it, its unit out of view", () => {
    const atEdge: Placed[] = [
      ["LISINOPRIL 10", 10, 300],
      ["MG TABLET", 10, 90],
      // A second row that ends there: with one alone, a number over its unit is a wrapped row's.
      ["RX 7741203", 10, 300],
    ];
    // The same row, a wider one under it now, and its unit gone.
    const clear: Placed[] = [
      ["LISINOPRIL 10", 10, 130],
      ["TAKE 1 TABLET DAILY", 10, 300],
    ];
    const [first, ...rest] = readings(...times(3, atEdge), ...times(3, clear));
    expect(first!.doubt).toContain("strength");
    expect(rest.at(-1)!.values.strength).toBe("10 mg");
    expect(rest.at(-1)!.doubt ?? []).not.toContain("strength");
  });
});

describe("a second bottle in view while the first is read", () => {
  const names = drugNames(["Lisinopril", "Zestril", "Metformin"]);
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  /** Each side held for so many readings, no row for none in view: the fields asked about at the end. */
  const asked = (...sides: [string[], number][]) => {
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
    const { values, doubt } = reading.final();
    expect(values).toMatchObject({ refillsLeft: "5" });
    expect(values.name).toContain("Lisinopril");
    return doubt ?? [];
  };
  const FRONT = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY"];
  const BACK = ["RX# 9988776", "REFILLS: 5", "QTY: 30", "MAPLE EXAMPLE PHARMACY"];
  const TAKEN = expect.arrayContaining(["refillsLeft", "rxNumber"]) as unknown;

  const SECOND = ["METFORMIN 500 MG TABLET", "TAKE 2 TABLETS TWICE DAILY", ...BACK];

  it("asks about what came with two other marks at once, and what follows it", () => {
    expect(asked([FRONT, 8], [["LISINOPRIL 20 MG TABLET", ...BACK], 5])).toEqual([]);
    expect(asked([FRONT, 8], [SECOND, 2])).toEqual(TAKEN);
    expect(asked([FRONT, 8], [SECOND.slice(0, 2), 2], [BACK, 30])).toEqual(TAKEN);
    expect(asked([[...FRONT, "RX# 7741203"], 8], [["LISINOPRIL 20 MG TABLET", ...BACK], 2])).toContain(
      "refillsLeft",
    );
  });

  it("looks back to when the label was last out of view, and asks about nothing for that alone", () => {
    expect(asked([FRONT, 8], [[], 9], [BACK, 10])).toEqual([]);
    expect(asked([FRONT, 8], [[], 9], [BACK, 10], [SECOND.slice(0, 2), 2])).toEqual(TAKEN);
    // In view all along, it may as well have been the first one's back.
    expect(asked([FRONT, 8], [BACK, 10], [SECOND.slice(0, 2), 2])).not.toContain("refillsLeft");
  });

  it("asks on until one view reads the value beside the first one's name, not once the first is back", () => {
    expect(asked([FRONT, 8], [SECOND, 2], [FRONT, 20])).toEqual(TAKEN);
    expect(asked([FRONT, 8], [SECOND, 2], [FRONT, 20], [BACK, 20])).toEqual(TAKEN);
    expect(asked([FRONT, 8], [SECOND, 2], [[...FRONT, ...BACK], 20])).toEqual([]);
  });

  it("takes a first look that misread two marks for no record of its own", () => {
    const wrong = ["LISINOPRIL 70 MG TABLET", FRONT[1]!, "RX# 7741208", ...BACK.slice(1)];
    expect(asked([wrong, 2], [[...FRONT, ...BACK], 20])).toEqual([]);
    expect(asked([wrong, 6], [[...FRONT, ...BACK], 20])).toEqual(expect.arrayContaining(["strength"]));
  });

  it("knows one that has a release more in its name by its directions", () => {
    const release = (take: string) => ["LISINOPRIL ER 10 MG TABLET", take, ...BACK];
    expect(asked([FRONT, 8], [release("TAKE 2 TABLETS AT BEDTIME"), 5])).toEqual(TAKEN);
    // The same bottle, whose "ER" a cut row lost.
    expect(asked([FRONT, 8], [release(FRONT[1]!), 5])).toEqual([]);
  });

  it("takes a brand and a warning on the bottle's own back, or its directions in Spanish, for no second one", () => {
    for (const row of ["TAKE WITH FOOD OR MILK", "TAKE WITH 8 OUNCES OF WATER", "TOME 1 TABLETA POR LA BOCA"])
      expect(asked([FRONT, 8], [["ZESTRIL", row, ...BACK], 15], [FRONT, 8])).toEqual([]);
    expect(asked([FRONT, 8], [["METFORMIN", "TAKE 2 TABLETS AT BEDTIME", ...BACK], 5])).toEqual(TAKEN);
  });

  it("looks back past a label gone half a second, not past one blurred reading", () => {
    const other = SECOND.slice(0, 2);
    expect(asked([FRONT, 8], [[], 1], [BACK, 10], [other, 2])).not.toContain("refillsLeft");
    expect(asked([FRONT, 8], [[], 4], [BACK, 10], [other, 2])).toContain("refillsLeft");
  });

  it("asks about nothing of one bottle: turned, misread for a moment, or with a note of its brand", () => {
    const misread = ["LISINOPRIL 70 MG TABLET", FRONT[1]!];
    expect(asked([FRONT, 8], [BACK, 20])).toEqual([]);
    expect(asked([misread, 1], [FRONT, 20], [BACK, 15])).toEqual([]);
    // However long: one mark alone is a misreading.
    expect(asked([misread, 4], [FRONT, 20], [BACK, 15])).toEqual([]);
    expect(asked([FRONT, 8], [misread, 3], [FRONT, 2], [BACK, 30])).toEqual([]);
    expect(asked([FRONT, 8], [["ZESTRIL", ...BACK], 30])).toEqual([]);
  });
});

describe("a value the views by themselves bear out", () => {
  const names = drugNames(["Lisinopril", "Metformin"]);
  const filling = medicationTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });
  /** The rows in view at each reading, each with its place down the label. */
  const read = (...views: [text: string, row: number][][]) => {
    const reading = liveReading(filling.knowsWord);
    views.forEach((rows, i) => {
      const lines = rows.map(([text, row]) => ({
        id: `${row}-${text}`,
        text,
        box: { x: 10, y: 30 * row, width: 10 * text.length, height: 20 },
      }));
      reading.see({ lines, barcodes: [] }, i * READ_EVERY_MS);
      reading.read(filling, (i + 1) * READ_EVERY_MS);
    });
    return reading.final();
  };
  const times = <T>(n: number, one: T) => Array.from({ length: n }, () => one);
  const NAME: [string, number] = ["LISINOPRIL 10 MG TABLET", 0];
  const TAKE: [string, number] = ["TAKE 1 TABLET BY MOUTH", 1];
  const DAILY: [string, number] = ["TWICE DAILY", 2];

  it("asks about a strength no view read beside the name that stands", () => {
    const front: [string, number][] = [NAME, ["MAPLE EXAMPLE PHARMACY", 5]];
    const back = (name: string): [string, number][] => [
      [name, 0],
      ["TAKE 2 TABLETS TWICE DAILY", 1],
      ["RX# 9988776", 2],
      ["REFILLS: 5", 3],
      ["QTY: 30", 4],
      ["MAPLE EXAMPLE PHARMACY", 5],
    ];
    const other = read(...times(8, front), ...times(20, back("METFORMIN")));
    expect(other.values).toMatchObject({ name: "Metformin", strength: "10 mg" });
    expect(other.doubt).toContain("strength");
    // One bottle's name on its back, with no strength, was read beside it on the front.
    expect(read(...times(8, front), ...times(20, back("LISINOPRIL"))).doubt ?? []).toEqual([]);
  });

  it("asks about no strength of a name that only grew", () => {
    const grown = read(
      ...times(8, [NAME, TAKE, DAILY]),
      ...times(3, [["LISINOPRIL ER", 0] as [string, number], TAKE, DAILY]),
    );
    expect(grown.values.name).toBe("Lisinopril ER");
    expect(grown.doubt ?? []).not.toContain("strength");
  });

  it("asks about refills that one view read once", () => {
    const REFILLS: [string, number] = ["REFILLS: 5", 3];
    expect(read(...times(5, [NAME, TAKE, DAILY]), [NAME, REFILLS]).doubt).toContain("refillsLeft");
    expect(read(...times(5, [NAME, TAKE, DAILY]), ...times(2, [NAME, REFILLS])).doubt ?? []).not.toContain(
      "refillsLeft",
    );
  });

  it("asks about directions put together from two views, and not once one view has them whole", () => {
    const apart = [
      ...times(5, [NAME, TAKE]),
      ...times(5, [TAKE]),
      ...times(5, [DAILY, ["QTY: 30", 3] as [string, number]]),
    ];
    const joined = read(...apart);
    expect(joined.values.directions).toBe("TAKE 1 TABLET BY MOUTH TWICE DAILY");
    expect(joined.doubt).toContain("directions");
    expect(read(...apart, [NAME, TAKE, DAILY]).doubt ?? []).not.toContain("directions");
  });

  it("asks about a pharmacy most views read otherwise, and one a single view read", () => {
    // The rows about the shop's say it reaches no edge of view: a wider one, and three that start where it does.
    const shop = (name: string): [string, number][] => [
      NAME,
      ["TAKE 1 TABLET BY MOUTH TWICE DAILY", 1],
      ["QTY: 30", 2],
      [name, 3],
    ];
    const [right, misread] = [shop("MAPLE EXAMPLE PHARMACY"), shop("MAPLE SAMPLE PHARMACY")];
    expect(read(...times(4, right)).doubt ?? []).not.toContain("pharmacyName");
    expect(read(right).doubt).toContain("pharmacyName");
    expect(read(...times(3, right), misread, right).doubt ?? []).not.toContain("pharmacyName");
    // Read by itself twice, and otherwise by most.
    expect(read(...times(8, right), ...times(2, misread), ...times(9, misread)).doubt).toContain(
      "pharmacyName",
    );
  });
});

describe("a label read over one turn", () => {
  const names = drugNames(["Lisinopril", "Metformin"]);
  const turning = medicationTarget({
    matchName: (text) => matchDrug(text, names),
    nearestNames: (text) => nearestDrugs(text, names),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
    turn: { contacts: [] },
  });
  const FRONT = ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY"];
  const BACK = ["RX# 9988776", "REFILLS: 5", "QTY: 30", "MAPLE EXAMPLE PHARMACY"];
  const DOCTOR = "PRESCRIBER: A. PLACEHOLDER";
  const SECOND = ["METFORMIN 500 MG TABLET", "TAKE 2 TABLETS TWICE DAILY", "BRASS EXAMPLE PHARMACY"];
  /** A scan shown one view after another, each held for so many readings. */
  const scan = () => {
    const live = liveReading<ScannedField>(turning.knowsWord);
    let at = 0;
    return {
      live,
      show: (rows: string[], readings: number, known?: boolean) => {
        const lines = rows.map((text, i) => ({
          id: `${at}-${i}`,
          text,
          box: { x: 10, y: 30 * i, width: 10 * text.length, height: 20 },
        }));
        live.see({ lines, barcodes: [] }, at);
        for (let i = 0; i < readings; i++) live.read(turning, (at += READ_EVERY_MS), known);
        return live.turn()!;
      },
    };
  };

  it("counts a view held still once, and a changed one again", () => {
    const { live, show } = scan();
    show(FRONT, 8);
    expect(live.final().doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    show([...FRONT, "QTY: 30"], 1);
    expect(live.final().doubt).not.toContain("name");
    expect(live.final().doubt).not.toContain("strength");
  });

  it("takes a bottle nobody moved for no second look as the person goes on scanning", () => {
    const { live, show } = scan();
    // Held still until the turn is over: one look, so its name and strength are asked about.
    expect(show(FRONT, 100).phase).toBe("decided");
    expect(live.final().doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    live.goOn();
    show(FRONT, 4);
    expect(live.final().doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    // Turned a little, it is one.
    show([...FRONT, "QTY: 30"], 1);
    expect(live.final().doubt).not.toContain("name");
  });

  it("shows a long panel's names as it reads on, one amount unreadable, and hands over no name", () => {
    const live = liveReading<ScannedField>(turning.knowsWord);
    const minerals = [
      "Calcium 2 mg",
      "Copper 2 mg",
      "Iodine 2 mg",
      "Selenium 2 mg",
      "Zinc 2 mg",
      "Iron ,018 mg",
    ];
    // A view that says the same again is no new look.
    for (const [i, last] of ["Keep dry", "Keep cool", "Keep closed"].entries()) {
      const at = i * 2 * READ_EVERY_MS;
      const lines = ["Supplement Facts", ...minerals, last].map((text, row) => ({
        text,
        box: { x: 0, y: row * 30, width: 10 * text.length, height: 20 },
      }));
      live.see({ lines, barcodes: [] }, at);
      live.read(turning, at + READ_EVERY_MS);
    }
    const reading = live.final();
    expect(reading.values.name).toContain("Calcium");
    expect(reading.doubt).toContain("name");
    const draft = turning.toDraft(reading, live.text(), live.turn() ?? undefined);
    expect(draft).toMatchObject({ name: "", nameRead: null, panel: "supplement" });
    expect(draft.ingredients?.lines).toHaveLength(6);
  });

  it.each([12, -12, 90, -90, 180])("reads a facts panel held %d degrees off level", (degrees) => {
    const live = liveReading<ScannedField>(turning.knowsWord);
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    // Each amount far to the right of its name: one row's is level with another's name until it is turned.
    const cells: [text: string, x: number, y: number][] = [
      ["Supplement Facts", 0, 0],
      ["Biotin", 0, 60],
      ["30 mcg", 300, 60],
      ["Zinc", 0, 90],
      ["11 mg", 300, 90],
      ["Copper", 0, 120],
      ["2 mg", 300, 120],
    ];
    // A view that says the same again is no new look.
    for (const [i, last] of ["Keep dry", "Keep cool", "Keep closed"].entries()) {
      const at = i * 2 * READ_EVERY_MS;
      const lines = [...cells, [last, 0, 180] as const].map(([text, left, top]) => {
        const [width, height] = [10 * text.length, 20];
        const [x, y] = [left + width / 2, top + height / 2];
        const box = {
          x: 500 + 40 * i + x * cos - y * sin - width / 2,
          y: 500 + x * sin + y * cos - height / 2,
          width,
          height,
        };
        return { text, box, tilt: (degrees * Math.PI) / 180 };
      });
      live.see({ lines, barcodes: [] }, at);
      live.read(turning, at + READ_EVERY_MS);
    }
    expect(live.turn()?.ingredients?.lines).toEqual([
      { name: "Biotin", strength: "30 mcg" },
      { name: "Copper", strength: "2 mg" },
      { name: "Zinc", strength: "11 mg" },
    ]);
  });

  it("decides once what matters is read and holds still, and nothing after that changes it", () => {
    const { live, show } = scan();
    show(FRONT, 2);
    show([...FRONT, ...BACK], 2);
    // No prescriber yet, so it goes on.
    expect(show(BACK, 8).phase).toBe("turning");
    show([...BACK, DOCTOR], 3);
    expect(show([DOCTOR, "QTY: 30", "REFILLS: 5"], 2).phase).toBe("turning");
    expect(show([DOCTOR, "QTY: 30"], 1)).toMatchObject({ phase: "decided", why: "held" });
    const [said, text] = [live.final(), live.text()];
    expect(said.values).toMatchObject({
      name: "Lisinopril",
      strength: "10 mg",
      prescriberName: "A. PLACEHOLDER",
      pharmacyName: "MAPLE EXAMPLE PHARMACY",
    });
    show(SECOND, 10);
    expect(live.final()).toEqual(said);
    expect(live.text()).toEqual(text);
  });

  it("hands over the directions, shown nowhere in the scan, and each value's printed row", () => {
    const { live, show } = scan();
    show(FRONT, 2);
    show([...FRONT, ...BACK, DOCTOR], 2);
    expect(turning.fields.find(({ key }) => key === "directions")?.quiet).toBe(true);
    const draft = turning.toDraft(live.final(), live.text(), live.turn()!);
    expect(draft).toMatchObject({
      directions: "TAKE 1 TABLET BY MOUTH DAILY",
      prescriberName: "A. Placeholder",
      from: { prescriberName: [DOCTOR], pharmacyName: ["MAPLE EXAMPLE PHARMACY"] },
    });
  });

  it("offers what other looks read, and lends a second bottle's name to the first with a mark only", () => {
    const { live, show } = scan();
    show(FRONT, 2);
    show([...FRONT, "QTY: 30"], 2);
    show(SECOND, 1);
    show(SECOND.slice(0, 2), 1);
    const draft = turning.toDraft(live.final(), live.text(), live.turn()!);
    expect(draft.doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    expect(draft).toMatchObject({
      name: "Lisinopril",
      others: { name: ["Metformin"], strength: ["500 mg"] },
    });
    // Each with the row it was read from.
    expect(draft.othersFrom?.strength?.["500 mg"]?.join(" ")).toContain("500 MG");
  });

  it("waits two seconds with its clock for a thing to be known for a label, and on with nothing of one read", () => {
    const { show } = scan();
    expect(show(FRONT, 40, false).phase).toBe("turning");
    expect(show(FRONT, 1, false)).toMatchObject({ phase: "decided", why: "limit" });
    const other = scan();
    expect(other.show(["A LETTER ABOUT", "THE GARDEN GATE"], 100, false).phase).toBe("turning");
    // A bottle after it has its own whole time.
    expect(other.show(FRONT, 30, false).phase).toBe("turning");
  });
});
