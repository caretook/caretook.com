import { describe, expect, it } from "vitest";
import { shownIngredientName } from "./ingredientCase";
import { ingredientName, SUPPLEMENT_NAMES, supplementFinder } from "./supplementNames";

describe("supplementFinder", () => {
  const find = supplementFinder(["Coenzyme Q10", "Co-enzyme Q-10", "L-Theanine", "Leucine", "Lutein"]);

  it("finds a name whatever its hyphens, spaces and capitals, spelled as the first of the list", () => {
    for (const said of ["coenzyme q10", "Coenzyme Q-10", "CO-ENZYME Q 10"])
      expect(find(said), said).toBe("Coenzyme Q10");
  });

  it("finds a name with its L- or without it", () => {
    expect(find("Theanine")).toBe("L-Theanine");
    expect(find("L Theanine")).toBe("L-Theanine");
    expect(find("L-Leucine")).toBe("Leucine");
    expect(find("Leucine")).toBe("Leucine");
  });

  it("finds nothing in other words, the rest of a name included", () => {
    for (const said of ["", "-", "Theanin", "utein", "Leucine powder"]) expect(find(said), said).toBeNull();
  });
});

describe("ingredientName", () => {
  it("spells a supplement as the list it is given does, and a medicine with a capital first", () => {
    expect(ingredientName("magnesium")).toBe("Magnesium");
    expect(ingredientName("examplol")).toBe("Examplol");
    expect(ingredientName("examplol", supplementFinder([...SUPPLEMENT_NAMES, "ExamplOL"]))).toBe("ExamplOL");
  });
});

it("shows a name with a capital first, the rest and a chemist's prefix as stored", () => {
  expect(shownIngredientName("north American coral snake")).toBe("North American coral snake");
  expect(shownIngredientName("ácido fólico")).toBe("Ácido fólico");
  expect(shownIngredientName("żelazo")).toBe("Żelazo");
  expect(shownIngredientName("железо")).toBe("Железо");
  for (const own of ["DHA", "dl-alpha tocopherol", "n-acetyl cysteine", "pH", "", "ßeta", "\ufb02uoxetine"])
    expect(shownIngredientName(own), own).toBe(own);
});
