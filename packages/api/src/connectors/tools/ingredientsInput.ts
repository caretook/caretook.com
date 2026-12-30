import type { AppError, MedicationIngredients } from "@caretook/data";

import { INGREDIENT_LIMITS, newError, withStrength } from "@caretook/data";
import { z } from "zod";

// What is in a medication as the tools take it (add_medication, and through it
// import_records; update_medication): its ingredients as separate lines and
// what their amounts are for, and the one conversion to the stored value, with
// its refusals. The refusals can't be a check on a tool's whole input:
// import_records reads add_medication's fields one by one.

const half = (max: number, what: string) => z.string().trim().max(max).nullish().describe(what);

/** The lines, the whole list each time. */
export const ingredientsInput = z
  .array(
    z
      .object({
        name: half(INGREDIENT_LIMITS.name, 'The ingredient, as the label says it: "acetaminophen".'),
        strength: half(
          INGREDIENT_LIMITS.strength,
          'How much of it: "325 mg". Leave it out when the source doesn\'t say, never guess.',
        ),
      })
      .refine((line) => line.name || line.strength, { error: "Give a name, a strength or both" }),
  )
  .min(1)
  .max(INGREDIENT_LIMITS.lines)
  .describe(
    'What is in it, a line for each ingredient in the label\'s order, for a medication with several or a brand ("DayQuil"). Give either this or strength, never both.',
  );

export const amountsPerInput = z
  .string()
  .trim()
  .max(INGREDIENT_LIMITS.per)
  .describe(
    'What the amounts are for, when the label says: "15 mL", "2 gummies". Needs strength or ingredients.',
  );

type Said = {
  strength?: string | null;
  ingredients?: z.output<typeof ingredientsInput> | null;
  amountsPer?: string | null;
};

const refusal = (path: string, message: string) =>
  newError({ code: "connectorTool:invalid", meta: { issues: [{ path, message }] } });

/**
 * The ingredients to store for what a tool was given, over the `current` ones:
 * a list replaces them all and null clears them; what the amounts are for
 * alone keeps the lines, and lines alone keep what they are for. Undefined
 * when neither was said: a `strength` alone is the service's to set.
 */
export const toStoredIngredients = (
  { strength, ingredients, amountsPer }: Said,
  current: MedicationIngredients | null = null,
): MedicationIngredients | null | undefined | AppError => {
  if (strength !== undefined && ingredients !== undefined)
    return refusal("strength", "Give either strength or ingredients, not both");
  if (ingredients === undefined && amountsPer === undefined) return undefined;
  const lines =
    ingredients !== undefined
      ? (ingredients ?? []).map(({ name, strength: amount }) => ({
          ...(name && { name }),
          ...(amount && { strength: amount }),
        }))
      : ((strength === undefined ? current : withStrength(current, strength))?.lines ?? []);
  if (!lines.length)
    return amountsPer
      ? refusal("amountsPer", "Give the strength or ingredients these amounts are for")
      : null;
  const per = amountsPer === undefined ? current?.per : amountsPer;
  return { ...(per && { per }), lines };
};
