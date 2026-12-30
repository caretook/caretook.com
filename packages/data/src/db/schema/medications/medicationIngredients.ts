import { z } from "zod";
import { shownIngredientName } from "../../../domain/medications/ingredientCase";
import { firstIngredients } from "../../../domain/medications/firstIngredients";
import { foldSearchText } from "../../../domain/search/search";

export { firstIngredients };

// What is in a medication and how strong: the one home of its strength, for
// every medication alike. A plain one has a single line with no name ("10 mg",
// which means the medication itself), a combination or a multivitamin a named
// line for each ingredient. A combination may also be one nameless line
// ("5-325 mg", as a label or a scan says it), so nothing outside this file
// reads `lines` to tell which: ask `hasNamedLines`, `namedLines` or
// `medicationStrength`. Pure and client-safe: the device, the server and the
// form all use these rules.

export const INGREDIENT_LIMITS = { lines: 40, name: 80, strength: 60, per: 40 } as const;

/** One ingredient: a name, a strength or both ("acetaminophen", "325 mg"). */
export type IngredientLine = { name?: string; strength?: string };

/** The lines in the label's order, and what their amounts are for ("1 tablet", "15 mL"). Never without a line: that is null. */
export type MedicationIngredients = { per?: string; lines: IngredientLine[] };

/**
 * A device's value as it uploads: `plain` says the device knew no named line
 * before or after the edit (`markPlain`), so it can't have meant to remove any.
 */
export type WrittenIngredients = MedicationIngredients & { plain?: true };

const lineText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((text) => text || undefined);

const lineZSchema = z
  .object({ name: lineText(INGREDIENT_LIMITS.name), strength: lineText(INGREDIENT_LIMITS.strength) })
  .transform(({ name, strength }): IngredientLine => ({
    ...(name && { name }),
    ...(strength && { strength }),
  }));

const valueZSchema = z.object({
  per: lineText(INGREDIENT_LIMITS.per),
  lines: z
    .array(lineZSchema)
    .transform((lines) => lines.filter((line) => line.name || line.strength))
    .refine((lines) => lines.length <= INGREDIENT_LIMITS.lines, {
      error: `At most ${INGREDIENT_LIMITS.lines} ingredients`,
    }),
});

const valueOf = ({ per, lines }: z.output<typeof valueZSchema>): MedicationIngredients | null =>
  lines.length ? { ...(per && { per }), lines } : null;

/** The value as stored: empty lines dropped, null without one, a device's `plain` marker gone. */
export const medicationIngredientsZSchema = valueZSchema
  .nullable()
  .transform((value) => value && valueOf(value));
export type MedicationIngredientsInput = z.input<typeof medicationIngredientsZSchema>;

/** The value as an update may carry it: with the `plain` marker, for `keepNamed` to read. */
export const writtenIngredientsZSchema = valueZSchema
  .extend({ plain: z.literal(true).optional() })
  .nullable()
  .transform((value): WrittenIngredients | null => {
    if (!value) return null;
    return value.plain ? { ...(valueOf(value) ?? { lines: [] }), plain: true } : valueOf(value);
  });

/** Ingredients as stored (jsonb, or JSON text on a device); null when there are none or they can't be read. */
export const parseIngredients = (stored: unknown): MedicationIngredients | null => {
  let raw = stored;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  const parsed = medicationIngredientsZSchema.safeParse(raw ?? null);
  return parsed.success ? parsed.data : null;
};

type Ingredients = MedicationIngredients | null | undefined;
type Named = { name: string; ingredients: Ingredients };

/** The lines that name an ingredient, in order. */
export const namedLines = (ingredients: Ingredients) =>
  (ingredients?.lines ?? []).filter((line): line is IngredientLine & { name: string } => !!line.name);

export const hasNamedLines = (ingredients: Ingredients) => namedLines(ingredients).length > 0;

const foldedWords = (text: string): string[] => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether the medication's name already names every ingredient ("Hydrocodone-acetaminophen"). False with no named line. */
export const namesEveryIngredient = ({ name, ingredients }: Named) => {
  const lines = namedLines(ingredients);
  const words = new Set(foldedWords(name));
  return lines.length > 0 && lines.every((line) => foldedWords(line.name).every((word) => words.has(word)));
};

