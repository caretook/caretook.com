import { medicationStrength, parseIngredients } from "@caretook/data/schema";

/** A device row's strength as a text, made from its stored ingredients: for a query that names a few columns, not a whole medication. */
export const rowStrength = ({ name, ingredients }: { name: string | null; ingredients: string | null }) =>
  medicationStrength({ name: name ?? "", ingredients: parseIngredients(ingredients) });
