import type { IngredientLine, MedicationIngredients } from "./medicationIngredients";

import { describe, expect, it } from "vitest";
import {
  INGREDIENT_LIMITS,
  ingredientsAfter,
  ingredientSearchText,
  ingredientsSaid,
  isSameIngredients,
  keepNamed,
  markPlain,
  medicationIngredientsZSchema,
  medicationStrength,
  medicationTitle,
  namesEveryIngredient,
  parseIngredients,
  splitStrength,
  withStrength,
  writtenIngredientsZSchema,
} from "./medicationIngredients";

const of = (...lines: IngredientLine[]): MedicationIngredients => ({ lines });
const PLAIN = of({ strength: "10 mg" });
const COMBO = of({ name: "hydrocodone", strength: "5 mg" }, { name: "acetaminophen", strength: "325 mg" });
const COMBO_NAME = "Hydrocodone-acetaminophen (Norco)";
const COLD = of(
  { name: "acetaminophen", strength: "325 mg" },
  { name: "dextromethorphan", strength: "10 mg" },
  { name: "phenylephrine", strength: "5 mg" },
);
const MULTI = of(
  ...Array.from({ length: 20 }, (_, i) => ({ name: `mineral ${i + 1}`, strength: `${i + 1} mg` })),
);

describe("two medications' ingredients", () => {
  it("are the same in any order, case and spacing, and not with a line, a strength or a basis changed", () => {
    const said = { per: "15 mL", ...COLD };
    const typed = {
      per: "15ml",
      lines: [...COLD.lines]
        .reverse()
        .map(({ name, strength }) => ({ name: name!.toUpperCase(), strength: strength!.replace(" ", "") })),
    };
    expect(isSameIngredients(said, typed)).toBe(true);
    expect(isSameIngredients(null, undefined)).toBe(true);
    expect(isSameIngredients(said, COLD)).toBe(false);
    expect(isSameIngredients(COLD, of(...COLD.lines.slice(1)))).toBe(false);
    // The same names and the same strengths, on each other's lines.
    expect(
      isSameIngredients(
        of({ name: "a", strength: "1 mg" }, { name: "b", strength: "2 mg" }),
        of({ name: "a", strength: "2 mg" }, { name: "b", strength: "1 mg" }),
      ),
    ).toBe(false);
    expect(isSameIngredients(of({ name: "zinc" }, { name: "zinc" }), of({ name: "zinc" }))).toBe(false);
  });

  it("are not the same with two strengths of no name turned round, which only their order tells apart", () => {
    const [five, more] = [{ strength: "5 mg" }, { strength: "325 mg" }];
    expect(isSameIngredients(of(five, more), of(more, five))).toBe(false);
    expect(isSameIngredients(of(five, more), of({ strength: "5mg" }, more))).toBe(true);
  });

  it("are said whole, with what the amounts are for", () => {
    expect(ingredientsSaid({ per: "2 gummies", lines: [{ name: "vitamin A" }, { name: "zinc" }] })).toBe(
      "Vitamin A, Zinc (2 gummies)",
    );
    expect(ingredientsSaid(PLAIN)).toBe("10 mg");
    expect(ingredientsSaid(null)).toBeNull();
  });
});

