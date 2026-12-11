import { activeTag, TAG_PARAM } from "@caretook/data/schema";
import { isRowId } from "../timeline/timelineFilters";

// A list's "Tag" filter, pure (web:unit tests it): each repeated `?tag=<id>`
// read against the group's tags (an unknown or deleted one is no filter).

type Named = { id: string; name: string };

/**
 * Every tag id in the repeated `?tag=` of `source` (a search string or its
 * params): a valid row id, lower-cased, once each, in the order written. With
 * `groupTagIds`, only those the group has; anything else is dropped.
 */
export const tagIdsOf = (source: string | URLSearchParams, groupTagIds?: readonly string[]): string[] => {
  const params = typeof source === "string" ? new URLSearchParams(source) : source;
  const own = groupTagIds && new Set(groupTagIds.map((id) => id.toLowerCase()));
  return [
    ...new Set(
      params.getAll(TAG_PARAM).flatMap((value) => {
        const id = value.trim().toLowerCase();
        return isRowId(id) && (!own || own.has(id)) ? [id] : [];
      }),
    ),
  ];
};

/**
 * The group's tags `search` filters by: each repeated `?tag=` that is one of
 * `tags` (an unknown or deleted one is dropped), once each, in the order given.
 */
export const tagsFilterOf = <T extends Named>(search: string, tags: readonly T[]): T[] => {
  return tagIdsOf(search).flatMap((id) => activeTag(id, tags) ?? []);
};
