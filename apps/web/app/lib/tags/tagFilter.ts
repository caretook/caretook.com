import { activeTag, TAG_PARAM } from "@caretook/data/schema";

// A list's "Tag" filter, pure (web:unit tests it): each repeated `?tag=<id>`
// read against the group's tags (an unknown or deleted one is no filter).

type Named = { id: string; name: string };

/**
 * The group's tags `search` filters by: each repeated `?tag=` that is one of
 * `tags` (an unknown or deleted one is dropped), once each, in the order given.
 */
export const tagsFilterOf = <T extends Named>(search: string, tags: readonly T[]): T[] => {
  const chosen: T[] = [];
  for (const value of new URLSearchParams(search).getAll(TAG_PARAM)) {
    const tag = activeTag(value.trim().toLowerCase(), tags);
    if (tag && !chosen.includes(tag)) chosen.push(tag);
  }
  return chosen;
};