describe("the stored value", () => {
  it("trims, drops empty lines and halves, and is null with no line", () => {
    expect(
      medicationIngredientsZSchema.parse({
        per: " 1 tablet ",
        lines: [{ name: " zinc ", strength: "" }, { name: " ", strength: null }, { strength: " 5 mg " }],
      }),
    ).toEqual({ per: "1 tablet", lines: [{ name: "zinc" }, { strength: "5 mg" }] });
    expect(medicationIngredientsZSchema.parse({ per: "1 tablet", lines: [{ name: " " }] })).toBeNull();
    expect(medicationIngredientsZSchema.parse(null)).toBeNull();
  });

  it("refuses text or a list past its limit, counting only lines that say something", () => {
    const many = (count: number, line: IngredientLine) => ({
      lines: Array.from({ length: count }, () => line),
    });
    const ok = (value: unknown) => medicationIngredientsZSchema.safeParse(value).success;
    expect(ok(many(INGREDIENT_LIMITS.lines, { name: "a" }))).toBe(true);
    expect(ok(many(INGREDIENT_LIMITS.lines + 1, { name: "a" }))).toBe(false);
    expect(ok(many(INGREDIENT_LIMITS.lines + 1, {}))).toBe(true);
    expect(ok(of({ name: "a".repeat(INGREDIENT_LIMITS.name + 1) }))).toBe(false);
    expect(ok(of({ strength: "1".repeat(INGREDIENT_LIMITS.strength + 1) }))).toBe(false);
    expect(ok({ per: "1".repeat(INGREDIENT_LIMITS.per + 1), lines: [{ name: "a" }] })).toBe(false);
  });

  it("reads an object or JSON text, and nothing from what it can't read", () => {
    expect(parseIngredients(COLD)).toEqual(COLD);
    expect(parseIngredients(JSON.stringify({ ...PLAIN, plain: true }))).toEqual(PLAIN);
    for (const bad of [null, undefined, "", "{", "[]", "3", { lines: "x" }])
      expect(parseIngredients(bad)).toBeNull();
  });
});

