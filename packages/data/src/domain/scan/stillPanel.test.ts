import type { ScannedField } from "./medicationTarget";

import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearDrug } from "./drugMatch";
import { medicationTarget } from "./medicationTarget";
import { BOX_LIMIT_MS, NOT_TURNED, turnReading, turnStep } from "./turn";

// One photo of a made-up box's facts panel, read as the photo scan reads it.

const LISTED = drugNames(["Aspirin", "Caffeine", "Examplol", "Lisinopril"]);
const target = medicationTarget({
  matchName: (text) => matchDrug(text, LISTED),
  nearestNames: () => [],
  nearName: (text) => nearDrug(text, LISTED),
  passes: [],
  now: () => new Date("2026-12-29T12:00:00Z"),
  turn: { contacts: [{ name: "Maple Example Pharmacy", pharmacy: true }] },
});
type Rows = readonly (string | [text: string, height: number])[];
/** Rows from the top down, as a photo's reader gives them; `seen: false` is pasted text. */
const textOf = (rows: Rows, seen = true) => {
  const lines = rows.map((row, i) => {
    const [text, height] = typeof row === "string" ? [row, 4] : row;
    return { text, box: { x: 10, y: 10 + i * 10, width: text.length * 2, height } };
  });
  return { lines, barcodes: [], ...(seen && { seen: true as const }) };
};
const photo = (rows: Rows, seen = true) => {
  const text = textOf(rows, seen);
  const reading = target.read(text);
  return { reading, draft: target.toDraft(reading, text) };
};

const SUPPLEMENT = ["Supplement Facts", "Serving Size 2 capsules", "Zinc 11 mg", "Iron 18 mg"];
const DRUG = [
  "Drug Facts",
  "Active ingredients (in each tablet)",
  "Aspirin 500 mg",
  "Caffeine 65 mg",
  "Uses",
];

