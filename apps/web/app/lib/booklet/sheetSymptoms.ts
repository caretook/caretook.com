import type { DEFAULT_SYMPTOMS } from "@caretook/data/schema";
import { symptomKey } from "@caretook/data/schema";

// Which four symptoms the Timeline sheet prints a square for: the person's own most-logged, filled up with the
// sheet's drawn four. Pure; the counts are `sheetSymptoms.sync.ts`'s.

/** How often one of the catalog's symptoms was logged lately, and when last. */
export type SymptomCount = { typeId: string; count: number; latest: string };
type CatalogSymptom = { id: string; name: string; archived: boolean | number };

/** A symptom the sheet prints: its name as printed, and the group's catalog row; null when the group has none for it. */
export type SheetSymptom = { typeId: string | null; name: string };
/** One of the drawn four: its name in the sheet's language, and in the catalog every group starts with. */
export type DrawnSymptom = { name: string; catalog: (typeof DEFAULT_SYMPTOMS)[number] };

/** The squares a check-in has for symptoms. */
export const SHEET_SYMPTOMS = 4;

/** Pain has a strip of its own on the sheet, 0 to 10. */
const PAIN = "pain";

/** The group's own row for a symptom of the starting catalog, put away or not. */
const rowNamed = (catalog: readonly CatalogSymptom[], name: string) =>
  catalog.find((row) => symptomKey(row.name) === symptomKey(name))?.id ?? null;

/** Whether a symptom is pain, whatever the case of its name. */
export const isPain = (name: string) => symptomKey(name) === PAIN;

/** The catalog row the sheet's pain strip stands for. */
export const painRow = (catalog: readonly CatalogSymptom[]) => rowNamed(catalog, PAIN);

/**
 * The sheet's symptom squares, always four: the most-logged first, a tie to the one logged latest,
 * then A to Z; the rest from `drawn`, in its order, but for those already there.
 */
export const sheetSymptoms = (
  counts: readonly SymptomCount[],
  catalog: readonly CatalogSymptom[],
  drawn: readonly DrawnSymptom[],
): SheetSymptom[] => {
  const byId = new Map(catalog.map((row) => [row.id.toLowerCase(), row]));
  const logged = counts
    .flatMap(({ typeId, count, latest }) => {
      const type = byId.get(typeId.toLowerCase());
      return type && !type.archived && !isPain(type.name)
        ? [{ typeId: type.id, name: type.name, count, latest }]
        : [];
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    )
    .map(({ typeId, name }): SheetSymptom => ({ typeId, name }));
  const fill = drawn.map(({ name, catalog: own }): SheetSymptom => ({
    typeId: rowNamed(catalog, own),
    name,
  }));
  const printed: SheetSymptom[] = [];
  for (const one of [...logged, ...fill])
    // The same row under another language's name is the same symptom.
    if (
      printed.length < SHEET_SYMPTOMS &&
      !printed.some(
        ({ typeId, name }) =>
          symptomKey(name) === symptomKey(one.name) || (typeId !== null && typeId === one.typeId),
      )
    )
      printed.push(one);
  return printed;
};