describe("medicationStrength", () => {
  const strength = (name: string, ingredients: MedicationIngredients | null) => [
    medicationStrength({ name, ingredients }),
    medicationTitle({ name, ingredients }),
  ];

  it("is the text of a line with no name, as given", () => {
    expect(strength("Lisinopril", PLAIN)).toEqual(["10 mg", "Lisinopril 10 mg"]);
    expect(strength("Lisinopril", null)).toEqual([null, "Lisinopril"]);
    expect(strength("Senna", of({ strength: "extra strength" }))[0]).toBe("extra strength");
  });

  it("reads a combination alike as one line or as two its name names", () => {
    expect(strength(COMBO_NAME, of({ strength: "5-325 mg" }))[0]).toBe("5-325 mg");
    expect(strength(COMBO_NAME, COMBO)).toEqual(["5-325 mg", `${COMBO_NAME} 5-325 mg`]);
    const mixed = of({ name: "calcium", strength: "600 mg" }, { name: "vitamin D", strength: "20 mcg" });
    expect(strength("Calcium with vitamin D", mixed)[0]).toBe("600 mg / 20 mcg");
  });

  it("joins strengths in the name's order, however the lines were typed", () => {
    expect(strength(COMBO_NAME, of(...[...COMBO.lines].reverse()))[1]).toBe(`${COMBO_NAME} 5-325 mg`);
    const vitamins = of({ name: "vitamin D", strength: "20 mg" }, { name: "vitamin C", strength: "90 mg" });
    expect(strength("Vitamin C with vitamin D", vitamins)[0]).toBe("90-20 mg");
    // One name inside another: each is placed by its whole name.
    const mix = of(
      { name: "insulin lispro protamine", strength: "75 units" },
      { name: "insulin lispro", strength: "25 units" },
    );
    for (const typed of [mix, of(...[...mix.lines].reverse())])
      expect(strength("Insulin lispro protamine-insulin lispro", typed)[0]).toBe("75-25 units");
    // The name doesn't say the order: as typed.
    const twice = of({ name: "zinc", strength: "9 mg" }, { name: "zinc", strength: "2 mg" });
    expect(strength("Zinc", twice)[0]).toBe("9-2 mg");
  });

  it("says what the amounts are for with each strength, once, and not beside the lines themselves", () => {
    const per = (value: MedicationIngredients, basis: string) => ({ ...value, per: basis });
    const liquid = per(of({ strength: "250 mg" }), "5 mL");
    expect(strength("Amoxicillin", liquid)).toEqual(["250 mg/5 mL", "Amoxicillin 250 mg/5 mL"]);
    expect(strength("Amoxicillin", per(of({ strength: "250 mg/5mL" }), "5 mL"))[0]).toBe("250 mg/5mL");
    expect(strength("Morphine", per(of({ strength: "20 mg/mL" }), "1 mL"))[0]).toBe("20 mg/mL");
    expect(strength(COMBO_NAME, per(COMBO, "15 mL"))[0]).toBe("5-325 mg/15 mL");
    expect(strength("Cold", per(of(...COLD.lines.slice(0, 2)), "15 mL"))[1]).toBe(
      "Cold (Acetaminophen 325 mg/15 mL, Dextromethorphan 10 mg/15 mL)",
    );
    expect(medicationTitle({ name: "Amoxicillin", ingredients: liquid }, { bare: true })).toBe(
      "Amoxicillin 250 mg",
    );
  });

  it("says a label's number word as its number, and knows the strength either way", () => {
    const worded = { per: "One tablet", ...of({ strength: "210 mg" }) };
    expect(strength("Calcium", worded)[0]).toBe("210 mg/1 tablet");
    for (const same of ["210 mg/One tablet", "210 mg/1 tablet"])
      expect(withStrength(worded, same)).toEqual(worded);
    expect(strength("Calcium", { ...worded, per: "Two gummies (5 g)" })[0]).toBe("210 mg/2 gummies (5 g)");
    for (const printed of [
      "One half",
      "One half-tablet",
      "One half tablet",
      "Two halves",
      "One fourth",
      "One and a half tablets",
      "Each tablet",
    ])
      expect(strength("Calcium", { ...worded, per: printed })[0]).toBe(`210 mg/${printed}`);
  });

  it("leaves a name that is itself a long list of its ingredients alone, but in full", () => {
    const names = ["Calcium", "Copper", "Folate", "Iodine", "Iron", "Zinc"];
    const listed = (count: number, strengths: number) => ({
      name: names.slice(0, count).join(", "),
      ingredients: of(
        ...names.slice(0, count).map((name, i) => ({ name, ...(i < strengths && { strength: "2 mg" }) })),
      ),
    });
    for (const strengths of [6, 3]) expect(medicationTitle(listed(6, strengths))).toBe(listed(6, 0).name);
    expect(medicationTitle(listed(6, 6), { full: true })).toMatch(/2-2-2-2-2-2 mg$/);
    expect(medicationTitle(listed(3, 3))).toBe("Calcium, Copper, Folate 2-2-2 mg");
  });

  it("lists the ingredients a name doesn't say, four then how many more, or all", () => {
    expect(strength("Daytime Cold", COLD)).toEqual([
      "Acetaminophen 325 mg, Dextromethorphan 10 mg, Phenylephrine 5 mg",
      "Daytime Cold (Acetaminophen 325 mg, Dextromethorphan 10 mg, Phenylephrine 5 mg)",
    ]);
    expect(strength("Multi", MULTI)[0]).toBe(
      "Mineral 1 1 mg, Mineral 2 2 mg, Mineral 3 3 mg, Mineral 4 4 mg, +16",
    );
    expect(medicationStrength({ name: "Multi", ingredients: MULTI }, { full: true })).toMatch(
      /Mineral 20 20 mg$/,
    );
    expect(medicationTitle({ name: "Daytime Cold", ingredients: COLD }, { bare: true })).toBe("Daytime Cold");
    expect(medicationTitle({ name: COMBO_NAME, ingredients: COMBO }, { bare: true })).toBe(
      `${COMBO_NAME} 5-325 mg`,
    );
  });

  it("never drops a strength when only some lines have one or a name", () => {
    const half = of({ name: "hydrocodone", strength: "5 mg" }, { name: "acetaminophen" });
    expect(strength(COMBO_NAME, half)[0]).toBe("Hydrocodone 5 mg, Acetaminophen");
    expect(strength("Brand", of({ name: "zinc", strength: "5 mg" }, { strength: "1%" }))[0]).toBe(
      "Zinc 5 mg, 1%",
    );
    // Nothing to add: the name says them, and none has a strength.
    expect(strength(COMBO_NAME, of({ name: "hydrocodone" }, { name: "acetaminophen" }))[0]).toBeNull();
  });
});

