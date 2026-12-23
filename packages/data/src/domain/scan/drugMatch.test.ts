import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearestDrugs } from "./drugMatch";

const NAMES = drugNames([
  "Hydralazine",
  "Hydroxyzine",
  "Lisinopril (Zestril)",
  "Metoprolol (Lopressor)",
  "Potassium chloride",
  "Hydrochlorothiazide",
]);
const match = (text: string) => matchDrug(text, NAMES);

describe("matchDrug", () => {
  it.each([
    ["METOPROLOL SUCCINATE ER", "Metoprolol succinate ER"],
    ["METOPROLOL TARTRATE", "Metoprolol tartrate"],
    ["Zestril", "Zestril"],
    ["POTASSIUM CHLORIDE EXTENDED RELEASE", "Potassium chloride extended-release"],
    ["LISINOPRIL-HYDROCHLOROTHIAZIDE", "Lisinopril-hydrochlorothiazide"],
    ["LISINOPRIL / HYDROCHLOROTHIAZIDE", "Lisinopril/hydrochlorothiazide"],
  ])("knows %s, its salt and release kept", (text, name) => {
    expect(match(text)).toBe(name);
  });

  it.each(["LISINOPRI", "LISINOPRIL PLUS", "SUCCINATE", "ER", "POTASSIUM", "HYDROXYZIN", ""])(
    "doesn't know %s",
    (text) => {
      expect(match(text)).toBeNull();
    },
  );
});

describe("nearestDrugs", () => {
  it("offers the right name for one read a letter wrong, its salt aside", () => {
    expect(nearestDrugs("METOPR0LOL SUCCINATE", NAMES)).toEqual(["Metoprolol"]);
    expect(nearestDrugs("HYDROXYZIN", NAMES)[0]).toBe("Hydroxyzine");
    expect(nearestDrugs("LISINOPRIL PLUS", NAMES)).toEqual(["Lisinopril"]);
    expect(nearestDrugs("QWERTYUIOP", NAMES)).toEqual([]);
  });
});