/**
 * The lines in the order the name says them, however they were typed: strengths
 * joined after "Hydrocodone-acetaminophen" are read by position ("5-325 mg").
 * Each is placed by its whole name, the longest first ("insulin lispro
 * protamine" before "insulin lispro"); as they are where one has no place.
 */
const inNameOrder = ({ name, ingredients }: Named): readonly IngredientLine[] => {
  const lines = ingredients?.lines ?? [];
  const words: (string | null)[] = foldedWords(name);
  const placed = lines
    .map((line) => ({ line, own: foldedWords(line.name ?? "") }))
    .sort((a, b) => b.own.length - a.own.length)
    .map(({ line, own }) => {
      const at = own.length ? words.findIndex((_, i) => own.every((word, k) => words[i + k] === word)) : -1;
      if (at >= 0) words.fill(null, at, at + own.length);
      return { line, at };
    });
  if (placed.some(({ at }) => at < 0)) return lines;
  return placed.sort((a, b) => a.at - b.at).map(({ line }) => line);
};

/** One line in words: "Hydrocodone 5 mg", or whichever half it has. */
export const ingredientText = ({ name, strength }: IngredientLine) =>
  [name && shownIngredientName(name), strength].filter(Boolean).join(" ");

/** Every named line's text, one per line: what a search finds a medication by. */
export const ingredientSearchText = (ingredients: Ingredients) =>
  namedLines(ingredients).map(ingredientText).join("\n") || null;

const AMOUNT = String.raw`\d[\d,]*(?:\.\d+)?`;
// Amounts of a substance only: a volume ("250 mg/5 mL") is what the first amount is in, never an ingredient's own.
const UNIT = String.raw`mg|mcg|µg|μg|ug|g|grams?|meq|iu|units?|%`;
const PART = new RegExp(String.raw`^(${AMOUNT})\s*(${UNIT})?$`, "i");

/**
 * A combination's strength text as each ingredient's, in the text's order:
 * "5-325 mg", "5/325 mg" or "5 mg / 325 mg" in two. Null for any other text
 * or number of amounts, so a strength is never guessed.
 */
export const splitStrength = (text: string | null | undefined, count: number): string[] | null => {
  const parts = (text?.trim() ?? "").split(/\s*[-–/]\s*/).map((part) => PART.exec(part));
  if (parts.length !== count) return null;
  const shared = parts.at(-1)?.[2];
  const bare = parts.slice(0, -1).every((part) => !part?.[2]);
  const strengths = parts.map((part) => {
    const unit = part?.[2] ?? (bare ? shared : undefined);
    return part?.[1] && unit ? `${part[1]}${unit === "%" ? "" : " "}${unit}` : null;
  });
  return strengths.every((strength) => strength !== null) ? strengths : null;
};

/**
 * A strength by what it says, however it is spaced: "10mg" is "10 MG", "1,000 mcg" is "1000 mcg". A comma before
 * one or two digits is a decimal's, as Spanish writes it: "2,5 mg" is "2.5 mg", never "25 mg". The one rule for whether
 * two strengths are the same.
 */
export const strengthKey = (strength: string | null | undefined) =>
  foldSearchText(strength ?? "")
    // "1,000" is a thousand; "0,125" is a decimal, for no number of thousands starts with a nought.
    .replace(/(?<![\d.,])([1-9]\d{0,2}),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/[\s,]+/g, "")
    // "20 mg/1 mL" is "20 mg/mL".
    .replace(/\/1(?=[a-z]+$)/, "/");

/**
 * Whether two medications have the same in them: the same ingredients at the
 * same strengths, in any order and however they are written, and the same said
 * of what the amounts are for. Lines with no name are told apart by their order
 * alone: "5-325 mg" is not "325-5 mg".
 */