it("knows whether the name says every ingredient, accents and case aside", () => {
  expect(namesEveryIngredient({ name: COMBO_NAME, ingredients: COMBO })).toBe(true);
  expect(namesEveryIngredient({ name: "Hydrocodone", ingredients: COMBO })).toBe(false);
  expect(namesEveryIngredient({ name: "Lisinopril", ingredients: PLAIN })).toBe(false);
});

it("splits a combination's strengths only where each amount is sure", () => {
  const both = ["5 mg", "325 mg"];
  for (const text of ["5-325 mg", "5/325 mg", "5 mg-325 mg", "5 mg / 325 mg", "5-325mg"])
    expect(splitStrength(text, 2)).toEqual(both);
  expect(splitStrength("160-12.5-5 MG", 3)).toEqual(["160 MG", "12.5 MG", "5 MG"]);
  expect(splitStrength("600 mg/20 mcg", 2)).toEqual(["600 mg", "20 mcg"]);
  // A concentration, a missing unit, another count, words.
  for (const text of [
    "250 mg/5 mL",
    "5 mg-325",
    "5-325",
    "5-325-40 mg",
    "325 mg",
    "extra strength",
    "",
    null,
  ])
    expect(splitStrength(text, 2)).toBeNull();
});

describe("withStrength", () => {
  it("sets the one nameless line, whole, in place of the strength and what it was for", () => {
    expect(withStrength(null, " 5-325 mg ")).toEqual(of({ strength: "5-325 mg" }));
    const liquid = { per: "5 mL", ...PLAIN };
    expect(withStrength(liquid, "20 mg/1 mL")).toEqual(of({ strength: "20 mg/1 mL" }));
    for (const same of ["10 mg", "10 mg/5 mL"]) expect(withStrength(liquid, same)).toEqual(liquid);
    expect(withStrength(liquid, "10mg")).toEqual({ ...liquid, lines: [{ strength: "10mg" }] });
    expect(withStrength(liquid, "10MG/5mL")).toEqual(liquid);
    expect(withStrength(PLAIN, "")).toBeNull();
    expect(withStrength(PLAIN, null)).toBeNull();
  });

  it("leaves named lines alone", () => {
    expect(withStrength(COLD, "500 mg")).toEqual(COLD);
    expect(withStrength(COLD, null)).toEqual(COLD);
  });

  it("is a patch's strength; its own ingredients win; naming neither changes nothing", () => {
    expect(ingredientsAfter(PLAIN, { strength: "20 mg" })).toEqual(of({ strength: "20 mg" }));
    expect(ingredientsAfter(PLAIN, { strength: "20 mg", ingredients: COLD })).toEqual(COLD);
    expect(ingredientsAfter(COLD, { ingredients: null, strength: "20 mg" })).toBeNull();
    expect(ingredientsAfter(COLD, {})).toEqual(COLD);
  });
});

describe("a device that hasn't synced the named lines", () => {
  const upload = (known: MedicationIngredients | null, next: MedicationIngredients | null) =>
    writtenIngredientsZSchema.parse(JSON.parse(JSON.stringify(markPlain(known, next))));

  it("can't replace or clear them", () => {
    expect(keepNamed(COLD, upload(PLAIN, of({ strength: "20 mg" })))).toEqual(COLD);
    expect(keepNamed(COLD, upload(PLAIN, null))).toEqual(COLD);
    expect(keepNamed(PLAIN, upload(PLAIN, of({ strength: "20 mg" })))).toEqual(of({ strength: "20 mg" }));
    expect(keepNamed(PLAIN, upload(PLAIN, null))).toBeNull();
  });

  it("but one that knew them can", () => {
    expect(keepNamed(COLD, upload(COLD, PLAIN))).toEqual(PLAIN);
    expect(keepNamed(COLD, upload(COLD, null))).toBeNull();
    expect(keepNamed(COLD, upload(PLAIN, COMBO))).toEqual(COMBO);
  });
});

it("gives search the named lines only", () => {
  expect(ingredientSearchText(COMBO)).toBe("Hydrocodone 5 mg\nAcetaminophen 325 mg");
  expect(ingredientSearchText(PLAIN)).toBeNull();
});
