import type { ScanWords } from "./words";

import { ALL_WORDS } from "./words";

/** The plain words directions are made of in these languages (`words/`), and the units, which are no language's. */
export const directionsWordsOf = (words: ScanWords): ReadonlySet<string> =>
  new Set([...words.directions, "ml", "mls", "mg", "mcg"]);

/**
 * The plain words directions are made of, English and Spanish, folded. A line
 * where most words aren't among them isn't directions: a name, an address, a
 * garbled line.
 */
export const DIRECTIONS_WORDS: ReadonlySet<string> = directionsWordsOf(ALL_WORDS);
