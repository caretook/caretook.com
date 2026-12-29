import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, listedSubstances, nameLists } from "./drugNames";
import { MEDICATION_NAMES } from "./medicationNameList";
import {
  ingredientNameSuggestions,
  MEDICATION_SUGGESTION_LIMIT,
  medicationNameSuggestions,
} from "./medicationNames";
import { foldSearchText, genericOfDrug, matchDrug, medicineKey } from "@caretook/data/domain";

const names = (...list: string[]) => list.map((name) => ({ name }));

describe("medicationNameSuggestions", () => {
  it("puts the group's names first, then the curated list, the group's spelling winning a duplicate", () => {
    const group = names("lisinopril", "Folic acid (1 mg)", "Lipo-flavonoid");
    expect(medicationNameSuggestions("li", group)).toEqual([
      "lisinopril",
      "Lipo-flavonoid",
      // A name that starts with what's typed comes before one where a later word does.
      "Lidocaine (Lidoderm)",
      "Linagliptin (Tradjenta)",
      "Liraglutide (Victoza, Saxenda)",
      "Lisinopril (Zestril, Prinivil)",
      "Lisinopril-hydrochlorothiazide (Zestoretic, Prinzide)",
      "Lithium (Lithobid)",
      "Atorvastatin (Lipitor)",
      "Insulin lispro (Humalog)",
    ]);
    // A later word's start matches too; the group's spelling comes first.
    expect(medicationNameSuggestions("acid", group)).toEqual(["Folic acid (1 mg)", "Folic acid"]);
  });

  it("lists look-alikes in full, side by side, and a middle of a word doesn't match", () => {
    expect(medicationNameSuggestions("hydr", [])).toEqual([
      "Hydralazine",
      "Hydrochlorothiazide",
      "Hydrocodone-acetaminophen (Norco, Vicodin)",
      "Hydrocortisone (Cortef)",
      "Hydroxychloroquine (Plaquenil)",
      "Hydroxyzine (Vistaril, Atarax)",
      // Combinations that hold it come after every name that starts with it.
      "Bisoprolol-hydrochlorothiazide (Ziac)",
      "Irbesartan-hydrochlorothiazide (Avalide)",
      "Lisinopril-hydrochlorothiazide (Zestoretic, Prinzide)",
      "Losartan-hydrochlorothiazide (Hyzaar)",
      "Olmesartan-hydrochlorothiazide (Benicar HCT)",
      "Spironolactone-hydrochlorothiazide (Aldactazide)",
      "Triamterene-hydrochlorothiazide (Maxzide, Dyazide)",
      "Valsartan-hydrochlorothiazide (Diovan HCT)",
    ]);
    expect(medicationNameSuggestions("hydroxy", [])).toEqual([
      "Hydroxychloroquine (Plaquenil)",
      "Hydroxyzine (Vistaril, Atarax)",
    ]);
    // "pril" starts a brand word, but ends lisinopril and enalapril without matching them.
    expect(medicationNameSuggestions("pril", [])).toEqual(["Omeprazole (Prilosec)"]);
  });

  it("folds case and accents, matches each typed word in any order, and drops blanks", () => {
    expect(medicationNameSuggestions("  CAFE ", names("Caféine tablets", "  "))).toEqual(["Caféine tablets"]);
    expect(medicationNameSuggestions("d vit", [])).toEqual([
      "Calcium with vitamin D (Caltrate, Os-Cal)",
      "Vitamin D3",
    ]);
  });

  it("finds a curated name by its brand or its generic", () => {
    expect(medicationNameSuggestions("tylenol", [])).toEqual(["Acetaminophen (Tylenol)"]);
    expect(medicationNameSuggestions("acetamin", [])).toEqual([
      "Acetaminophen (Tylenol)",
      "Hydrocodone-acetaminophen (Norco, Vicodin)",
      "Oxycodone-acetaminophen (Percocet)",
    ]);
    expect(medicationNameSuggestions("zestril", [])).toEqual(["Lisinopril (Zestril, Prinivil)"]);
  });

  it("puts a group's saved name first, de-duplicated only when its folded text is the curated entry's", () => {
    // Saved as the curated entry (any case or accents): shown once, in the group's spelling.
    expect(medicationNameSuggestions("tylenol", names("acetaminophen (TYLENOL)"))).toEqual([
      "acetaminophen (TYLENOL)",
    ]);
    // Saved under the bare generic: a different name, so both show, the group's first.
    expect(medicationNameSuggestions("acetamin", names("Acetaminophen"))).toEqual([
      "Acetaminophen",
      "Acetaminophen (Tylenol)",
      "Hydrocodone-acetaminophen (Norco, Vicodin)",
      "Oxycodone-acetaminophen (Percocet)",
    ]);
    // The bare generic has no brand word, so typing the brand offers only the curated entry.
    expect(medicationNameSuggestions("tylenol", names("Acetaminophen"))).toEqual(["Acetaminophen (Tylenol)"]);
  });

  it("caps the list", () => {
    expect(MEDICATION_SUGGESTION_LIMIT).toBe(20);
    const many = names(...Array.from({ length: 25 }, (_, i) => `Med ${i}`));
    expect(medicationNameSuggestions("m", many)).toEqual(many.slice(0, 20).map((m) => m.name));
    expect(medicationNameSuggestions("m", [], { limit: 3 })).toHaveLength(3);
  });

  it("has about 200 curated names, each once, with no strength in them", () => {
    expect(MEDICATION_NAMES.length).toBeGreaterThanOrEqual(190);
    expect(new Set(MEDICATION_NAMES.map(foldSearchText)).size).toBe(MEDICATION_NAMES.length);
    expect(MEDICATION_NAMES.filter((n) => /\d+\s*(mg|mcg|ml|g)\b/i.test(n))).toEqual([]);
  });

  it("keeps the curated list alphabetical by generic, each generic once, at most two brands each", () => {
    const generic = (n: string) => n.replace(/\s*\([^)]*\)$/, "");
    const generics = MEDICATION_NAMES.map(generic);
    expect(generics).toEqual([...generics].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    expect(new Set(generics.map(foldSearchText)).size).toBe(generics.length);
    const brands = MEDICATION_NAMES.map((n) => /\(([^)]*)\)$/.exec(n)?.[1]?.split(", ") ?? []);
    expect(brands.filter((b) => b.length > 2)).toEqual([]);
  });
});

