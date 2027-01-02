import { expect, test } from "vitest";
import { foodList } from "./foodList";
import { suggestedTitles } from "./nutritionTitles.sync";

const spanish = foodList(true);
const offered = (typed: string, logged: readonly string[] = []) =>
  suggestedTitles(
    logged.map((title) => ({ title, amount: null, portion: null })),
    spanish,
    "food",
    typed,
  );

test("another name for a food is offered once it is being typed, as the person says it", () => {
  const atRest = offered("");
  expect(atRest).not.toContain("Maní");
  for (const typed of ["maní", "MAN", "mani"]) expect(offered(typed)).toContain("Maní");
  expect(offered("negras")).toContain("Habichuelas negras");
  // Only names in the app's language, each once, and none the group has already logged.
  expect(offered("peanut")).toEqual(atRest);
  const moras = offered("moras");
  expect(new Set(moras).size).toBe(moras.length);
  expect(offered("maní", ["maní"]).filter((name) => name.toLowerCase() === "maní")).toEqual(["maní"]);
});
