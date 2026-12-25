/** The most names the phone is given: more helps no hearing. */
const MOST = 100;
/** How many words of a name are kept: what can be said without a pause. */
const WORDS = 2;

type Named = { name: string };

/**
 * The names the phone is told it may hear: the group's current medicines first, then its providers, each as
 * written, cut to its first words, no name twice, a hundred at most.
 */
export function dictationHints(medications: readonly Named[], providers: readonly Named[]): string[] {
  const seen = new Set<string>();
  const hints: string[] = [];
  for (const { name } of [...medications, ...providers]) {
    const short = name.trim().split(/\s+/).slice(0, WORDS).join(" ");
    const key = short.toLowerCase();
    if (!short || seen.has(key)) continue;
    seen.add(key);
    hints.push(short);
    if (hints.length === MOST) break;
  }
  return hints;
}
