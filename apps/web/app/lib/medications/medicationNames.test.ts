import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, listedSubstances, listedTypes, nameLists } from "./drugNames";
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
    const { suggestedFor, names: matched } = nameLists(["Lisinopril", "Tylenol", "Lixisenatide"]);
    const suggested = suggestedFor(null).names;
    expect(medicationNameSuggestions("li", [], { names: suggested }).slice(-3)).toEqual([
      "Insulin lispro (Humalog)",
      // The common supplements stand between the two.
      "Alpha lipoic acid",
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
    const { names, suggestedFor } = nameLists(listedNames(file));
    const suggested = suggestedFor(null).names;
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
  const { ingredientsFor } = nameLists(
    listedNames(file),
    listedSubstances(file),
    listedNames(supplements),
    listedTypes(file),
  );
  const ingredients = ingredientsFor(null);
  const suggested = (typed: string) => ingredientNameSuggestions(typed, ingredients);

  it("offers single substances, each once, spelled as a scan's lines are", () => {
    expect(suggested("acetaminophen")).toEqual(["acetaminophen"]);
    expect(suggested("magnesium")[0]).toBe("Magnesium");
    expect(suggested("coq")).toEqual(["CoQ10"]);
    expect(suggested("vitamin d3")).toEqual(["Vitamin D3"]);
    // On the long list with no brand beside it, and only as a part of combinations on the short one.
    expect(suggested("fludrocort")).toEqual(["fludrocortisone"]);
    expect(suggested("clavul")).toEqual(["clavulanate"]);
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
    expect(suggested("met").indexOf("metformin")).toBeLessThan(7);
    // The common ones before the long list's many.
    expect(suggested("oil").slice(0, 3)).toEqual(["Evening primrose oil", "Fish oil", "Krill oil"]);
  });

  it("keeps places for the medicines that start with what's typed, however many supplements match", () => {
    for (const [typed, name] of [
      ["hydro", "hydrochlorothiazide"],
      ["car", "carvedilol"],
      ["met", "metronidazole"],
      ["cit", "citalopram"],
    ] as const) {
      const listed = suggested(typed);
      expect(listed, typed).toContain(name);
      expect(listed.length, typed).toBeLessThanOrEqual(MEDICATION_SUGGESTION_LIMIT);
    }
  });

  it("offers no brand and no combination, but a substance with a hyphen of its own", () => {
    for (const brand of ["tylenol", "biktarvy", "shingrix", "norco"])
      expect(suggested(brand), brand).toEqual([]);
    expect(suggested("hydrocodone")).toEqual(["hydrocodone"]);
    expect(suggested("multivitamin")).toEqual([]);
    expect(suggested("vitamin b comp")).toEqual([]);
    expect(suggested("interferon beta")).toContain("interferon beta-1b");
  });

  it("has the short list's substances and the supplements before the long list is here", () => {
    const early = nameLists([]).ingredientsFor(null);
    expect(ingredientNameSuggestions("lisin", early)).toEqual(["lisinopril"]);
    expect(ingredientNameSuggestions("zinc", early)).toEqual(["Zinc"]);
    expect(ingredientNameSuggestions("elderb", early)).toEqual(["Elderberry"]);
  });
});

