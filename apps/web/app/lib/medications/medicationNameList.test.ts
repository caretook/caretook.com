import { genericOfDrug, matchDrug, medicineKey } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { nameLists } from "./drugNames";
import { MEDICATION_NAMES } from "./medicationNameList";

// A list scan tells a brand's row and its generic's row to be one medicine by this table (`genericOfDrug`).
describe("the short list's brands", () => {
  // The long list holds brands as bare names: beside it, the short list's pairing must still stand.
  const { names } = nameLists(["Lasix", "Norvasc", "Furosemide", "Zzexample"]);
  const pairs = MEDICATION_NAMES.flatMap((entry) => {
    const [generic = "", brands] = entry.split(/\s*[()]/);
    return (brands?.split(/,\s*/) ?? []).map((brand) => [brand, generic] as const);
  });

  it("pairs every brand with its generic, and every generic with itself", () => {
    expect(pairs.length).toBeGreaterThan(100);
    const missed = pairs.filter(
      ([brand, generic]) =>
        matchDrug(brand, names) === null ||
        genericOfDrug(brand, names) !== generic ||
        genericOfDrug(generic, names) !== generic,
    );
    expect(missed).toEqual([]);
  });

  it("is one medicine with its generic under any salt or release suffix, and a salt keeps its whole name", () => {
    const key = (name: string) => medicineKey(name, (one) => genericOfDrug(one, names));
    const SUFFIXES = [
      "sodium",
      "potassium",
      "HCl",
      "hydrochloride",
      "succinate",
      "tartrate",
      "besylate",
      "calcium",
    ];
    const RELEASES = ["ER", "XR", "SR", "CR", "LA", "DR", "EC", "XL", "LP", "extended release"];
    // A generic of one plain word; one that is itself a salt, an element or two words stands as written.
    const plain = pairs.filter(([, generic]) => !/\s|-/.test(generic));
    expect(plain.length).toBeGreaterThan(80);
    const missed = plain.flatMap(([brand, generic]) =>
      [...SUFFIXES, ...RELEASES]
        .map((suffix) => `${generic} ${suffix}`)
        .filter((name) => key(name) !== key(brand)),
    );
    expect(missed).toEqual([]);
    expect(key("Sertralina clorhidrato")).toBe("sertralina");
    for (const whole of ["Potassium chloride", "Calcium carbonate", "Sodium bicarbonate", "Magnesium oxide"])
      expect(key(whole), whole).toBe(whole.toLowerCase());
    expect(key("Lisinopril-HCTZ")).not.toBe(key("Lisinopril"));
  });

  it("is one medicine with its generic whatever salt the list writes it with, and however its release is said", () => {
    const key = (name: string) => medicineKey(name, (one) => genericOfDrug(one, names));
    expect(pairs.filter(([brand, generic]) => key(brand) !== key(generic))).toEqual([]);
    const SPELLED = [
      "delayed-release",
      "extended-release",
      "sustained release",
      "modified-release",
      "controlled-release",
      "long-acting",
      "enteric-coated",
      "de liberación prolongada",
      "de liberación retardada",
      "ER",
    ];
    const missed = pairs.flatMap(([brand, generic]) =>
      SPELLED.map((said) => `${generic} ${said}`).filter((name) => key(name) !== key(brand)),
    );
    expect(missed).toEqual([]);
    expect(key("Lopressor")).toBe(key("Metoprolol tartrate"));
    expect(key("Enalapril maleato")).toBe(key("Vasotec"));
    for (const [brand, generic] of [
      ["Slow Fe", "Ferrous sulfate"],
      ["Zestoretic", "Lisinopril-hydrochlorothiazide"],
      ["Urocit-K", "Potassium citrate"],
      ["Zebeta", "Bisoprolol fumarate"],
    ] as const)
      expect(key(brand), brand).toBe(key(generic));
  });

  it("names no generic for a name only the long list has", () => {
    expect(genericOfDrug("Zzexample", names)).toBe("Zzexample");
    expect(genericOfDrug("Nothing listed", names)).toBeNull();
  });
});
