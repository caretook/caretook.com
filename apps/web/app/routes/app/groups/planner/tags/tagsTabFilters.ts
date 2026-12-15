import type { TagTarget } from "@caretook/data/schema";
import type {
  FilterSheetSection,
  FilterState,
  ListChoiceSpec,
} from "../../../../../components/ui/filterModel";

import type { Words } from "@caretook/data/i18n";

import { parseSearch } from "@caretook/data/domain";
import { labelWords, planner } from "@caretook/data/i18n";
import { filterAny, filterName } from "@caretook/data/labels/filters";
import { TAG_TARGETS } from "@caretook/data/schema";
import { NO_FILTERS } from "../../../../../components/ui/filterModel";
import { activeWords } from "../../../../../lib/i18n/useWords";
import { matchingTagIds } from "../../../../../lib/search/tagMatch";
import { normalizeQuery, QUERY_PARAM } from "../../../../../lib/timeline/timelineFilters";

// The Planner's Tags tab's filters: the search box's text (`?q=`, the
// Planner's), which keeps the tags whose name it names (search's tag-name
// rule, `matchingTagIds`), and the filter sheet's Show (`?kind=`), which keeps
// one kind of record under the tags. Pure, so web:unit tests it.

/** The tab's kind filter: `?kind=entry|todo|provider|medication`; absent (or anything else) is All. */
export const TAGS_KIND_PARAM = "kind";

export type TagsTabKind = TagTarget | "all";

/** What the Show section calls each choice. */
export const tagsKindLabel = (kind: TagsTabKind, words: Words = activeWords()) =>
  kind === "all" ? labelWords({ filterAny }, "all", words) : words.of(planner)(`tagsTab.kind.${kind}`);

const isTagTarget = (value: string | null): value is TagTarget =>
  (TAG_TARGETS as readonly (string | null)[]).includes(value);

/** The tab's filters from its URL: the kind shown (an unknown one reads as All). */
export const parseTagsTabFilters = (search: string): { kind: TagsTabKind } => {
  const kind = new URLSearchParams(search).get(TAGS_KIND_PARAM);
  return { kind: isTagTarget(kind) ? kind : "all" };
};

/**
 * `search` with the box's text `q` (`?q=`, tidied as the Planner's box is;
 * empty drops it). Everything else, Show's `?kind=` included, is kept.
 */
export const setTagsTabQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  const next = normalizeQuery(q);
  if (next) params.set(QUERY_PARAM, next);
  else params.delete(QUERY_PARAM);
  const text = params.toString();
  return text ? `?${text}` : "";
};

/** Where the Show section lives in the URL: `?kind=`, one kind of record. */
export const TAGS_KIND_SPEC: ListChoiceSpec = {
  section: TAGS_KIND_PARAM,
  param: TAGS_KIND_PARAM,
  pick: "one",
  values: TAG_TARGETS,
};

/** The filter sheet's one section, Show: Timeline, Todos, Providers, Medications (nothing chosen is All). */
export const tagsKindSheetSection = (words: Words = activeWords()): FilterSheetSection => ({
  id: TAGS_KIND_PARAM,
  title: labelWords({ filterName }, "show", words),
  pick: "one",
  options: TAG_TARGETS.map((k) => ({ id: k, label: tagsKindLabel(k, words) })),
});

/** The sheet's state for the kind shown: All is nothing chosen. */
export const tagsKindState = (kind: TagsTabKind): FilterState =>
  kind === "all" ? NO_FILTERS : { chosen: { [TAGS_KIND_PARAM]: [kind] } };

/**
 * The tags and links the tab shows: with text in the box, only the tags
 * whose name it names (every word starting a word of the name, as search
 * matches tag names); with a kind, only the links to that kind's records,
 * and only the tags that keep at least one, so the totals and "See all"
 * (`groupTagItems`) count that kind alone. With neither, everything,
 * unused tags included.
 */
export const filterTagRows = <
  T extends { id: string; name: string },
  R extends { tag_id: string; type: TagTarget },
>(
  tags: readonly T[],
  rows: readonly R[],
  { q, kind }: { q: string; kind: TagsTabKind },
): { tags: T[]; rows: R[] } => {
  let kept = [...tags];
  if (q.trim()) {
    const named = new Set(matchingTagIds(tags, parseSearch(q)));
    kept = kept.filter((tag) => named.has(tag.id));
  }
  if (kind === "all") {
    const ids = new Set(kept.map((tag) => tag.id));
    return { tags: kept, rows: rows.filter((row) => ids.has(row.tag_id)) };
  }
  const ofKind = rows.filter((row) => row.type === kind);
  const used = new Set(ofKind.map((row) => row.tag_id));
  kept = kept.filter((tag) => used.has(tag.id));
  const ids = new Set(kept.map((tag) => tag.id));
  return { tags: kept, rows: ofKind.filter((row) => ids.has(row.tag_id)) };
};
