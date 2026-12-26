import { ALL_WORDS } from "./words";

/**
 * The plain words directions are made of, English and Spanish, folded. A line
 * where most words aren't among them isn't directions: a name, an address, a
 * garbled line.
 */
export const DIRECTIONS_WORDS: ReadonlySet<string> = new Set(
  // Each language's own (`words/`), and the units, which are no language's.
  [...ALL_WORDS.directions, "ml", "mls", "mg", "mcg"],
);
