import { genericOfDrug, matchDrug } from "@caretook/data/domain";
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

  it("names no generic for a name only the long list has", () => {
    expect(genericOfDrug("Zzexample", names)).toBe("Zzexample");
    expect(genericOfDrug("Nothing listed", names)).toBeNull();
  });
});
