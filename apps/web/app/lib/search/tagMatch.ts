import type { ParsedSearch, SearchTerm } from "@caretook/data/domain";
import { foldSearchText, isEmptySearch } from "@caretook/data/domain";

// Search beside the index, pure: which of the group's tags a search
// names, and whether it finds the home (`searchFindsHome`). The tags stay out of the index (`search.sync.ts` joins the links
// at query time), so their names are matched here, by the parser's folding
// (case and accents) and the same word rules as the index's prefixes.

/** A name's words, as the parser reads text: folded runs of letters and digits. */
const nameWords = (name: string) => foldSearchText(name).match(/[\p{L}\p{N}]+/gu) ?? [];

/** The term's words at `start` in `words`, in order; a prefix term's last word may be the start of a longer one. */
const termAt = (words: readonly string[], term: SearchTerm, start: number) =>
  term.words.every((word, k) => {
    const name = words[start + k];
    if (name === undefined) return false;
    return term.prefix && k === term.words.length - 1 ? name.startsWith(word) : name === word;
  });

/** A word or phrase anywhere in the name's words. */
const hasTerm = (words: readonly string[], term: SearchTerm) =>
  words.some((_, start) => termAt(words, term, start));

/**
 * Whether a search finds something outside the index by its texts (a tag's
 * name; the home's name and address): every included term in one of them, and
 * no excluded one in any. Never for an empty or exclusion-only search.
 */
export const searchFinds = (texts: readonly string[], parsed: ParsedSearch) => {
  const each = texts.map(nameWords);
  const has = (term: SearchTerm) => each.some((words) => hasTerm(words, term));
  return (
    !isEmptySearch(parsed) &&
    parsed.include.every(has) &&
    !parsed.exclude.some((term) => has({ ...term, prefix: false }))
  );
};

/**
 * The ids of the tags a search names: every included term found in the
 * tag's name ("blood" and "press" both start a word of "Blood pressure", in
 * any order; "bloods" doesn't), and no excluded one. None for an empty or
 * exclusion-only search, which matches nothing.
 */
export const matchingTagIds = (tags: readonly { id: string; name: string }[], parsed: ParsedSearch) =>
  tags.filter((tag) => searchFinds([tag.name], parsed)).map((tag) => tag.id);