describe("the long list", () => {
  const file = readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8");

  it("comes after the short one, which keeps its own entries", () => {
    const { suggested, names: matched } = nameLists(["Lisinopril", "Tylenol", "Lixisenatide"]);
    expect(medicationNameSuggestions("li", [], { names: suggested }).slice(-2)).toEqual([
      "Insulin lispro (Humalog)",
      "Lixisenatide",
    ]);
    expect(suggested.filter((name) => /lisinopril|tylenol/i.test(name))).toEqual([
      "Acetaminophen (Tylenol)",
      "Lisinopril (Zestril, Prinivil)",
      "Lisinopril-hydrochlorothiazide (Zestoretic, Prinzide)",
    ]);
    expect(matchDrug("TYLENOL", matched)).toBe("Tylenol");
  });

  it("holds a name a line, none of them an everyday word of a label", () => {
    const long = listedNames(file);
    const lists = nameLists(long);
    expect(lists.names.all.length).toBeGreaterThan(5000);
    expect(long.filter((line) => line !== line.trim())).toEqual([]);
    expect(lists.names.all.filter(({ name }) => name.length > 40)).toEqual([]);
    for (const word of ["Water", "Tablet", "Take", "Daily", "Pharmacy", "Refills", "Sodium", "Food"])
      expect(matchDrug(word, lists.names), word).toBeNull();
  });

  // RxNorm says which generic each brand is one of: two rows of a list are one medicine by it.
  it("knows each brand's generic, a brand of two ingredients as the combination and never one part", () => {
    const { names, suggested } = nameLists(listedNames(file));
    const key = (name: string) => medicineKey(name, (one) => genericOfDrug(one, names));
    expect(key("Pristiq")).toBe(key("Desvenlafaxine succinate ER"));
    expect(key("Bystolic")).toBe(key("Nebivolol hydrochloride"));
    expect(key("Detrol LA")).toBe(key("Tolterodine tartrate ER"));
    // The short list writes it the other way round: one medicine, and one line to pick.
    expect(key("Hycet")).toBe(key("Hydrocodone-acetaminophen"));
    expect(key("Hycet")).not.toBe(key("Acetaminophen"));
    expect(key("Hycet")).not.toBe(key("Hydrocodone"));
    expect(suggested.filter((name) => /^acetaminophen-hydrocodone/i.test(name))).toEqual([]);
    expect(suggested).toContain("Pristiq");
  });
});

