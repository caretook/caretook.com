/** How many answers a question gives, before "Other". */
export const MOST_ANSWERS = 3;

/** Closer than a name's own fold: two answers that differ by an accent or a space alone are one to whoever picks. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\p{M}\s]/gu, "")
    .toLowerCase();

/**
 * The guesses at a value a question offers to tap, any field's: what we know first, then what was printed, each once
 * (case, accents and spaces aside). However many are known, one place is the printed's: it is what the person sees.
 */
export function guessesOf(known: readonly string[], printed: readonly string[] = []): string[] {
  const all = new Map<string, string>();
  const add = (from: readonly string[], most: number) => {
    for (const one of from) {
      const value = one.trim();
      if (value && all.size < most && !all.has(fold(value))) all.set(fold(value), value);
    }
  };
  const isNew = printed.some((one) => one.trim() && !known.some((had) => fold(had) === fold(one)));
  add(known, MOST_ANSWERS - Number(isNew));
  add(printed, MOST_ANSWERS);
  return [...all.values()];
}
