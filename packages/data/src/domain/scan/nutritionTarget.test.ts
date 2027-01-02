import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { DRINK, FRONT, PLAIN, PLAIN_SAYS } from "./nutritionPanels.fixture";
import { nutritionTarget } from "./nutritionTarget";

const target = nutritionTarget();
const photo = (lines: readonly ScanLine[]) => {
  const text = { lines, barcodes: [], seen: true as const };
  return target.toDraft(target.read(text), text);
};

describe("a food's photos", () => {
  it("give the panel's numbers with their rows, and never a name from it", () => {
    const draft = photo(PLAIN);
    expect(draft).toMatchObject({
      name: null,
      panel: true,
      item: "food",
      calories: { amount: 230, row: "Calories 230" },
      nutrients: { addedSugars: { amount: 10, row: "Includes 10g Added Sugars 20%" } },
    });
    expect(Object.keys(draft.nutrients)).toHaveLength(Object.keys(PLAIN_SAYS).length - 1);
    expect(photo(DRINK).item).toBe("drink");
  });

  it("give the front's large words alone for the name", () => {
    expect(photo(FRONT)).toMatchObject({
      name: { text: "Oat & Honey Crunch", rows: ["OAT & HONEY", "CRUNCH"] },
      panel: false,
      nutrients: {},
    });
  });

  it("are one draft in either order", () => {
    const [front, panel] = [photo(FRONT), photo(PLAIN)];
    expect(target.join!(front, panel)).toEqual({ ...panel, name: front.name });
    expect(target.join!(panel, front)).toEqual({ ...panel, name: front.name });
  });
});
