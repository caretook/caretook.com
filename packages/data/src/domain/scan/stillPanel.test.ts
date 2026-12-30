import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearDrug } from "./drugMatch";
import { medicationTarget } from "./medicationTarget";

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
/** Rows from the top down, as a photo's reader gives them; `seen: false` is pasted text. */
const photo = (rows: readonly (string | [text: string, height: number])[], seen = true) => {
  const lines = rows.map((row, i) => {
    const [text, height] = typeof row === "string" ? [row, 4] : row;
    return { text, box: { x: 10, y: 10 + i * 10, width: text.length * 2, height } };
  });
  const text = { lines, barcodes: [], ...(seen && { seen: true as const }) };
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
