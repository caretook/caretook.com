import type { ScannedMedication } from "@caretook/data/domain";
import type { MedicationIngredients } from "@caretook/data/schema";

import { foldSearchText, shownIngredientName } from "@caretook/data/domain";
import { hasNamedLines, medicationStrength, splitStrength } from "@caretook/data/schema";
import { MEDICATION_NAMES } from "./medicationNameList";

// The medication form's ingredients while they're typed: the Strength box's
// text for a plain medication, or its ingredient lines in place of the box.
// What a picked name fills in, and how a combination's strength spreads over
// its lines, is decided here. Pure.

export type DraftLine = {
  key: string;
  name: string;
  strength: string;
  /** The amount as a scan read it without being sure ("" for none): asked about while it stands so. */
  doubt?: string;
};
export type IngredientDraft = {
  /** The Strength box's text, shown (and posted) only while there are no lines. */
  strength: string;
  lines: DraftLine[];
  /** What the lines' amounts are for ("1 tablet"). */
  per: string;
};

const newLine = (line: Partial<Omit<DraftLine, "key">> = {}): DraftLine => ({
  key: crypto.randomUUID(),
  name: "",
  strength: "",
  ...line,
});

/**
 * A saved medication's: its lines when one is named or their amounts are for something, else one Strength text.
 * The names in the case they are stored in: the one exception to `shownIngredientName`, so that opening the form
 * never changes a record or looks as if it had, and a save never rewrites a name nobody touched. `reads`: how a
 * scan read each line's amount.
 */
export const draftOf = (
  ingredients: MedicationIngredients | null | undefined,
  strength: string | null | undefined = medicationStrength({ name: "", ingredients }),
  reads?: ScannedMedication["lineReads"],
): IngredientDraft =>
  ingredients && (hasNamedLines(ingredients) || ingredients.per)
    ? {
        strength: "",
        lines: ingredients.lines.map((line) =>
          newLine({ ...line, ...(reads?.[line.name ?? ""]?.doubt && { doubt: line.strength ?? "" }) }),
        ),
        per: ingredients.per ?? "",
      }
    : { strength: strength ?? "", lines: [], per: "" };

/** Whether a line's amount is still as a scan read it, unsure, with nobody having looked at it. */
export const isLineInDoubt = ({ strength, doubt }: DraftLine) => doubt !== undefined && doubt === strength;

/** Both say the same, letter for letter: with the draft a form opened with, nobody has changed it. */
export const sameDraft = (a: IngredientDraft, b: IngredientDraft) => {
  const said = ({ strength, lines, per }: IngredientDraft) =>
    JSON.stringify([strength, per, lines.map((line) => [line.name, line.strength])]);
  return said(a) === said(b);
};

/** A line more, last; the first takes the Strength box's text with it. */
export const addLine = (draft: IngredientDraft): IngredientDraft => ({
  ...draft,
  strength: "",
  lines: [...draft.lines, newLine(draft.lines.length ? {} : { strength: draft.strength })],
});

/** A name without its brands: "Hydrocodone-acetaminophen (Norco)" is "hydrocodone-acetaminophen". */
const bareName = (name: string) => foldSearchText(name.replace(/\([^)]*\)/g, " ")).trim();

/**
 * Without this line. The last one's strength goes back to the Strength box
 * only where it is the medication's own: the line has no name, or the
 * medication's. An ingredient's strength is never left behind as if it were
 * the whole medication's.
 */
export const removeLine = (draft: IngredientDraft, key: string, medicationName: string): IngredientDraft => {
  const lines = draft.lines.filter((line) => line.key !== key);
  const [last] = draft.lines;
  if (lines.length || !last) return { ...draft, lines };
  const own = !last.name.trim() || bareName(last.name) === bareName(medicationName);
  return { ...draft, lines, strength: own ? last.strength : "" };
};

/** A removed line back in its place; a strength typed in the box since is kept, as a line of its own. */
export const putBack = (draft: IngredientDraft, line: DraftLine, index: number): IngredientDraft => {
  if (draft.lines.some(({ key }) => key === line.key)) return draft;
  const typed = draft.strength.trim();
  const since = typed && typed !== line.strength.trim() ? [newLine({ strength: typed })] : [];
  const lines = [...draft.lines, ...since];
  return { ...draft, strength: "", lines: [...lines.slice(0, index), line, ...lines.slice(index)] };
};

/**
 * The ingredients a suggested name says ("Hydrocodone-acetaminophen (Norco)"),
 * in its order; none unless each part is one plain word of four letters or
 * more. "Omega-3", "Co-trimoxazole" and a brand ("Insta-Glucose") name none.
 */
export const ingredientsFromName = (label: string): string[] => {
  const parts = label
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .split(/[-/]/);
  return parts.length > 1 && parts.every((part, i) => (i ? /^\p{Ll}{4,}$/u : /^\p{L}{4,}$/u).test(part))
    ? parts.map((part) => part.toLowerCase())
    : [];
};

/** The short list's names, written with their parts in the label's order. The long list's are alphabetical. */
const IN_LABEL_ORDER = new Set(MEDICATION_NAMES.map(bareName));

/**
 * "5-325 mg" in the first of a combination's lines as each line's own, by
 * position: only for a name in the label's order, with its ingredients on the
 * lines in that same order, as many amounts as lines, and no other strength
 * typed. Else unchanged.
 */
export const spreadStrength = (draft: IngredientDraft, medicationName: string): IngredientDraft => {
  const [first, ...rest] = draft.lines;
  if (!first || !rest.length || rest.some((line) => line.strength.trim())) return draft;
  if (!IN_LABEL_ORDER.has(bareName(medicationName))) return draft;
  const inOrder = ingredientsFromName(medicationName);
  if (draft.lines.some((line, i) => foldSearchText(line.name.trim()) !== inOrder[i])) return draft;
  const strengths = splitStrength(first.strength, draft.lines.length);
  if (!strengths) return draft;
  return { ...draft, lines: draft.lines.map((line, i) => ({ ...line, strength: strengths[i]! })) };
};

/**
 * A picked name's ingredients, filled in. Never over a named line, and never
 * where a typed strength would have no line it surely belongs to.
 */
export const filledFrom = (draft: IngredientDraft, label: string): IngredientDraft => {
  const names = ingredientsFromName(label);
  if (!names.length || draft.lines.some((line) => line.name.trim())) return draft;
  const typed = [draft.strength, ...draft.lines.map((line) => line.strength)].flatMap((s) => s.trim() || []);
  if (typed.length > 1) return draft;
  const lines = names.map((name, i) =>
    newLine({ name: shownIngredientName(name), strength: i ? "" : (typed[0] ?? "") }),
  );
  const next = { ...draft, strength: "", lines };
  if (!typed.length) return next;
  const spread = spreadStrength(next, label);
  return spread === next ? draft : spread;
};

/** The names typed on the lines, for the allergy warning. */
export const draftNames = (draft: IngredientDraft) => draft.lines.flatMap((line) => line.name.trim() || []);
