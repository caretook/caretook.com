import type { FilterSection } from "../../components/ui/filterModel";

import type { Words } from "@caretook/data/i18n";

import { labelWords } from "@caretook/data/i18n";
import { filterAny, filterName } from "@caretook/data/labels/filters";
import { activeTag, TAG_PARAM, tagFromParams, withTagParam } from "@caretook/data/schema";
import { activeWords } from "~/lib/i18n/useWords";

// A list's "Tag" filter, pure (web:unit tests it): `?tag=<id>`
// read against the group's tags (an unknown or deleted one is no filter)
// and the Filter menu's section for it, shown only when the group has tags.

/** The section's "no filter" choice. */
export const ANY_TAG = "any";

type Named = { id: string; name: string };

/** The tag `search` filters by, if it's one of the group's `tags`; else null. */
export const tagFilterOf = <T extends Named>(search: string, tags: readonly T[]) =>
  activeTag(tagFromParams(new URLSearchParams(search)), tags);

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

/** `search` with the tag filter set to `tagId`, or without it (null): "" or "?…", the rest kept. */
export const setTagFilter = (search: string, tagId: string | null) => {
  const rest = withTagParam(new URLSearchParams(search), tagId).toString();
  return rest ? `?${rest}` : "";
};

/**
 * The Filter menu's "Tag" section: Any (the default: no `?tag=`, no count,
 * no chip), then each of the group's tags A to Z (as `tags` come). Null
 * when the group has no tags, so the menu has no empty section.
 */
export const tagFilterSection = (
  search: string,
  tags: readonly Named[],
  words: Words = activeWords(),
): FilterSection | null => {
  if (!tags.length) return null;
  return {
    id: "tag",
    title: labelWords({ filterName }, "tag", words),
    current: tagFilterOf(search, tags)?.id ?? ANY_TAG,
    defaultId: ANY_TAG,
    options: [
      { id: ANY_TAG, label: labelWords({ filterAny }, "tag", words), search: setTagFilter(search, null) },
      ...tags.map((t) => ({ id: t.id, label: t.name, search: setTagFilter(search, t.id) })),
    ],
  };
};
