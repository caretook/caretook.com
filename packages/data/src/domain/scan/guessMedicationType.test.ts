import { describe, expect, it } from "vitest";

import { guessMedicationType } from "./guessMedicationType";

// Invented labels and lists: no real person's, pharmacy's or prescription's.

describe("a medication's guessed type", () => {
  it.each([
    [["SAMPLEPRIL TABLETS 10 MG", "Rx only"], "prescription"],
    [["Caution: Federal law prohibits the transfer of this drug"], "prescription"],
    [["Venta bajo receta"], "prescription"],
    [["Drug Facts", "Active ingredient"], "otc"],
    [["Medicamento de venta libre"], "otc"],
    [["Se vende sin receta"], "otc"],
    [["Dietary Supplement", "60 softgels"], "supplement"],
    [["Suplemento dietético"], "supplement"],
  ] as const)("reads %j as %s", (words, type) => {
    expect(guessMedicationType({ words })).toBe(type);
  });

  it("takes no type from words that say two, or from a bare Rx beside a number", () => {
    expect(guessMedicationType({ words: ["Rx only", "Dietary supplement"] })).toBeNull();
    expect(guessMedicationType({ words: ["Rx 0000000", "Qty 30"] })).toBeNull();
  });

  it("takes a prescription number, or a pharmacy's label with a prescriber, as a prescription", () => {
    expect(guessMedicationType({ rxNumber: "0000000" })).toBe("prescription");
    expect(guessMedicationType({ pharmacyName: "Corner Pharmacy", prescriberName: "Dr. Ana Sample" })).toBe(
      "prescription",
    );
    expect(guessMedicationType({ pharmacyName: "Corner Pharmacy" })).toBeNull();
  });

  it.each([
    ["Vitamins and supplements", "supplement"],
    ["Vitaminas y suplementos", "supplement"],
    ["Over the counter", "otc"],
    ["Non-prescription medications", "otc"],
    ["Prescription medications", "prescription"],
    ["Medicamentos recetados", "prescription"],
    ["Rx Medications", "prescription"],
    ["Non-Rx", "otc"],
    ["Medicines bought without a prescription", "otc"],
    ["No prescription", "otc"],
    ["OTC and supplements", null],
    ["Current medications", null],
  ] as const)("reads a list's heading %j as %s", (heading, type) => {
    expect(guessMedicationType({ heading })).toBe(type);
  });

  it("takes each source in its order", () => {
    const all = {
      words: ["Dietary supplement"],
      rxNumber: "0000000",
      heading: "Over the counter",
      productType: "otc",
      name: "Metformin",
    } as const;
    expect(guessMedicationType(all)).toBe("supplement");
    expect(guessMedicationType({ ...all, words: [] })).toBe("prescription");
    expect(guessMedicationType({ ...all, words: [], rxNumber: null })).toBe("otc");
    expect(guessMedicationType({ productType: "supplement", name: "Metformin" })).toBe("supplement");
    expect(guessMedicationType({ name: "Metformin" })).toBe("prescription");
  });

  it("guesses from a name only ever one type, and nothing from one sold both ways", () => {
    expect(guessMedicationType({ name: "Vitamin D3 1000 IU" })).toBe("supplement");
    expect(guessMedicationType({ name: "Fish Oil" })).toBe("supplement");
    expect(guessMedicationType({ name: "Metformin HCl ER" })).toBe("prescription");
    for (const name of ["Aspirin", "Ibuprofen", "Omeprazole", "Calcium", "Samplepril", ""])
      expect(guessMedicationType({ name })).toBeNull();
  });
});
