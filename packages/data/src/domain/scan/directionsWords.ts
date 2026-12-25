import { ALL_WORDS } from "./words";

/**
 * The plain words directions are made of, folded: each language's own list (`words/`), joined. A line
 * where most words aren't among them isn't directions: a name, an address, a
 * garbled line.
 */
export const DIRECTIONS_WORDS: ReadonlySet<string> = new Set(ALL_WORDS.directions);
