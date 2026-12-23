import type { SearchItemType } from "@caretook/data/schema";
import type { HomePlace } from "../providers/providerDirectory";

import { tagFromParams } from "@caretook/data/schema";
import { isSearchItemType, SEARCH_ALL_PARAM, SEARCH_PERIOD_PARAM, SEARCH_QUERY_PARAM } from "./urls";
import { searchFinds } from "./tagMatch";
import { isRowId } from "../timeline/timelineFilters";
import { parseSearch, SEARCH_MAX_LENGTH } from "@caretook/data/domain";
import { ENGLISH, findText, labelWords, listWords, type Words } from "@caretook/data/i18n";
import { searchCount } from "@caretook/data/labels/search";

// The search page's results: what its URL asks for, which sections it shows
// in what order, the order of results inside each, how many each shows, and
// the polite count. The matching itself is the device index's
// (`lib/search/search.sync.ts`); this module only arranges its hits. No React or
// database here; unit-tested in web:unit.

/** A match as the device index returns it (`SearchHit` in `lib/search/search.sync.ts`). */
export type RankedHit = {
  id: string;
  type: SearchItemType;
  /** bm25: lower is better. */
  rank: number;
  /** Every searched word matched in a title-like field (title, name, symptom, medication, provider). */
  titleMatch: boolean;
  /** An entry's time (ISO 8601 or the local timestamp form); null for providers, medications and todos. */
  occurredAt: string | null;
};

/** One type's matches: the first few, and how many there are in all. */
export type HitSection = { hits: readonly RankedHit[]; total: number };

/** What the page's URL asks for: the text (as typed), the section shown in full, the care period and the tag it's narrowed to. */
export type SearchPageQuery = {
  q: string;
  all: SearchItemType | null;
  period: string | null;
  /** A tag's id (`?tag=`): whether it's one of the group's is the page's to check. */
  tag: string | null;
};

/** Sections in page order: the things you'd look up by name first, then todos, then the timeline's entries. */
export const SECTION_ORDER: readonly SearchItemType[] = [
  "provider",
  "medication",
  "condition",
  "todo",
  "entry",
];

/** How many results a section shows before "Show all N". */
export const SECTION_SIZE = 5;

/** How many a section shows in full (`?all=`); the timeline has the rest of the entries. */
export const FULL_SECTION_SIZE = 100;

/**
 * `?q=` (capped at the parser's length), `?all=` (only a known type, with a
 * search or a tag), `?period=` (a row id, only with a search; whether it's a
 * period of the group is the page's to check) and `?tag=` (`tagFromParams`).
 */
export const parseSearchPage = (search: string): SearchPageQuery => {
  const params = new URLSearchParams(search);
  const q = (params.get(SEARCH_QUERY_PARAM) ?? "").slice(0, SEARCH_MAX_LENGTH);
  const all = params.get(SEARCH_ALL_PARAM);
  const period = params.get(SEARCH_PERIOD_PARAM);
  const searching = !!q.trim();
  const tag = tagFromParams(params);
  return {
    q,
    all: (searching || !!tag) && isSearchItemType(all) ? all : null,
    period: searching && isRowId(period) ? period.toLowerCase() : null,
    tag,
  };
};

/**
 * How many of each type to ask the index for: a few, or (for the section
 * shown in full) many; every todo, as several can be one tree (`treeHits`),
 * and every provider, as some are a member's (`withoutLinked`).
 */
export const sectionLimits = (all: SearchItemType | null): Record<SearchItemType, number> => ({
  provider: Number.POSITIVE_INFINITY,
  medication: all === "medication" ? FULL_SECTION_SIZE : SECTION_SIZE,
  todo: Number.POSITIVE_INFINITY,
  entry: all === "entry" ? FULL_SECTION_SIZE : SECTION_SIZE,
  condition: all === "condition" ? FULL_SECTION_SIZE : SECTION_SIZE,
});

