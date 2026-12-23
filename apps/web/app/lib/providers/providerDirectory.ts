import type { ProviderStatus, ProviderType } from "@caretook/data/schema";
import type { ListChoiceSpec } from "../../components/ui/filterModel";

import { PROVIDER_TYPES, TAG_PARAM } from "@caretook/data/schema";
import { tagIdsOf, tagIdsOn } from "../tags/tagFilter";
import { placeNameMap, placeNames } from "./providerPlaces";

// The provider directory's list: its filters in the URL (`?q=`, then `?type=`
// and `?tag=`, each repeated for any of several, where the filter sheet's
// sections live: `TYPE_SPEC`, `tagSpec`), the display order, and search
// matching. Pure: no React or database here; the list, and later the With
// picker, use it, and web:unit tests it.
//
// Like `timelineFilters`: unknown values read as "no filter", and parameters
// this module doesn't own are kept.

export type DirectoryFilters = {
  /** What's typed in the search box (trimmed), or "". */
  q: string;
  /** The types chosen (any of them); none is every type. */
  types: readonly ProviderType[];
  /** The tag ids chosen (any of them); none is no tag filter. Whether the group has them is the screen's to check (`activeTag`). */
  tags: readonly string[];
};

export const QUERY_PARAM = "q";
export const TYPE_PARAM = "type";

export const isProviderType = (value: string | null): value is ProviderType =>
  (PROVIDER_TYPES as readonly string[]).includes(value ?? "");

/** The filters in a search string (`location.search`, with or without the `?`); unknown values drop. */
export const parseDirectoryFilters = (search: string): DirectoryFilters => {
  const params = new URLSearchParams(search);
  return {
    q: (params.get(QUERY_PARAM) ?? "").trim(),
    types: [...new Set(params.getAll(TYPE_PARAM).filter(isProviderType))],
    tags: tagIdsOf(params),
  };
};

/** The filter sheet's sections' ids. */
export const TYPE_SECTION = "type";
export const TAG_SECTION = "tag";

/** The filter sheet's Type section in the URL: any of the types, repeated `?type=`. */
export const TYPE_SPEC: ListChoiceSpec = {
  section: TYPE_SECTION,
  param: TYPE_PARAM,
  pick: "any",
  values: PROVIDER_TYPES,
};

/** Its Tag section: any of the group's tags (`tagIds`), repeated `?tag=`. */
export const tagSpec = (tagIds: readonly string[]): ListChoiceSpec => ({
  section: TAG_SECTION,
  param: TAG_PARAM,
  pick: "any",
  values: tagIds,
});

/** Search for `q` (trimmed; empty clears the search): the search goes first, every other parameter stays. */
export const setQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  const next = q.trim();
  if (next === (params.get(QUERY_PARAM) ?? "").trim()) return search;
  params.delete(QUERY_PARAM);
  const out = new URLSearchParams();
  if (next) out.set(QUERY_PARAM, next);
  for (const [key, value] of params) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

// ---------------------------------------------------------------------------
// Order and matching
// ---------------------------------------------------------------------------

export type ListedProvider = {
  id: string;
  type: ProviderType;
  name: string;
  specialty: string | null;
  placeIds: readonly string[];
  status: ProviderStatus;
  isPrimary: boolean;
};

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** 0 primary (and current), 1 current, 2 past. */
const rank = (p: ListedProvider) => (p.status === "past" ? 2 : p.isPrimary ? 0 : 1);

/** The display order: primary first, then current, then past, each by name (then id, so it's stable). */
export const compareProviders = (a: ListedProvider, b: ListedProvider) =>
  rank(a) - rank(b) || collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Lowercased, without accents, so "jose" finds "José". */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The words of a search, folded. */
export const queryTokens = (q: string) => fold(q).split(/\s+/).filter(Boolean);

/**
 * Whether a provider matches every word of the search, each somewhere in its
 * name, specialty (or role) or its places' names: "cardio" finds the
 * cardiologist, and a clinic's name finds its clinicians. No words match all.
 */
export const matchesQuery = (provider: ListedProvider, tokens: string[], places?: string | null) => {
  if (tokens.length === 0) return true;
  const haystack = fold([provider.name, provider.specialty ?? "", places ?? ""].join(" "));
  return tokens.every((token) => haystack.includes(token));
};

export type DirectoryList<P extends ListedProvider> = {
  /** Current providers that match, primary first. */
  current: P[];
  /** Past providers that match, listed under the current ones. */
  past: P[];
};

/** Each record's tags by its id (`useGroupRecordTags`). */
export type TagsByRecord = ReadonlyMap<string, readonly { id: string; name: string }[]>;

/** Whether a record carries the tag; no tag (null) keeps every record. */
export const hasTag = (tags: TagsByRecord | undefined, recordId: string, tagId: string | null) =>
  !tagId || !!tags?.get(recordId)?.some((t) => t.id === tagId);

/** Whether a record carries any of the tags; none chosen keeps every record. */
export const hasAnyTag = (tags: TagsByRecord | undefined, recordId: string, tagIds: readonly string[]) =>
  tagIds.length === 0 || tagIds.some((id) => hasTag(tags, recordId, id));

/**
 * The list for these filters: the providers that match any of the types,
 * any of the tags (by `tags`; pass only the ones `activeTag` knows) and the
 * search, in display order, split into current and past.
 */
export const directoryList = <P extends ListedProvider>(
  providers: readonly P[],
  filters: DirectoryFilters,
  tags?: TagsByRecord,
): DirectoryList<P> => {
  const names = placeNameMap(providers);
  const tokens = queryTokens(filters.q);
  const matching = providers
    .filter((p) => filters.types.length === 0 || filters.types.includes(p.type))
    .filter((p) => hasAnyTag(tags, p.id, filters.tags))
    .filter((p) => matchesQuery(p, tokens, placeNames(p, names)))
    .sort(compareProviders);
  return {
    current: matching.filter((p) => p.status !== "past"),
    past: matching.filter((p) => p.status === "past"),
  };
};

/**
 * The filter sheet's choices that would show something: each section's from
 * the list with that section's own choices cleared (the search and the other
 * section still count; current and past both do).
 */
export const directoryChoices = (
  providers: readonly ListedProvider[],
  filters: DirectoryFilters,
  tags?: TagsByRecord,
): { [TYPE_SECTION]: Set<string>; [TAG_SECTION]: Set<string> } => {
  const all = (f: DirectoryFilters) => {
    const { current, past } = directoryList(providers, f, tags);
    return [...current, ...past];
  };
  return {
    [TYPE_SECTION]: new Set(all({ ...filters, types: [] }).map((p) => p.type)),
    [TAG_SECTION]: tagIdsOn(
      all({ ...filters, tags: [] }).map((p) => p.id),
      tags ?? new Map(),
    ),
  };
};