export const isSameIngredients = (a: Ingredients, b: Ingredients) => {
  const key = (ingredients: Ingredients) => {
    const lines = ingredients?.lines ?? [];
    return JSON.stringify([
      strengthKey(ingredients?.per),
      namedLines(ingredients)
        .map(({ name, strength }) => JSON.stringify([foldedWords(name).join(" "), strengthKey(strength)]))
        .sort(),
      lines.filter(({ name }) => !name).map(({ strength }) => strengthKey(strength)),
    ]);
  };
  return key(a) === key(b);
};

/**
 * Every line, then what the amounts are for: "Vitamin A, Zinc (2 gummies)".
 * For history, where a change leaves the strength's own text as it was. Null
 * with no line.
 */
export const ingredientsSaid = (ingredients: Ingredients) =>
  ingredients?.lines.length
    ? `${ingredients.lines.map(ingredientText).join(", ")}${ingredients.per ? ` (${ingredients.per})` : ""}`
    : null;

/** A strength with what it is in: "250 mg/5 mL". One that already ends so is left as it is ("20 mg/mL", per 1 mL). */
const withBasis = (strength: string, per: string | undefined) =>
  !per || strengthKey(strength).endsWith(strengthKey(`/${per}`)) ? strength : `${strength}/${per}`;

/** A line's text with what its amount is for: "Acetaminophen 325 mg/15 mL". */
export const ingredientTextPer = ({ name, strength }: IngredientLine, per: string | undefined) =>
  ingredientText({ name, strength: strength && withBasis(strength, per) });

/** Several strengths as one text: "5-325 mg/15 mL" where they share a unit, else "5 mg / 325 mcg". */
const joinedStrengths = (strengths: readonly string[], per: string | undefined) => {
  if (strengths.length === 1) return withBasis(strengths[0]!, per);
  const parts = strengths.map((strength) => PART.exec(strength.trim()));
  const unit = parts[0]?.[2];
  return unit && parts.every((part) => part?.[2]?.toLowerCase() === unit.toLowerCase())
    ? withBasis(`${parts.map((part) => part![1]).join("-")}${unit === "%" ? "" : " "}${unit}`, per)
    : strengths.map((strength) => withBasis(strength, per)).join(" / ");
};

/**
 * The strengths on its lines as a label prints them together ("325 mg",
 * "5-325 mg", in the name's order), whatever the lines are called: what a
 * page's one strength can be weighed against. `basis` adds what the amounts are
 * for ("250 mg/5 mL"). Null with none.
 */
export const strengthsTogether = (medication: Named, { basis = false }: { basis?: boolean } = {}) => {
  const strengths = inNameOrder(medication).flatMap(({ strength }) => (strength ? [strength] : []));
  return strengths.length
    ? joinedStrengths(strengths, basis ? medication.ingredients?.per : undefined)
    : null;
};

/**
 * What says how strong a medication is, after its name: its strength, or the
 * ingredients themselves (`listed`) where the name doesn't say what they are,
 * each strength with what it is for ("250 mg/5 mL") unless `basis` is off.
 * Null only when nothing would be added: no lines, or a name that already says
 * them all with no strength on any.
 */
export const strengthAfterName = (
  { name, ingredients }: Named,
  { full = false, basis = true }: { full?: boolean; basis?: boolean } = {},
): { text: string; listed: boolean } | null => {
  const lines = ingredients?.lines ?? [];
  if (!lines.length) return null;
  const together = strengthsTogether({ name, ingredients }, { basis });
  if (!hasNamedLines(ingredients)) return together ? { text: together, listed: false } : null;
  if (namesEveryIngredient({ name, ingredients })) {
    if (!together) return null;
    if (lines.every(({ strength }) => strength)) return { text: together, listed: false };
  }
  const shown = full ? lines : firstIngredients(lines);
  const rest = lines.length - shown.length;
  const said = shown.map((line) => ingredientTextPer(line, basis ? ingredients?.per : undefined));
  return { text: [...said, ...(rest ? [`+${rest}`] : [])].join(", "), listed: true };
};

/** A medication's strength as one text ("10 mg", "5-325 mg", "Acetaminophen 325 mg, Guaifenesin 200 mg"). The only place one is made. */
export const medicationStrength = (medication: Named, options?: { full?: boolean }) =>
  strengthAfterName(medication, options)?.text ?? null;