describe("the lists by type", () => {
  const read = (name: string) => readFileSync(new URL(`./data/${name}.txt`, import.meta.url), "utf8");
  const file = read("drugNames");
  const lists = nameLists(
    listedNames(file),
    listedSubstances(file),
    listedNames(read("supplementNames")),
    listedTypes(file),
  );
  type Type = Parameters<typeof lists.suggestedFor>[0];
  const named = (typed: string, type: Type, group: { name: string; types?: string | null }[] = []) =>
    medicationNameSuggestions(typed, group, { ...lists.suggestedFor(type), type });
  const ingredient = (typed: string, type: Type) =>
    ingredientNameSuggestions(typed, lists.ingredientsFor(type));

  it("reads how a name is sold: a brand with no mark as its generic, a small letter a rare way", () => {
    const types = listedTypes("# From\nExamplol:rO (Exampra, Exampro:R)\nFictazine-samplide:R*\nMadeupyl\n");
    const said = (key: string) => [[...types.get(key)!.all], [...types.get(key)!.common]];
    expect(said("examplol")).toEqual([["prescription", "otc"], ["otc"]]);
    expect(said("exampra")).toEqual(said("examplol"));
    expect(said("exampro")).toEqual([["prescription"], ["prescription"]]);
    expect(said("fictazine samplide")).toEqual([["prescription"], ["prescription"]]);
    expect(types.has("madeupyl")).toBe(false);
    expect(listedNames("Examplol:rO (Exampra, Exampro:R)\nLone:O*")).toEqual([
      "Examplol (Exampra, Exampro)",
      "Lone",
    ]);
  });

  it("offers only the chosen type's names", () => {
    expect(named("lisinopril", "prescription")[0]).toBe("Lisinopril (Zestril, Prinivil)");
    expect(named("lisinopril", "otc")).toEqual([]);
    expect(named("lisinopril", "supplement")).toEqual([]);
    expect(named("ashwagandha", "supplement")).toEqual(["Ashwagandha"]);
    expect(named("ashwagandha", "prescription")).toEqual([]);
    expect(named("multivit", "supplement")).toEqual(["Multivitamin"]);
    expect(ingredient("lisinopril", "prescription")).toEqual(["lisinopril"]);
    expect(ingredient("lisinopril", "supplement")).toEqual([]);
    expect(ingredient("ashwagandha", "otc")).toEqual([]);
    // Of the short list, with a salt the long one doesn't write.
    expect(ingredient("metoprolol succ", "prescription")).toEqual(["metoprolol succinate"]);
    expect(ingredient("metoprolol succ", "otc")).toEqual([]);
  });

  it("offers a name of several types under each, a rare one too", () => {
    expect(named("ibuprofen", "otc")[0]).toBe("Ibuprofen (Advil, Motrin)");
    expect(named("ibuprofen", "prescription")[0]).toBe("Ibuprofen");
    expect(named("loratadine", "otc")[0]).toBe("Loratadine (Claritin)");
    expect(named("loratadine", "prescription")[0]).toBe("Loratadine");
    for (const type of ["prescription", "otc"] as const) {
      expect(ingredient("ibuprofen", type), type).toContain("ibuprofen");
    }
    expect(named("folic acid", "supplement")).toContain("Folic acid");
    expect(named("folic acid", "prescription")).toContain("Folic acid");
    // The short list writes a combination its own way round.
    expect(named("norco", "prescription")).toEqual(["Hydrocodone-acetaminophen (Norco, Vicodin)"]);
    expect(named("norco", "otc")).toEqual([]);
  });

  it("leaves out an entry's brands of another type", () => {
    expect(named("fluticasone", "otc")).toContain("Fluticasone (Flonase)");
    expect(named("flovent", "otc")).toEqual([]);
    expect(named("flovent", "prescription")[0]).toMatch(/Flovent/);
    // A brand the FDA writes "Slow-Fe".
    expect(named("slow fe", "supplement")).toEqual([]);
    expect(named("slow fe", "otc")).toContain("Ferrous sulfate (Slow Fe)");
    const saved = [{ name: "Fluticasone (Flonase, Flovent)", types: "" }];
    expect(named("flovent", "otc", saved)).toEqual([]);
    expect(named("fluticasone", "otc", saved)[0]).toBe("Fluticasone (Flonase)");
    expect(named("advil", "prescription")).toEqual([]);
    expect(named("advil", "otc")[0]).toBe("Ibuprofen (Advil, Motrin)");
  });

  it("leaves a name the directory lacks unknown, though its first word is a medicine", () => {
    expect(lists.suggestedFor("otc").untyped).toContain("Manganese gluconate");
    expect(named("manganese gluc", "otc")).toContain("Manganese gluconate");
  });

  it("offers a name of no known type last under Prescription and Over the counter, never as a supplement", () => {
    const { suggestedFor } = nameLists(
      ["Examplane", "Examplol", "Examplyl"],
      [],
      [],
      listedTypes("Examplol:R\nExamplyl:O"),
    );
    const of = (type: Type) => medicationNameSuggestions("exampl", [], { ...suggestedFor(type), type });
    expect(of("prescription")).toEqual(["Examplol", "Examplane"]);
    expect(of("otc")).toEqual(["Examplyl", "Examplane"]);
    expect(of("supplement")).toEqual([]);
  });

  it("offers all of them with no type chosen, and for Other", () => {
    for (const type of [null, "other"] as const)
      for (const typed of ["lisinopril", "ashwagandha", "ibuprofen"])
        expect(named(typed, type).length, typed).toBeGreaterThan(0);
    expect(named("lis", "other")).toEqual(named("lis", null));
    expect(ingredient("zin", "other")).toEqual(ingredient("zin", null));
  });

  it("keeps the group's own names first, those saved under another type left out", () => {
    const group = [
      { name: "Zzrx", types: "prescription" },
      { name: "Zzboth", types: "supplement,prescription" },
      { name: "Zznone", types: "" },
      { name: "Zzother", types: "other" },
    ];
    // Words of the family's own in brackets are no brands.
    for (const name of ["Zzexample (morning) extended release", "Manganese gluconate (morning) one"])
      for (const type of ["prescription", "otc", "supplement"] as const)
        expect(named(name.slice(0, 5), type, [{ name, types: "" }])[0], type).toBe(name);
    // A short name is its medicine.
    const short = [{ name: "HCTZ", types: "" }];
    expect(named("hctz", "prescription", short)).toEqual(["HCTZ"]);
    expect(named("hctz", "supplement", short)).toEqual([]);
    // On our list, of no known type: last, and no supplement.
    const listed = [{ name: "Manganese gluconate", types: "" }];
    expect(named("manganese", "supplement", listed)).not.toContain("Manganese gluconate");
    expect(named("manganese", "prescription", listed).slice(-2)).toEqual([
      "Manganese gluconate",
      "Manganese sulfate",
    ]);
    // Saved with no type: the lists know this one is no supplement.
    const untyped = [{ name: "Oxybutynin", types: "" }];
    expect(named("oxybutynin", "supplement", untyped)).toEqual([]);
    expect(named("oxybutynin", "prescription", untyped)[0]).toBe("Oxybutynin");
    expect(named("zz", "supplement", group)).toEqual(["Zzboth", "Zznone", "Zzother"]);
    for (const type of [null, "other"] as const)
      expect(named("zz", type, group).slice(0, 4), `${type}`).toEqual(group.map(({ name }) => name));
  });

  it("knows the type of every common medicine", () => {
    const { untyped } = lists.suggestedFor("prescription");
    expect(untyped.filter((name) => MEDICATION_NAMES.includes(name))).toEqual([]);
  });

  it("tells a scan what a name commonly is, a name nobody knows being any", () => {
    const { mayBe } = lists.names;
    expect(mayBe!("loratadine", "otc")).toBe(true);
    expect(mayBe!("loratadine", "prescription")).toBe(false);
    expect(mayBe!("lisinopril", "otc")).toBe(false);
    expect(mayBe!("butalbital", "supplement")).toBe(true);
    expect(mayBe!("melatonin", "supplement")).toBe(true);
    expect(mayBe!("melatonin", "otc")).toBe(false);
  });
});
