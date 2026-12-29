import { describe, expect, it } from "vitest";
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
  it("spells a supplement as the list it is given does, and a medicine small", () => {
    expect(ingredientName("magnesium")).toBe("Magnesium");
    expect(ingredientName("Examplol")).toBe("examplol");
    expect(ingredientName("examplol", supplementFinder([...SUPPLEMENT_NAMES, "Examplol"]))).toBe("Examplol");
  });
});