/** What a title is made from: a device's or a server's medication, or a name with a strength text. */
export type TitledMedication = {
  name: string;
  strength?: string | null;
  ingredients?: MedicationIngredients | null;
  /** What tells it from another of the same short name beside it (`toldApart`), for where one is chosen or given (`chosenMedicationName`). */
  apart?: string | null;
};

/**
 * The name with its strength ("Lisinopril 10 mg"), or with what is in it where
 * the name doesn't say ("Brand (Acetaminophen 325 mg, Guaifenesin 200 mg)").
 * From the `ingredients` where there are any to read, else the `strength` text
 * made from them earlier. A name that already says more ingredients than
 * show is left alone. `full` lists every ingredient; `bare` leaves them
 * and what the amounts are for out, for a place that shows them beside the name.
 */
export const medicationTitle = (
  { name, strength, ingredients }: TitledMedication,
  { full = false, bare = false }: { full?: boolean; bare?: boolean } = {},
) => {
  if (ingredients === undefined) return strength?.trim() ? `${name} ${strength.trim()}` : name;
  // A name that is itself a long list of what is in it: neither the list again, nor ten strengths in a row.
  const lines = ingredients?.lines ?? [];
  if (!full && firstIngredients(lines).length < lines.length && namesEveryIngredient({ name, ingredients }))
    return name;
  const after = strengthAfterName({ name, ingredients }, { full, basis: !bare });
  if (!after || (bare && after.listed)) return name;
  return after.listed ? `${name} (${after.text})` : `${name} ${after.text}`;
};

/**
 * The ingredients with a strength given as one text (a label, Jot, a
 * connected AI): it becomes the one nameless line, whole: what the amounts were
 * for went with the old strength, unless it says the same one. With a named line it isn't written, because
 * one text can't say which ingredient it is about.
 */
export const withStrength = (
  ingredients: Ingredients,
  text: string | null | undefined,
): MedicationIngredients | null => {
  const now = ingredients ?? null;
  if (hasNamedLines(now)) return now;
  const strength = text?.trim() ?? "";
  if (!now || !strength) return strength ? { lines: [{ strength }] } : null;
  const [alone, whole] = [false, true].map((basis) =>
    strengthsTogether({ name: "", ingredients: now }, { basis }),
  );
  if (strength === alone || strength === whole) return now;
  // The same strength in other letters or spacing keeps what the amounts are for.
  if (strengthKey(strength) === strengthKey(alone))
    return now.lines.length === 1 ? { ...now, lines: [{ strength }] } : now;
  if (strengthKey(strength) === strengthKey(whole)) return now;
  return { lines: [{ strength }] };
};

/**
 * What a write leaves, on the device and the server alike: the patch's own
 * ingredients when it names them, else its strength text set onto the current
 * ones, else the current ones.
 */
export const ingredientsAfter = <T extends MedicationIngredients>(
  current: MedicationIngredients | null,
  patch: { ingredients?: T | null; strength?: string | null },
): T | MedicationIngredients | null => {
  if (patch.ingredients !== undefined) return patch.ingredients;
  return patch.strength !== undefined ? withStrength(current, patch.strength) : current;
};

/**
 * A device's value to write: marked when it knew no named line before or
 * after. It may not have synced the lines someone else typed, and uploads the
 * whole value, so without the marker one scanned strength would erase them.
 */
export const markPlain = (
  current: Ingredients,
  next: MedicationIngredients | null,
): WrittenIngredients | null =>
  hasNamedLines(current) || hasNamedLines(next) ? next : { ...(next ?? { lines: [] }), plain: true };

/** What the server saves of a written value: its own named lines over a marked one; never the marker. */
export const keepNamed = (
  stored: Ingredients,
  written: WrittenIngredients | null,
): MedicationIngredients | null => {
  if (!written) return null;
  const { plain, ...value } = written;
  if (plain && hasNamedLines(stored)) return stored ?? null;
  return value.lines.length ? value : null;
};