/** Milliseconds since the epoch, from ISO 8601, the device's form or Postgres's ("… 10:00:00+00"). */
const time = (value: string | null) =>
  value ? Date.parse(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")) || 0 : 0;

/**
 * Best match first: every word in a title-like field above a match only in
 * the text, then the index's rank, then (entries) the newest; the id last,
 * so the order never changes between two identical searches.
 */
export const compareHits = (a: RankedHit, b: RankedHit) =>
  Number(b.titleMatch) - Number(a.titleMatch) ||
  a.rank - b.rank ||
  time(b.occurredAt) - time(a.occurredAt) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Todo matches as the trees they're in (B-2529): one hit per tree, its top
 * todo's id on its best match, and the total counts trees, so a tree with
 * three matching steps is one result. `rootOf` is each live match's top todo;
 * a match it doesn't have (deleted since it was indexed) drops out.
 * `matched` is each tree's matches, best first.
 */
export const treeHits = (
  hits: readonly RankedHit[],
  rootOf: ReadonlyMap<string, string>,
): HitSection & { matched: ReadonlyMap<string, readonly string[]> } => {
  const trees: RankedHit[] = [];
  const matched = new Map<string, string[]>();
  for (const hit of [...hits].sort(compareHits)) {
    const root = rootOf.get(hit.id);
    if (!root) continue;
    const ids = matched.get(root);
    if (ids) {
      ids.push(hit.id);
      continue;
    }
    matched.set(root, [hit.id]);
    trees.push({ ...hit, id: root });
  }
  return { hits: trees, total: trees.length, matched };
};

/**
 * Provider matches without those linked to a member (`linked`, by id), whom
 * the page shows as that member; `matched` is which of those there were.
 */
export const withoutLinked = (
  { hits }: HitSection,
  linked: ReadonlySet<string>,
): HitSection & { matched: string[] } => {
  const rest = hits.filter((hit) => !linked.has(hit.id));
  return {
    hits: rest,
    total: rest.length,
    matched: hits.filter((hit) => linked.has(hit.id)).map((hit) => hit.id),
  };
};

export type ResultSection = {
  type: SearchItemType;
  /** The results shown, best first. */
  hits: RankedHit[];
  /** How many match in all (todos: how many trees). */
  total: number;
  /** How many match but aren't shown ("Show all N"). */
  hidden: number;
  /** Shown in full (`?all=`): it offers "Show fewer". */
  full: boolean;
};

/**
 * The page's sections in `SECTION_ORDER`, leaving out types with no
 * matches: each sorted by `compareHits`, cut to `SECTION_SIZE` (or
 * `FULL_SECTION_SIZE` for `all`).
 */
export const searchSections = (
  results: Partial<Record<SearchItemType, HitSection>>,
  { all = null }: { all?: SearchItemType | null } = {},
): ResultSection[] =>
  SECTION_ORDER.flatMap((type) => {
    const section = results[type];
    if (!section || section.total <= 0) return [];
    const full = all === type;
    const hits = [...section.hits].sort(compareHits).slice(0, full ? FULL_SECTION_SIZE : SECTION_SIZE);
    return [
      {
        type,
        hits,
        total: section.total,
        hidden: section.total - hits.length,
        full,
      },
    ];
  });

/**
 * Whether a search finds the care recipient's home, by its name or address,
 * read as the index reads it (phrases, exclusions). "Edies" finds "Edie's".
 */
export const searchFindsHome = ({ name, address }: HomePlace, q: string) =>
  searchFinds([name, name.replace(/['\u2019]/g, ""), address], parseSearch(q));

/**
 * The sections with `count` more among the providers, whose rows the page
 * draws at their head: the group's members, the care recipient's home. They
 * aren't in the index, so they may be the only matches there.
 */
export const withFound = (sections: ResultSection[], count: number): ResultSection[] => {
  if (count === 0) return sections;
  const [first, ...rest] = sections;
  return first?.type === "provider"
    ? [{ ...first, total: first.total + count }, ...rest]
    : [{ type: "provider", hits: [], total: count, hidden: 0, full: false }, ...sections];
};

/** "3 providers", "1 entry". */
export const countText = (type: SearchItemType, n: number, words: Words = ENGLISH) =>
  labelWords({ searchCount }, { value: type, count: n }, words);

/**
 * The polite announcement of a search's results: "2 medications and 14
 * entries", or "No matches for "knee"". With a tag's name: "No matches for
 * "knee" tagged "Urgent"", or with no text "Nothing is tagged "Urgent"".
 */
export const resultCountText = (
  sections: readonly ResultSection[],
  q: string,
  tagName?: string | null,
  words: Words = ENGLISH,
) => {
  if (sections.length)
    return listWords(
      sections.map((s) => countText(s.type, s.total, words)),
      words,
    );
  const t = words.of(findText);
  const text = q.trim();
  if (!tagName) return t("search.none", { q: text });
  return text
    ? t("search.noneTagged", { q: text, tag: tagName })
    : t("search.nothingTagged", { tag: tagName });
};
