import { genericOfDrug, medicineKey } from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

// "Is it one medicine" for combinations and for names that reach their generic by more than one step, read with
// the app's own lists: the long list writes a combination's parts in order of the alphabet, people don't.
describe("one key for one medicine, with the app's names", () => {
  const { names } = nameLists(
    listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
  );
  const key = (name: string) => medicineKey(name, (one) => genericOfDrug(one, names));

  it.each([
    ["Micardis HCT", "Telmisartan-hydrochlorothiazide", "hydrochlorothiazide / telmisartan"],
    ["Ultracet", "Tramadol-acetaminophen", "Acetaminophen/tramadol"],
    ["Dulera", "Mometasone-formoterol", "formoterol - mometasone"],
    ["Hyzaar", "Losartan-hydrochlorothiazide", "Hydrochlorothiazide-losartan"],
  ])("gives %s and its generic one key, however the parts are ordered or joined", (brand, usual, other) => {
    expect(key(usual)).toBe(key(brand));
    expect(key(other)).toBe(key(brand));
    expect(key(brand)).toContain("-");
  });

  it("keeps a part's salt or release out of a combination's key, and a salt-first part whole", () => {
    expect(key("Metoprolol tartrate-hydrochlorothiazide")).toBe(key("Hydrochlorothiazide-metoprolol"));
    expect(key("Amlodipine besylate / atorvastatin calcium")).toBe(key("Atorvastatin-amlodipine"));
    expect(key("Potassium chloride")).toBe("potassium chloride");
  });

  it("follows a name to its generic through more than one entry", () => {
    expect(key("Nascobal")).toBe(key("Cyanocobalamin"));
    expect(key("Vitamin B12")).toBe(key("Cyanocobalamin"));
  });
});