describe("one photo of a facts panel", () => {
  it("gives a supplement's ingredients a line each, and what the amounts are for", () => {
    const { reading, draft } = photo(SUPPLEMENT);
    expect(draft.ingredients).toEqual({
      per: "2 capsules",
      lines: [
        { name: "Iron", strength: "18 mg" },
        { name: "Zinc", strength: "11 mg" },
      ],
    });
    expect(draft).toMatchObject({ name: "Iron, Zinc", nameRead: null, type: "supplement" });
    expect(reading.doubt).toContain("name");
  });

  it("knows a supplement by its rows with the panel's heading out of view", () => {
    const minerals = ["Calcium", "Chromium", "Copper", "Iodine", "Iron", "Magnesium", "Biotin", "Potassium"];
    const more = ["Selenium", "Molybdenum", "Zinc"];
    const { draft } = photo([
      "Serving Size 2 capsules",
      ...[...minerals, ...more].map((one) => `${one} 10 mg`),
    ]);
    expect(draft).toMatchObject({ panel: "supplement", name: "", ingredients: { per: "2 capsules" } });
    expect(draft.ingredients?.lines).toHaveLength(11);
    expect(draft.strength).toBeNull();
    expect(draft.doubt ?? []).not.toContain("name");
    expect(photo(DRUG).draft.panel).toBe("drug");
  });

  it("names no prescriber or pharmacy, its heading in view or not, for the box may name its distributor's", () => {
    const stuck = ["Distributed by Maple Example Pharmacy", "Birch Example Pharmacy", "Rx# 1234567"];
    for (const rows of [DRUG, DRUG.slice(1)]) {
      const { reading, draft } = photo([...rows, ...stuck, "Dr. Ada Example, MD"]);
      expect(draft).toMatchObject({ rxNumber: "1234567", pharmacyName: null, prescriberName: null });
      expect(draft.ingredients?.lines).toHaveLength(2);
      expect(reading.unsure).toEqual([]);
    }
  });

  it("leaves a pharmacy's own label as the label's rules read it", () => {
    const label = ["MAPLE EXAMPLE PHARMACY", "Rx# 1234567", "Examplol 20 mg tablets", "Dr. Ada Example, MD"];
    const { reading, draft } = photo(label);
    expect(reading).toEqual(photo(label, false).reading);
    expect(draft.pharmacyName).toBe("Maple Example Pharmacy");
    expect(draft.prescriberName).toContain("Ada Example");
  });

  it("gives a drug's, and asks about what one look alone says", () => {
    const { draft } = photo(DRUG);
    expect(draft.ingredients).toEqual({
      lines: [
        { name: "Aspirin", strength: "500 mg" },
        { name: "Caffeine", strength: "65 mg" },
      ],
    });
    expect(draft).toMatchObject({ name: "Aspirin-caffeine", type: "otc", doubt: ["name", "strength"] });
  });

  it("has one ingredient alone as the medicine itself, its strength in doubt", () => {
    const { draft } = photo(["Drug Facts", "Active ingredient (in each tablet)", "Examplol 20 mg", "Uses"]);
    expect(draft).toMatchObject({ name: "Examplol", strength: "20 mg", doubt: ["name", "strength"] });
    expect(draft.ingredients).toBeUndefined();
  });

  it("keeps an ingredient whose amount can't be told, with none", () => {
    const { draft } = photo([...SUPPLEMENT.slice(0, 3), "Iron ,018 mg"]);
    expect(draft.ingredients?.lines).toEqual([{ name: "Iron" }, { name: "Zinc", strength: "11 mg" }]);
  });

  it("has the name printed large beside the panel over its ingredients", () => {
    const { draft } = photo([["Examplol", 12], ...DRUG]);
    expect(draft.name).toBe("Examplol");
    expect(draft.ingredients?.lines.map(({ name }) => name)).toEqual(["Aspirin", "Caffeine"]);
  });

  it("takes a long list of ingredients for no name, and keeps every line of it", () => {
    const rows = ["Biotin 30 mcg", "Copper 2 mg", "Iodine 150 mcg", "Selenium 55 mcg"];
    const { reading, draft } = photo([...SUPPLEMENT, ...rows]);
    expect(draft).toMatchObject({ name: "", nameRead: null });
    expect(draft.ingredients?.lines).toHaveLength(6);
    // The scan shows what it read, with a "?".
    expect(reading.doubt).toContain("name");
  });

  it("changes nothing of a photo with no panel, nor of words that were pasted", () => {
    const label = ["MAPLE EXAMPLE PHARMACY", "LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET DAILY", "Refills: 2"];
    expect(photo(label)).toEqual(photo(label, false));
    expect(photo(label).draft).toMatchObject({ name: "Lisinopril", strength: "10 mg" });
    expect(photo(DRUG, false).draft.ingredients).toBeUndefined();
  });
});

