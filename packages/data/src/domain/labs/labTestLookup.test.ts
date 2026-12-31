import { describe, expect, it } from "vitest";
import { LAB_TESTS } from "./labTestList";
import {
  isListedLabName,
  labHistoryKey,
  labTestOf,
  labUnitsOf,
  nearLabName,
  plainSpecimen,
  searchLabTests,
  urineLabName,
} from "./labTestLookup";

const nameOf = (name: string, options?: { urine: boolean }) => labTestOf(name, options)?.name;

describe("the test a name is", () => {
  it("knows it by any of its names, whatever the case, accents and marks", () => {
    expect(["SGPT", "a1c", "Potasio", "t4,FREE"].map((name) => nameOf(name))).toEqual([
      "ALT",
      "Hemoglobin A1c",
      "Potassium",
      "Free T4",
    ]);
    expect(nameOf("Zorbium")).toBeUndefined();
  });

  it("keeps the percent sign, which tells a share from a count", () => {
    expect(nameOf("CD4 Count")).toBe("CD4 Count");
    expect(nameOf("CD4 %")).toBe("CD4 %");
    expect(nameOf("CD4%")).toBe(nameOf("CD4 %"));
  });

  it("takes a bare name for the urine test only under urine, and names it in the name's language", () => {
    expect(nameOf("Glucose")).toBe("Glucose");
    expect(nameOf("Glucose", { urine: true })).toBe("Glucose, Urine");
    expect(nameOf("Sodium, Serum", { urine: true })).toBe("Sodium");
    expect([urineLabName("GLUCOSE"), urineLabName("Glucosa"), urineLabName("Color")]).toEqual([
      "Glucose, Urine",
      "Glucosa en Orina",
      undefined,
    ]);
  });
});

describe("what is one test in a history", () => {
  const keys = (...names: string[]) => new Set(names.map(labHistoryKey)).size;

  it("joins a listed test's names, and leaves the urine test and an unlisted name their own", () => {
    expect(keys("Sodium", "sodium, serum", "Na", "Sodio")).toBe(1);
    expect(keys("Sodium", "Sodium, Urine")).toBe(2);
    expect(keys("CD4 %", "CD4 Count")).toBe(2);
    // A blood gas has a plain pH, and blood plain ketones.
    expect(keys("pH", "pH, Urine")).toBe(2);
    expect(keys("pH, Urine", "Urine pH")).toBe(1);
    expect(keys("Ketones", "Urine Ketones")).toBe(2);
    expect(labHistoryKey(" Zorbium ")).toBe("zorbium");
  });

  it("keeps fasting, random and plain apart, though all are one test to the list", () => {
    expect(keys("Glucose", "FBS", "Random Glucose")).toBe(3);
    expect(keys("FBS", "Fasting Glucose", "glucosa en ayunas")).toBe(1);
    expect(nameOf("FBS")).toBe("Glucose");
  });

  it("offers a T uptake its index first, never as a T3 uptake's percent alone", () => {
    expect(labUnitsOf(labTestOf("T Uptake"))).toEqual(["TBI", "%"]);
    expect(keys("T Uptake", "T3 Uptake")).toBe(2);
  });
});

describe("whose a row says it is by itself", () => {
  it.each([
    ["WBC", { unit: "/hpf" }, "urine"],
    ["WBC", { unit: "x10E3/uL" }, "blood"],
    ["White Blood Cell Count", { unit: "K/uL" }, "blood"],
    ["Eritrocitos", { unit: "/hpf" }, "urine"],
    ["WBC", { unit: "/uL" }, undefined],
    ["Sodium", { unit: "mEq/L" }, undefined],
    ["Glucose", { result: "Negative" }, "urine"],
    ["Glucose", { unit: "mg/dL", low: "70" }, "blood"],
    ["Glucose", { unit: "mg/dL", low: "0" }, undefined],
    ["Creatinine", { unit: "mg/dL", low: "20" }, undefined],
    // Signs of both, and a name blood has no test of.
    ["Glucose", { result: "Negative", low: "70" }, undefined],
    ["Blood", { result: "Negative" }, undefined],
  ] as const)("%s %o: %s", (name, values, whose) => {
    expect(plainSpecimen(name, values)).toBe(whose);
  });
});

describe("the listed name a misread one can only be", () => {
  it("finds one with its spaces elsewhere, or a letter off in a long word", () => {
    expect(nearLabName("Hemo globin A1c")).toBe("Hemoglobin A1c");
    expect(nearLabName("Hemoglobln A1c")).toBe("Hemoglobin A1c");
    expect(nearLabName("Potasium")).toBe("Potassium");
    expect(nearLabName("LDL Cholesteral")).toBe("LDL Cholesterol");
  });

  it("finds none for a listed name, a digit off, a short word or a name it can't know", () => {
    expect(["Potassium", "Vitamin B1", "Vitamin B3", "ASP", "Zorbium", ""].map(nearLabName)).toEqual(
      Array(6).fill(undefined),
    );
  });
});

it("takes a name listed with a slash as whole only where the slash is printed", () => {
  expect(["BUN/Creatinine Ratio", "White Blood Cells", "Cholesterol HDL"].every(isListedLabName)).toBe(true);
  expect(["BUN Creatinine Ratio", "Sodium Glucose"].some(isListedLabName)).toBe(false);
});

it("offers a test's usual unit first, at most three, and none where there is none by its nature", () => {
  expect(labUnitsOf(labTestOf("Potassium"))).toEqual(["mmol/L", "mEq/L"]);
  expect(labUnitsOf(labTestOf("WBC"))).toHaveLength(3);
  expect(labUnitsOf(labTestOf("INR"))).toEqual([]);
  expect(labUnitsOf(labTestOf("Color"))).toEqual([]);
  expect(labUnitsOf(undefined)).toEqual([]);
});

describe("the tests a typed text finds", () => {
  it("puts a name typed in full first, then one that starts so, then a later word", () => {
    expect(searchLabTests("k")[0]).toMatchObject({ test: { name: "Potassium" }, name: "K", rank: 0 });
    const ranks = searchLabTests("glu").map(({ rank }) => rank);
    expect(ranks).toEqual([...ranks].sort());
    expect(searchLabTests("glu")[0]?.test.name).toBe("Glucose");
  });

  it("needs every typed word to start a word of one name, in any order", () => {
    expect(searchLabTests("chol hdl").map(({ test }) => test.name)).toContain("HDL Cholesterol");
    expect(searchLabTests("sodium potassium")).toEqual([]);
    expect(searchLabTests("olesterol")).toEqual([]);
    expect(searchLabTests("  ")).toEqual([]);
  });
});

it("holds every name of a blood test that urine's shares, but those that say blood's", () => {
  // Fasting and a total of bilirubin are blood's alone; a white or red blood cell is urine's too.
  const saysBlood =
    /serum|plasma|s[eé]ric|suero|fasting|ayunas|(?<!red |white )blood|sangre|^fbs$|total bili|bili.* total|^tbili$/i;
  const unheld = LAB_TESTS.flatMap((urine) => {
    const blood = LAB_TESTS.find(({ name }) => name === urine.blood);
    if (!blood) return [];
    return [blood.name, ...(blood.es ? [blood.es] : []), ...blood.others].filter(
      (name) => labTestOf(name, { urine: true }) !== urine && !saysBlood.test(name),
    );
  });
  expect(unheld).toEqual([]);
  expect(["Bilirubin", "Bilirubin, Total"].map(urineLabName)).toEqual(["Bilirubin, Urine", undefined]);
});
