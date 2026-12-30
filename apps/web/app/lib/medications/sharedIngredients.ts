import type { MedicationIngredients } from "@caretook/data/schema";
import type { MedicationNameLists } from "./drugNames";

import { genericOfDrug, medicineKey, shownIngredientName } from "@caretook/data/domain";
import { namedLines } from "@caretook/data/schema";

// Which of a person's medicines hold the same ingredient. A fact worked out on the device from the names
// already there: nothing is stored, no strength is read or added up. Pure: web:unit tests it.

type WithIngredients = { id?: string; name: string; ingredients: MedicationIngredients | null };
type Lists = Pick<MedicationNameLists, "names" | "supplements" | "ingredientsIn">;

/** Another medicine, and what it has in common with this one, as this one names it and in its order. */
export type SharedWith<M> = { medication: M; ingredients: string[] };

/**
 * What is in a medicine, by the one key of "is it one medicine" (`medicineKey`): its named lines, else what the
 * lists say its own name stands for (`ingredientsIn`). A line no list has is an ingredient as it was typed; a name
 * no list has is a product's.
 */
function ingredientsOf({ name, ingredients }: WithIngredients, { names, supplements, ingredientsIn }: Lists) {
  const listed = (one: string) => genericOfDrug(one, names) ?? supplements.find(one);
  const lines = namedLines(ingredients).map((line) => line.name);
  const within = lines.length
    ? lines.flatMap((line) => {
        const parts = ingredientsIn(line);
        // One substance is shown as its line writes it.
        return !parts || parts.length === 1 ? [{ of: parts?.[0] ?? line, shown: line }] : parts.map(asListed);
      })
    : (ingredientsIn(name) ?? []).map(asListed);
  const found = new Map<string, string>();
  for (const { of, shown } of within) {
    const key = medicineKey(of, listed);
    if (key && !found.has(key)) found.set(key, shownIngredientName(shown));
  }
  return found;
}
const asListed = (name: string) => ({ of: name, shown: name });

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