describe("a panel whose heading is never read", () => {
  type Piece = [text: string, x: number, y: number, height?: number];
  /** What a live scan says after each of these views stood before the camera for 2 seconds, moving a little. */
  const seen = (...views: Piece[][]) => {
    const spec = target.turn!;
    let state: Parameters<typeof turnReading<ScannedField>>[1] = NOT_TURNED;
    let at = 0;
    for (const pieces of views)
      for (let i = 0; i < 10; i++) {
        const lines = pieces.map(([text, x, y, height = 4]) => ({
          text,
          box: { x: x + (i % 2), y, width: text.length * 2, height: height + (i % 3) * 0.1 },
        }));
        const text = { lines, barcodes: [] };
        const look = spec.look(text, target.read(text));
        state = turnStep(spec, state, { at: (at += 200), words: 20, look });
      }
    return turnReading(spec, state);
  };
  const NAMES = ["Vitamin C", "Zinc", "Magnesium", "Iodine", "Copper", "Selenium"];
  const FOOT: Piece = ["*Daily Value not established", 10, 90, 2];
  const whole: Record<string, (name: string, i: number) => Piece[]> = {
    "one row": (name, i) => [[`${name} 11 mg 100%`, 10, i * 10]],
    "percents apart": (name, i) => [
      [`${name} 11 mg`, 10, i * 10],
      ["100%", 90, i * 10],
    ],
    "three columns": (name, i) => [
      [name, 10, i * 10],
      ["11 mg", 60, i * 10],
      ["100%", 90, i * 10],
    ],
  };

  it.each(
    Object.entries(whole).flatMap(([how, row]) => [
      [how, row, []] as const,
      [`${how}, a foot`, row, [FOOT]] as const,
    ]),
  )("has no row for the box's name, and asks for its front: %s", (_, row, foot) => {
    const table = [...NAMES.flatMap(row), ...foot];
    const closer = NAMES.slice(0, 3)
      .flatMap(row)
      .map(([text, x, y]): Piece => [text, x, y * 1.5, 6]);
    const front: Piece[] = [["Example Daily", 10, 10, 12]];
    expect(seen(table, table)).toMatchObject({ photo: true, frontUnread: true });
    expect(seen(table, table, [...closer, ...foot])).toMatchObject({ photo: true, frontUnread: true });
    const turned = seen(table, table, front);
    expect(turned.frontUnread).toBeUndefined();
    expect(turned.reading.values.name).toBe("Example Daily");
  });
});

/** What a live scan of a box's sides, each seen a few times, has when its time is up. */
const scanned = (...sides: Rows[]) => {
  const spec = target.turn!;
  let state: Parameters<typeof turnReading<ScannedField>>[1] = NOT_TURNED;
  let at = 0;
  for (const rows of sides)
    for (let i = 0; i < 5; i++) {
      const text = textOf(rows);
      state = turnStep(spec, state, { at: (at += 300), words: 9, look: spec.look(text, target.read(text)) });
    }
  state = turnStep(spec, state, { at: at + BOX_LIMIT_MS, words: 9 });
  const turned = turnReading(spec, state);
  return target.toDraft(turned.reading, textOf(sides.flat()), turned);
};

describe("one photo of what a live scan was reading", () => {
  it("gives a one-ingredient box the amount the scan couldn't read, over a strength misread on its front", () => {
    const front: Rows = [
      ["Example Relief", 20],
      ["50 mg", 8],
    ];
    const panel = (row: string) => ["Drug Facts", "Active ingredient (in each tablet)", row, "Uses"];
    const live = scanned(front, panel("Examplol 7 rng"));
    expect(live).toMatchObject({ name: "Example Relief", ingredients: { lines: [{ name: "Examplol" }] } });
    expect(target.join!(live, photo(panel("Examplol 500 mg")).draft)).toMatchObject({
      name: "Example Relief",
      strength: "500 mg",
      ingredients: { lines: [{ name: "Examplol", strength: "500 mg" }] },
    });
  });

  it("asks about both where the photo's one ingredient is none the scan named", () => {
    const panel = (row: string) => ["Drug Facts", "Active ingredient (in each tablet)", row, "Uses"];
    const front: Rows = [
      ["Example Relief", 20],
      ["50 mg", 8],
    ];
    const live = scanned(front, panel("Caffeine 50 mg"));
    const joined = target.join!(live, photo(panel("Examplol 500 mg")).draft);
    expect(joined).toMatchObject({
      name: "Example Relief",
      ingredients: {
        lines: [
          { name: "Examplol", strength: "500 mg" },
          { name: "Caffeine", strength: "50 mg" },
        ],
      },
      lineReads: { Examplol: { doubt: true }, Caffeine: { doubt: true } },
    });
  });

  it("keeps the photo's name on no list where the scan had read none", () => {
    const { draft } = photo(["Rx# 1234567", "ZZYVATRIN 20 mg tablets", "Take 1 tablet daily"]);
    expect(draft.nameRead?.text).toMatch(/zzyvatrin/i);
    expect(target.join!(scanned(), draft)).toMatchObject({ name: draft.name, nameRead: draft.nameRead });
  });
});
