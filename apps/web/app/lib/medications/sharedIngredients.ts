import type { MedicationIngredients } from "@caretook/data/schema";
import type { MedicationNameLists } from "./drugNames";

import { genericOfDrug, medicineKey, shownIngredientName } from "@caretook/data/domain";
import { namedLines } from "@caretook/data/schema";

// Which of a person's medicines hold the same ingredient. A fact worked out on the device from the names
// already there: nothing is stored, no strength is read or added up. Pure: web:unit tests it.

type WithIngredients = { id?: string; name: string; ingredients: MedicationIngredients | null };
type Lists = Pick<MedicationNameLists, "names" | "supplements">;

/** Another medicine, and what it has in common with this one, as this one names it and in its order. */
export type SharedWith<M> = { medication: M; ingredients: string[] };

/** Of the short list, though they name no one ingredient: two multivitamins share nothing that can be said. */
const NO_INGREDIENT = new Set(["multivitamin", "vitamin b complex"]);

/**
 * What is in a medicine, by the one key of "is it one medicine" (`medicineKey`): its named lines, else its own
 * name where our lists have it. A combination's name ("Hydrocodone-acetaminophen", or a brand of it) is each of
 * its parts the lists have; "Omega-3" has none, and stays whole.
 */
function ingredientsOf({ name, ingredients }: WithIngredients, { names, supplements }: Lists) {
  const listed = (one: string) => genericOfDrug(one, names) ?? supplements.find(one);
  const found = new Map<string, string>();
  const add = (key: string, shown: string) => {
    if (key && !NO_INGREDIENT.has(key) && !found.has(key)) found.set(key, shownIngredientName(shown));
  };
  const lines = namedLines(ingredients);
  for (const said of lines.length ? lines.map((line) => line.name) : [name]) {
    const key = medicineKey(said, listed);
    const parts = key.split("-").filter((part) => listed(part));
    if (key.includes("-") && parts.length) for (const part of parts) add(part, listed(part)!);
    else if (lines.length) add(key, said);
    // A name no list has is a product's, not an ingredient's.
    else if (listed(said) ?? listed(key)) add(key, listed(key) ?? key);
  }
  return found;
}

/** The medicines of `others` that hold an ingredient of `medication` (itself left out), in their own order. */
export function sharedIngredients<M extends WithIngredients>(
  medication: WithIngredients,
  others: readonly M[],
  lists: Lists,
): SharedWith<M>[] {
  const mine = [...ingredientsOf(medication, lists)];
  if (!mine.length) return [];
  return others.flatMap((other) => {
    if (medication.id && other.id === medication.id) return [];
    const theirs = ingredientsOf(other, lists);
    const ingredients = mine.flatMap(([key, name]) => (theirs.has(key) ? [name] : []));
    return ingredients.length ? [{ medication: other, ingredients }] : [];
  });
}