describe("ingredientNameSuggestions", () => {
  const file = readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8");
  const supplements = readFileSync(new URL("./data/supplementNames.txt", import.meta.url), "utf8");
  const { ingredients } = nameLists(listedNames(file), listedSubstances(file), listedNames(supplements));
  const suggested = (typed: string) => ingredientNameSuggestions(typed, ingredients);

  it("offers single substances, each once, spelled as a scan's lines are", () => {
    expect(suggested("acetaminophen")).toEqual(["Acetaminophen"]);
    expect(suggested("magnesium")[0]).toBe("Magnesium");
    expect(suggested("coq")).toEqual(["CoQ10"]);
    expect(suggested("vitamin d3")).toEqual(["Vitamin D3"]);
    // On the long list with no brand beside it, and only as a part of combinations on the short one.
    expect(suggested("fludrocort")).toEqual(["Fludrocortisone"]);
    expect(suggested("clavul")).toEqual(["Clavulanate"]);
    const all = ingredients.flat().map(foldSearchText);
    expect(all.filter((name, i) => all.indexOf(name) !== i)).toEqual([]);
  });

  it("offers the long list's supplements, spelled as it does and before the medicines", () => {
    expect(suggested("elderb")).toEqual(["Elderberry", "Black elderberry", "European elderberry"]);
    // On the medicines' list too, and one the short list spells its own way.
    expect(suggested("leucine")).toEqual(["Leucine", "Leucine peptides"]);
    expect(suggested("beta car")).toEqual(["Beta carotene"]);
  });

  it("lists what starts with the letters typed first, then a later word's, supplements before medicines in each", () => {
    const kindsOf = (typed: string) =>
      suggested(typed).map(
        (name) => (foldSearchText(name).startsWith(typed) ? 0 : 2) + (ingredients[2].includes(name) ? 1 : 0),
      );
    for (const typed of ["met", "gluc", "zinc", "sod"])
      expect(kindsOf(typed), typed).toEqual(kindsOf(typed).sort());
    expect(new Set(kindsOf("gluc"))).toEqual(new Set([0, 1, 2]));
    // Among the first seven, which show without a scroll.
    expect(suggested("met").indexOf("Metformin")).toBeLessThan(7);
    // The common ones before the long list's many.
    expect(suggested("oil").slice(0, 3)).toEqual(["Evening primrose oil", "Fish oil", "Krill oil"]);
  });

  it("keeps places for the medicines that start with what's typed, however many supplements match", () => {
    for (const [typed, name] of [
      ["hydro", "Hydrochlorothiazide"],
      ["car", "Carvedilol"],
      ["met", "Metronidazole"],
      ["cit", "Citalopram"],
    ] as const) {
      const listed = suggested(typed);
      expect(listed, typed).toContain(name);
      expect(listed.length, typed).toBeLessThanOrEqual(MEDICATION_SUGGESTION_LIMIT);
    }
  });

  it("offers no brand and no combination, but a substance with a hyphen of its own", () => {
    for (const brand of ["tylenol", "biktarvy", "shingrix", "norco"])
      expect(suggested(brand), brand).toEqual([]);
    expect(suggested("hydrocodone")).toEqual(["Hydrocodone"]);
    expect(suggested("multivitamin")).toEqual([]);
    expect(suggested("vitamin b comp")).toEqual([]);
    expect(suggested("interferon beta")).toContain("Interferon beta-1b");
  });

  it("has the short list's substances and the supplements before the long list is here", () => {
    const { ingredients: early } = nameLists([]);
    expect(ingredientNameSuggestions("lisin", early)).toEqual(["Lisinopril"]);
    expect(ingredientNameSuggestions("zinc", early)).toEqual(["Zinc"]);
    expect(ingredientNameSuggestions("elderb", early)).toEqual(["Elderberry"]);
  });
});
