import { describe, expect, it } from "vitest";
import {
  addsRelease,
  drugNames,
  matchDrug,
  medicineKey,
  nearDrug,
  nearestDrugs,
  readsNoName,
} from "./drugMatch";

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

describe("medicineKey", () => {
  it("is one medicine with a salt as Spanish writes it and without", () => {
    const key = (name: string) => medicineKey(name, () => null);
    for (const salt of ["fumarato", "fosfato", "clorhidrato"])
      expect(key(`Zorbexina ${salt}`), salt).toBe(key("Zorbexina"));
  });
});

describe("nearestDrugs", () => {
  it("offers the right name for one read a letter wrong, its salt aside", () => {
    expect(nearestDrugs("METOPR0LOL SUCCINATE", NAMES)).toEqual(["Metoprolol"]);
    expect(nearestDrugs("HYDROXYZIN", NAMES)[0]).toBe("Hydroxyzine");
    expect(nearestDrugs("LISINOPRIL PLUS", NAMES)).toEqual(["Lisinopril"]);
    expect(nearestDrugs("QWERTYUIOP", NAMES)).toEqual([]);
  });
});

describe("nearDrug", () => {
  const near = (text: string) => nearDrug(text, NAMES);
  it("is the one listed name a cut one starts, never one of several nor a short piece", () => {
    expect(near("LISINO")).toBe("Lisinopril");
    expect(near("METOPRXLO")).toBe("Metoprolol");
    expect(near("HYDROCHLOR")).toBe("Hydrochlorothiazide");
    expect(near("HYDRAL")).toBe("Hydralazine");
    expect(near("LISIN")).toBeNull();
    expect(near("METOPRXL")).toBe("Metoprolol");
    expect(near("OPROLO")).toBeNull();
  });
  it("is the one listed name a letter off, or two for a long one, with its salt and release kept", () => {
    expect(near("LISINOPRII")).toBe("Lisinopril");
    expect(near("METOPR0LOL SUCCINATE ER")).toBe("Metoprolol succinate ER");
    expect(near("HYDROCHLOROTHlAZlDE")).toBe("Hydrochlorothiazide");
  });
  it("is nothing when two listed names are as near, the word is short, or more than one word is off", () => {
    expect(near("HYDRAXYZINE")).toBeNull();
    expect(near("ZESTRL")).toBe("Zestril");
    expect(near("ZSTL")).toBeNull();
    expect(near("LISINOPRII FORTF")).toBeNull();
    expect(near("LISXXOPRXX")).toBeNull();
  });
});

describe("readsNoName", () => {
  it.each(["HCL", "SUCCINATE ER", "CIUM", "IUM", "NATE ER", "E HCL", "for TOPROL XL", "eric for TOPROL XL"])(
    "%s is no name of its own",
    (text) => expect(readsNoName(text)).toBe(true),
  );

  // A supplement's own name is a salt's word, whole; a name's cut end may be a name, and is the person's to mend.
  it.each([
    "MAGNESIUM",
    "CALCIUM",
    "POTASSIUM",
    "SODIUM BENZOATE",
    "CALCIUM CITRATE",
    "ZORVATANE",
    "BRELQUIN HCL",
    "PRAZOLE",
    "INE HCL",
    "Cold Remedy for Kids",
  ])("%s may be a name", (text) => expect(readsNoName(text)).toBe(false));
});

describe("addsRelease", () => {
  it("is a release more and nothing else", () => {
    expect(addsRelease("Metoprolol succinate", "Metoprolol succinate ER")).toBe(true);
    // Another salt, another release, or less: another medicine, or none of its words.
    expect(addsRelease("Metoprolol", "Metoprolol tartrate")).toBe(false);
    expect(addsRelease("Metoprolol ER", "Metoprolol XL")).toBe(false);
    expect(addsRelease("Metoprolol ER", "Metoprolol")).toBe(false);
  });
});

describe("nearDrug by what a facts panel says the product is", () => {
  const names = {
    ...drugNames(["Examplol", "Examplal", "Fictazine"]),
    mayBe: (name: string, type: string) => name === "fictazine" || (name === "examplol") === (type === "otc"),
  };
  it("takes the one of several near names that may be of that type", () => {
    expect(nearDrug("EXAMPLUL", names)).toBeNull();
    expect(nearDrug("EXAMPLUL", names, "otc")).toBe("Examplol");
    expect(nearDrug("EXAMPLUL", names, "supplement")).toBe("Examplal");
  });
  it("still takes one near name alone, whatever its type, and none where two fit", () => {
    const rx = { ...drugNames(["Examplol"]), mayBe: () => false };
    expect(nearDrug("EXAMPLUL", rx, "otc")).toBe("Examplol");
    expect(nearDrug("EXAMPLUL", { ...names, mayBe: () => true }, "otc")).toBeNull();
    expect(nearDrug("EXAMPLUL", drugNames(["Examplol", "Examplal"]), "otc")).toBeNull();
  });
});
