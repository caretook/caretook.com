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

const HANDLED = "crush|chew|split|break|open|cut|triturar|masticar|partir|romper|abrir|cortar";
/**
 * How a tablet is not to be handled, or that it is swallowed whole, as a pattern's source ("do not crush or
 * chew", "Never crush", "No triturar", "swallow whole"). The one place for these words: such a caution is no
 * word of how often, so a list's line of it ends the directions and the proposed time reads past it.
 */
export const HANDLING_CAUTION = `(?:do not|don['’]?t|never|no)\\s+(?:${HANDLED})(?:\\s+(?:or|o|ni)\\s+(?:${HANDLED}))?|swallow whole|tragar? enter[ao]s?`;
