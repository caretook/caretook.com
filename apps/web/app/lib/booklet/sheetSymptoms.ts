import { symptomKey } from "@caretook/data/schema";

// Which four symptoms the Timeline sheet prints a square for: the person's own most-logged, filled up with the
// sheet's drawn four. Pure; the counts are `sheetSymptoms.sync.ts`'s.

/** How often one of the catalog's symptoms was logged lately, and when last. */
export type SymptomCount = { typeId: string; count: number; latest: string };
type CatalogSymptom = { id: string; name: string; archived: boolean | number };

/** The squares a check-in has for symptoms. */
export const SHEET_SYMPTOMS = 4;

/** Pain has a strip of its own on the sheet, 0 to 10. */
const PAIN = "pain";

/**
 * The names over the sheet's symptom squares, always four: the most-logged first, a tie to the one logged latest,
 * then A to Z; the rest from `drawn`, in its order, but for those already there.
 */
export const sheetSymptoms = (
  counts: readonly SymptomCount[],
  catalog: readonly CatalogSymptom[],
  drawn: readonly string[],
): string[] => {
  const byId = new Map(catalog.map((row) => [row.id.toLowerCase(), row]));
  const logged = counts
    .flatMap(({ typeId, count, latest }) => {
      const type = byId.get(typeId.toLowerCase());
      return type && !type.archived && symptomKey(type.name) !== PAIN
        ? [{ name: type.name, count, latest }]
        : [];
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    )
    .map(({ name }) => name);
  const names = new Map<string, string>();
  for (const name of [...logged, ...drawn])
    if (names.size < SHEET_SYMPTOMS && !names.has(symptomKey(name))) names.set(symptomKey(name), name);
  return [...names.values()];
};
