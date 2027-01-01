import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, listedSubstances, nameLists } from "./drugNames";
import { sharedIngredients } from "./sharedIngredients";

const file = (name: string) => readFileSync(new URL(`./data/${name}`, import.meta.url), "utf8");
const long = nameLists(
  listedNames(file("drugNames.txt")),
  listedSubstances(file("drugNames.txt")),
  listedNames(file("supplementNames.txt")),
);

const of = (name: string, ...lines: string[]) => ({
  id: name,
  name,
  ingredients: lines.length ? { lines: lines.map((line) => ({ name: line })) } : null,
});
const shared = (one: ReturnType<typeof of>, others: ReturnType<typeof of>[], lists = long) =>
  sharedIngredients(one, others, lists).map(({ medication, ingredients }) => [
    medication.name,
    ...ingredients,
  ]);

describe("sharedIngredients", () => {
  const cold = of("Daytime Cold", "acetaminophen", "guaifenesin");

  // The long list may not have loaded: the short one says the common ones.
  it.each([
    ["the long lists", long],
    ["the short lists alone", nameLists([])],
  ])("matches by %s", (_, lists) => {
    expect(shared(cold, [of("Tylenol"), of("Lisinopril")], lists)).toEqual([["Tylenol", "Acetaminophen"]]);
    // A plain medicine says its ingredient, not its brand.
    expect(shared(of("Tylenol"), [cold], lists)).toEqual([["Daytime Cold", "Acetaminophen"]]);
    expect(shared(of("Sinemet"), [of("A", "levodopa")], lists)).toHaveLength(1);
    expect(shared(of("Percocet"), [cold, of("Hydrocodone-acetaminophen")], lists)).toEqual([
      ["Daytime Cold", "Acetaminophen"],
      ["Hydrocodone-acetaminophen", "Acetaminophen"],
    ]);
  });

  it("reads case, and a name no list has when it is typed as an ingredient", () => {
    expect(shared(of("A", "ZINC", "Fictional root"), [of("B", "fictional root", "zinc")])).toEqual([
      ["B", "ZINC", "Fictional root"],
    ]);
  });

  it("never takes a product's own name, itself or a multivitamin for an ingredient", () => {
    expect(shared(of("Daytime Cold"), [{ ...of("Daytime Cold"), id: "other" }])).toEqual([]);
    expect(shared(cold, [cold])).toEqual([]);
    expect(shared(of("Multivitamin"), [{ ...of("Multivitamin"), id: "other" }])).toEqual([]);
  });

  it("reads a suggestion picked with its brands, and a mixture's parts", () => {
    expect(shared(of("Acetaminophen (Tylenol)"), [cold])).toEqual([["Daytime Cold", "Acetaminophen"]]);
    expect(shared(cold, [of("Hydrocodone-acetaminophen (Norco, Vicodin)")])).toHaveLength(1);
    expect(shared(of("Tylenol (with Codeine)"), [of("Codeine")])).toEqual([["Codeine", "Codeine"]]);
    expect(
      shared(of("Calcium with vitamin D (Caltrate, Os-Cal)"), [of("A", "calcium", "vitamin D")]),
    ).toEqual([["A", "Calcium", "Vitamin D"]]);
    // A vitamin the medicines' list has as a brand.
    expect(shared(of("Folbee"), [of("Vitamin B12")])).toHaveLength(1);
    expect(shared(of("Hydrochlorothiazide / telmisartan"), [of("Telmisartan")])).toHaveLength(1);
    expect(shared(of("Metoprolol succinate ER"), [of("Lopressor")])).toHaveLength(1);
  });

  it("keeps look-alikes and hyphened names apart", () => {
    expect(shared(of("Aspirin-free"), [of("Aspirin")])).toEqual([]);
    expect(shared(of("Beta-Alanine"), [of("A", "alanine")])).toEqual([]);
    expect(shared(of("Povidone-iodine"), [of("Iodine"), of("Betadine")])).toEqual([
      ["Betadine", "Povidone-iodine"],
    ]);
    expect(shared(of("Paremyd"), [of("A", "p-hydroxyamphetamine"), of("B", "hydroxyamphetamine")])).toEqual([
      ["A", "P-hydroxyamphetamine"],
    ]);
    expect(shared(of("Senna-Time"), [{ ...of("Senna-Time"), id: "other" }])).toEqual([]);
    expect(shared(of("Senokot-s"), [{ ...of("Senokot-s"), id: "other" }])).toEqual([]);
    expect(shared(of("Poly-Vi-Sol"), [of("Di-Dak-Sol")])).toEqual([]);
    // A brand the lists know nothing of but its name.
    expect(shared(of("Aquaphor"), [{ ...of("Aquaphor"), id: "other" }])).toEqual([]);
    expect(shared(of("Magnesium oxide"), [of("Magnesium citrate")])).toEqual([]);
    expect(shared(of("A", "Omega-3"), [of("B", "Omega-6")])).toEqual([]);
    expect(shared(of("Hydroxyzine"), [of("Hydralazine")])).toEqual([]);
  });

  it("takes two salts of one medicine for one ingredient, as the shared rule does", () => {
    expect(shared(of("Metoprolol succinate"), [of("Metoprolol tartrate")])).toHaveLength(1);
  });
});
